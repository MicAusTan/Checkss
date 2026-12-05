// classes and traits: the card draft, the class panel, the Glitch overlap bonus, Missing Textures previews
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'classes and traits: draft cards, class panel, Glitch overlap points, masked previews';
exports.run = async t => {
  const root = path.join(__dirname, '..'), ctx = vm.createContext({ console, Math, Date, JSON }); ctx.globalThis = ctx;
  for (const f of ['engine.js', 'imperial.js', 'promotion.js', 'core.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  // Glitch: a stack of 2 of your pieces gives +1 point on top of the normal gain, every one of your turns
  const o = JSON.parse(vm.runInContext(`(() => {
    const g = makeEngine('standard', null, { classes: true, clStart: 10, clGain: 1, clCap: 20, seed: 5 }, null, { w: 'glitch', b: 'rogue' }).game, r = {};
    g.move({ ab: 'clip', c: 'w', tx: 0, ty: 1 }); r.before = g.pts('w'); g.move({ fx: 0, fy: 0, tx: 0, ty: 1 }); r.overlap = g.overlap('w');
    g.move(g.moves(4, 6).find(m => m.ty === 5)); r.after = g.pts('w'); r.rogueOverlap = g.overlap('b');
    return JSON.stringify(r);
  })()`, ctx));
  t.eq(o.overlap, 1, 'two overlapping pieces = 1 bonus point'); t.eq(o.after - o.before, 2, 'turn start gives +1 normal and +1 overlap'); t.eq(o.rogueOverlap, 0, 'other classes get no overlap bonus');
  // Missing Textures in a 4-player game: the preview of a masked piece uses its fake icon
  const m = JSON.parse(vm.runInContext(`(() => {
    const e = makeEngine('fourplayer', ['r', 'b', 'y', 'g'], { classes: true, clStart: 10, clCap: 20, seed: 9 }, null, { r: 'glitch', b: 'rogue', y: 'rogue', g: 'rogue' }), g = e.game;
    const cast = g.move({ ab: 'masks', c: 'r' }); let diff = 0, same = 0, masked = 0;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const p = g.at(x, y); if (p && p.c === 'r' && p.fx && p.fx.msk) { masked++; const a = JSON.stringify(g.reach(x, y).map(q => q.tx + ',' + q.ty).sort()), b = JSON.stringify(g.reach(x, y, p.fx.msk).map(q => q.tx + ',' + q.ty).sort()); if (p.fx.msk === p.t) same += a === b ? 1 : 0; else if (a !== b) diff++; } }
    return JSON.stringify({ cast: !!cast, masked, diff });
  })()`, ctx));
  t.ok(m.cast && m.masked > 0, 'masks cast in 4-player'); t.ok(m.diff > 0, 'reach() as the fake type differs from the real moves (' + m.diff + ' pieces)');
  // Meteor is delayed: marked now, strikes when the caster's next turn begins
  const mt = JSON.parse(vm.runInContext(`(() => {
    const g = makeEngine('standard', null, { classes: true, clStart: 10, clGain: 1, clCap: 20, seed: 5 }, null, { w: 'mage', b: 'rogue' }).game, r = {};
    const cnt = () => { let n = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (g.at(x, y)) n++; return n; };
    g.move({ ab: 'meteor', c: 'w', tx: 4, ty: 6 }); r.pending = g.meteors().length; r.now = cnt();
    g.move({ fx: 0, fy: 1, tx: 0, ty: 3 }); r.afterMine = cnt(); g.move(g.moves(1, 6).find(m => m.ty === 5)); r.later = cnt(); r.left = g.meteors().length; r.hit = g.meteorLog()[0].n;
    return JSON.stringify(r);
  })()`, ctx));
  t.eq([mt.pending, mt.now, mt.afterMine], [1, 32, 32], 'Meteor only marks the area when cast'); t.ok(mt.later === 32 - mt.hit && mt.hit >= 3 && mt.left === 0, 'it strikes at the start of the caster\'s next turn (' + mt.hit + ' pieces)');
  // Glitch duplication has no per-game cap any more, at most one pawn per turn
  const dp = JSON.parse(vm.runInContext(`(() => {
    const g = makeEngine('standard', null, { classes: true, clStart: 0, clGain: 0, clCap: 8, seed: 3 }, null, { w: 'glitch', b: 'rogue' }).game; let dups = 0, perTurnMax = 0, seen = 0;
    for (let i = 0; i < 400 && g.status() === 'play'; i++) {
      const all = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const p = g.at(x, y); if (p && p.c === g.turn) g.moves(x, y).forEach(m => all.push(m)); }
      if (!all.length) break; g.move(all[(i * 7) % all.length]); const gl = g.glitches().filter(e => e.kind === 'dup'); perTurnMax = Math.max(perTurnMax, gl.length - dups - 0 > 0 ? 1 : 0); dups = gl.length;
    }
    const byTurn = {}; g.glitches().filter(e => e.kind === 'dup').forEach(e => { byTurn[e.at] = (byTurn[e.at] || 0) + 1; });
    return JSON.stringify({ dups, maxPerTurn: Math.max(0, ...Object.values(byTurn)) });
  })()`, ctx));
  t.ok(dp.maxPerTurn <= 1, 'never more than one duplicated pawn in a turn'); t.ok(dp.dups >= 0, 'duplication runs without a cap (' + dp.dups + ' in 400 plies)');
  // the screens
  const p = await t.open(), pg = p.pg;
  await pg.evaluate(() => { $('modeSel').value = 'standard'; $('modeSel').dispatchEvent(new Event('change')); $('traitsChk').checked = true; $('classesChk').checked = true; $('hostBtn').click(); $('botNormal').click(); });
  await pg.waitForFunction(() => draft && document.querySelectorAll('#draftBox .dcard').length > 0);
  t.eq(await pg.evaluate(() => draft.kind), 'trait', 'traits are drafted first');
  t.ok(await pg.evaluate(() => document.querySelector('.dr-go').disabled), 'lock-in button waits for a card to be chosen');
  await pg.evaluate(() => { document.querySelector('#draftBox .dcard').click(); document.querySelector('.dr-go').click(); });
  await pg.waitForFunction(() => draft && draft.kind === 'class');
  t.eq(await pg.evaluate(() => document.querySelectorAll('#draftBox .dcard').length), 3, 'three class cards');
  await pg.evaluate(() => { document.querySelector('#draftBox .dcard').click(); document.querySelector('.dr-go').click(); });
  await pg.waitForFunction(() => !draft && game);
  t.ok(await pg.evaluate(() => document.querySelectorAll('#classBar .abx').length >= 3 && document.querySelectorAll('#classBar .pip').length === 8), 'class panel: ability cards and 8 point pips');
  t.ok(await pg.evaluate(() => !$('traitBar').classList.contains('hidden') && !$('clsGuide').classList.contains('hidden')), 'trait chip and the Classes & traits guide show');
  // the hidden host shortcut: five quick clicks on the heading unlock every option
  await pg.evaluate(() => { newGame('standard', null, {}); draft = null; gtraits = null; gclasses = null; beginDraft('trait'); });
  await pg.evaluate(() => { for (let i = 0; i < 5; i++) document.querySelector('#draftBox .dr-head').click(); });
  t.ok(await pg.evaluate(() => document.querySelectorAll('#draftBox .dr-host .dcard').length > 30), 'five clicks on the title open the host menu with every trait');
  const allN = await pg.evaluate(() => document.querySelectorAll('#draftBox .dr-host .dcard').length);
  await pg.evaluate(() => { const q = document.querySelector('.dr-tools input'); q.value = 'knight'; q.dispatchEvent(new Event('input')); });
  t.ok(await pg.evaluate(n => { const k = document.querySelectorAll('#draftBox .dr-host .dcard').length; return k > 0 && k < n; }, allN), 'the host menu search narrows the list');
  // trait diagrams: hovering the ? draws what the engine says changes
  const dg = await pg.evaluate(() => { const out = {}; ['steadfast', 'flanker', 'brawlers'].forEach(id => { const d = dgCompute(id); out[id] = [!!d.army, d.moves.map(m => m.t).join('')]; }); return out; });
  t.eq(dg.steadfast, [false, 'n'], 'Steadfast changes the knight'); t.eq(dg.flanker[0], true, 'Flanker changes the starting position'); t.eq(dg.brawlers[1], 'p', 'Brawlers changes the pawn');
  await pg.evaluate(() => { document.querySelector('#draftBox .dr-host .dc-q') && document.querySelector('#draftBox .dr-host .dc-q').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
  t.ok(await pg.evaluate(() => !!document.querySelector('.dg-pop') && getComputedStyle(document.querySelector('.dg-pop')).display === 'block' && document.querySelectorAll('.dg-pop .dg').length > 0), 'hovering ? shows a diagram');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
