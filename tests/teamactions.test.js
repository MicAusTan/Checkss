// Team trait actions in the engine (headless): Switcheroo, Body Double, Anchor, Tribute, Crown Link, Shared Bank.
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'team trait actions (engine): Switcheroo, Body Double, Anchor, Tribute, Crown Link, Shared Bank, replay';
exports.run = async t => {
  const root = path.join(__dirname, '..'), ctx = vm.createContext({ console, Math, Date, JSON }); ctx.globalThis = ctx;
  for (const f of ['engine.js', 'imperial.js', 'promotion.js', 'core.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  vm.runInContext(`
    const INV = { r: (x, y) => [x, y], y: (x, y) => [x - 8, y], b: (x, y) => [15 - x, 9 - y], g: (x, y) => [7 - x, 9 - y] };      // wide board (16 x 10): board square -> the seat's own frame
    globalThis.build = (pieces, tt, extra) => { const armies = { r: [], b: [], y: [], g: [] };
      pieces.forEach(([c, x, y, ty]) => { const [u, r] = INV[c](x, y); armies[c].push({ u, r, t: ty }); });
      return Engine.create(Object.assign({}, Engine.FOUR, { seats: ['r', 'b', 'y', 'g'], dead: [], teams: { r: 0, y: 0, b: 1, g: 1 }, board: 'wide', height: 10, armies, tteam: tt }, extra || {})); };
    globalThis.T0 = id => ({ r: id, y: id }); globalThis.T1 = id => ({ b: id, g: id });
    globalThis.K = [['r', 0, 0, 'k'], ['y', 8, 0, 'k'], ['b', 15, 9, 'k'], ['g', 7, 9, 'k']];
    globalThis.find = (g, c, ty) => { for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const q = g.at(x, y); if (q && q.c === c && q.t === ty) return [x, y]; } return null; };
    globalThis.mvs = (g, x, y) => g.moves(x, y).map(m => ({ tx: m.tx, ty: m.ty, tt: m.tt || null, px: m.px, py: m.py, promo: m.promo || null }));
    globalThis.has = (g, x, y, tt, tx, ty) => g.moves(x, y).some(m => (m.tt || null) === tt && m.tx === tx && m.ty === ty);
    globalThis.board = g => { const o = []; for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const q = g.at(x, y); if (q) o.push(x + ',' + y + q.c + q.t + (q.dead ? 'd' : '')); } return o.join(' '); };
    // play an ordinary king move for whoever is to move (a way to pass the time); returns false when nobody can
    globalThis.wander = g => { const c = g.turn, k = find(g, c, 'k'); if (!k) return false; const m = g.moves(k[0], k[1]).find(x => !x.tt); return !!m && g.move(m); };
    globalThis.replay = (g, pieces, tt, extra) => { const g2 = build(pieces, tt, extra); g.history().forEach(e => { if (!g2.move(e)) throw new Error('replay refused ' + JSON.stringify(e)); }); return board(g) === board(g2); };
  `, ctx);
  const ev = code => JSON.parse(vm.runInContext('JSON.stringify((() => {' + code + '})())', ctx));

  // ---- Switcheroo ----
  const sw = ev(`
    const pcs = K.concat([['r', 3, 1, 'r'], ['y', 3, 5, 'n']]), tt = T0('switcheroo');
    const g = build(pcs, tt), c0 = build(pcs);
    const o = { offer: has(g, 3, 1, 'switch', 3, 5), control: has(c0, 3, 1, 'switch', 3, 5), notReachable: has(build(K.concat([['r', 3, 1, 'r'], ['y', 4, 5, 'n']]), tt), 3, 1, 'switch', 4, 5),
      blocked: has(build(K.concat([['r', 3, 1, 'r'], ['y', 3, 5, 'n'], ['g', 3, 3, 'p']]), tt), 3, 1, 'switch', 3, 5), kingNever: has(build(K.concat([['r', 8, 3, 'r']]), tt), 8, 3, 'switch', 8, 0),
      ownPieceNever: has(build(K.concat([['r', 3, 1, 'r'], ['r', 3, 5, 'n']]), tt), 3, 1, 'switch', 3, 5) };
    // play it
    const ok = g.move({ fx: 3, fy: 1, tx: 3, ty: 5, tt: 'switch' }); o.ok = ok; o.after = [g.at(3, 5).c + g.at(3, 5).t, g.at(3, 1).c + g.at(3, 1).t];
    o.replay = replay(g, pcs, tt);
    // cooldown: r's next two turns are without it, the third has it again
    const avail = []; const r = () => { for (let i = 0; i < 3; i++) wander(g); };       // b, y, g
    r(); avail.push(g.moves(3, 5).some(m => m.tt === 'switch')); g.move(g.moves(find(g, 'r', 'k')[0], 0).find(m => !m.tt) || g.moves(0, 0).find(m => !m.tt)); r();
    avail.push(g.moves(3, 5).some(m => m.tt === 'switch')); wander(g); r();
    avail.push(g.moves(3, 5).some(m => m.tt === 'switch')); o.avail = avail; o.turn = g.turn;
    return o;`);
  t.ok(sw.offer, 'a rook can swap with a partner knight it could reach'); t.ok(!sw.control, 'not without the trait'); t.ok(!sw.notReachable, 'not with a piece it could not reach'); t.ok(!sw.blocked, 'not through a blocker');
  t.ok(!sw.kingNever, 'kings are never swapped'); t.ok(!sw.ownPieceNever, 'only partner pieces, not your own'); 
  t.ok(sw.ok && JSON.stringify(sw.after) === '["rr","yn"]', 'the two pieces trade places'); t.ok(sw.replay, 'the move replays from the history'); t.eq(sw.avail, [false, false, true], 'cooldown: unavailable for 2 own turns, then back');

  // ---- Switcheroo onto a promotion rank offers the promotion choices ----
  const swp = ev(`
    const g = build(K.concat([['r', 5, 8, 'p'], ['y', 5, 9, 'n'] ]), T0('switcheroo'));      // the pawn is one step from the last rank; the knight stands on it
    return { promos: g.moves(5, 8).filter(m => m.tt === 'switch').map(m => m.promo).sort() };`);
  t.eq(swp.promos, ['b', 'n', 'q', 'r'], 'a pawn swapping onto its last rank gets the usual promotion choices');

  // ---- Body Double ----
  const bd = ev(`
    // r is mated on turn 4: b's rook goes to (0,5); g's rook on (1,6) covers (1,0)/(1,1); r has a pawn at (4,4) and a bishop that cannot help
    const pcs = K.concat([['r', 4, 4, 'p'], ['r', 6, 0, 'b'], ['b', 5, 5, 'r'], ['g', 1, 6, 'r']]), run = tt => {
      const g = build(pcs, tt); const o = {}; o.noOfferWhenSafe = !g.moves(0, 0).some(m => m.tt);
      g.move({ fx: 6, fy: 0, tx: 5, ty: 1 }); g.move({ fx: 5, fy: 5, tx: 0, ty: 5 }); wander(g); wander(g);        // r bishop step, b gives the check, y and g wait
      o.turn = g.turn; o.alive = g.alive('r'); o.inCheck = g.inCheck('r'); return { o, g }; };
    const a = run(T0('bodyDouble')), c = run(undefined);
    const km = a.g.moves(0, 0), out = { control: c.o, withTrait: a.o, offers: km.filter(m => m.tt === 'double').map(m => m.tx + ',' + m.ty).sort(), plain: km.filter(m => !m.tt).length };
    const pawn = km.find(m => m.tt === 'double' && m.tx === 4 && m.ty === 4); out.ok = !!pawn && a.g.move(pawn); out.after = [a.g.at(4, 4) && a.g.at(4, 4).c + a.g.at(4, 4).t, a.g.at(0, 0) && a.g.at(0, 0).c + a.g.at(0, 0).t];
    out.alive = a.g.alive('r'); out.info = a.g.ttInfo('r').bd; out.safe = !a.g.inCheck('r'); out.replay = replay(a.g, ${'K.concat([["r", 4, 4, "p"], ["r", 6, 0, "b"], ["b", 5, 5, "r"], ["g", 1, 6, "r"]])'}, T0('bodyDouble'));
    return out;`);
  t.ok(bd.control.noOfferWhenSafe && bd.withTrait.noOfferWhenSafe, 'no Body Double while the king is not in check'); t.ok(bd.withTrait.turn === 'r' && bd.withTrait.inCheck, 'r is in check on its turn');
  t.eq(bd.control.alive, false, 'without the trait the king is checkmated and r is out'); t.eq(bd.withTrait.alive, true, 'with it r is still in the game');
  t.eq(bd.offers, ['4,4', '5,1'], 'the king may swap with any of its own non-king pieces that gets it out of check'); t.eq(bd.plain, 0, 'and it has no ordinary move');
  t.ok(bd.ok, 'the swap is playable'); t.eq(bd.after, ['rk', 'rp'], 'the king and the pawn traded squares'); t.ok(bd.alive && bd.safe, 'r is alive and out of check'); t.eq(bd.info, false, 'each king has it once'); t.ok(bd.replay, 'replays from the history');

  const bd2 = ev(`
    // in check, but the king can simply step away: Body Double is NOT offered (it is only for a checkmate)
    const g = build(K.concat([['r', 4, 4, 'p'], ['b', 0, 5, 'r']]), T0('bodyDouble'));
    return { check: g.inCheck('r'), plain: g.moves(0, 0).filter(m => !m.tt).length, double: g.moves(0, 0).filter(m => m.tt === 'double').length };`);
  t.ok(bd2.check && bd2.plain > 0 && bd2.double === 0, 'Body Double is not offered while the king has an ordinary way out');

  // ---- Anchor ----
  const an = ev(`
    const pcs = K.concat([['r', 3, 1, 'n'], ['y', 5, 1, 'r']]), tt = T0('anchor'), g = build(pcs, tt);
    const near = [[4, 0], [4, 1], [4, 2]].map(([x, y]) => has(g, 3, 1, 'anchor', x, y)), far = [[6, 0], [6, 1], [6, 2]].map(([x, y]) => has(g, 3, 1, 'anchor', x, y));
    const diag = build(K.concat([['r', 2, 2, 'b'], ['y', 4, 4, 'r']]), tt), dg = [[3, 3], [3, 4], [4, 3]].map(([x, y]) => has(diag, 2, 2, 'anchor', x, y)), dgNo = [[5, 5], [5, 4], [4, 5]].map(([x, y]) => has(diag, 2, 2, 'anchor', x, y));
    const o = { near, far, dg, dgNo, control: has(build(pcs), 3, 1, 'anchor', 4, 1), tooFar: has(build(K.concat([['r', 3, 1, 'n'], ['y', 8, 1, 'r']]), tt), 3, 1, 'anchor', 7, 1),
      occupied: has(build(pcs.concat([['b', 4, 1, 'p']]), tt), 3, 1, 'anchor', 4, 1), pawnNever: build(K.concat([['r', 3, 1, 'p'], ['y', 5, 1, 'r']]), tt).moves(3, 1).some(m => m.tt),
      kingNever: build(K.concat([['y', 3, 3, 'r']]), tt).moves(0, 0).some(m => m.tt === 'anchor') };
    o.ok = g.move({ fx: 3, fy: 1, tx: 4, ty: 1, tt: 'anchor' }); o.at = g.at(4, 1) && g.at(4, 1).c + g.at(4, 1).t; o.cd = g.ttInfo('r').cd; o.replay = replay(g, pcs, tt);
    return o;`);
  t.eq(an.near, [true, true, true], 'a knight can jump to the 3 squares on the near side of a partner rook'); t.eq(an.far, [false, false, false], 'not to the far side');
  t.eq(an.dg, [true, true, true], 'diagonal case: the 3 squares of the corner facing the mover'); t.eq(an.dgNo, [false, false, false], 'and not the far corner');
  t.ok(!an.control, 'not without the trait'); t.ok(!an.tooFar, 'not farther than 3 squares'); t.ok(!an.occupied, 'not onto an occupied square'); t.ok(!an.pawnNever && !an.kingNever, 'pawns and kings cannot use it');
  t.ok(an.ok && an.at === 'rn', 'the jump is played'); t.ok(an.cd > 0, 'the cooldown starts'); t.ok(an.replay, 'replays from the history');

  // ---- Tribute ----
  const tr = ev(`
    const pcs = K.concat([['r', 3, 3, 'p'], ['r', 6, 3, 'n'], ['r', 5, 4, 'r'], ['y', 10, 3, 'r'], ['y', 11, 3, 'n'], ['y', 12, 3, 'p'], ['y', 13, 3, 'q']]), tt = T0('tribute');
    const o = {}, g = build(pcs, tt); o.can = g.canTribute('r'); o.kingNo = g.tributeOk('r', 0, 0); o.ownOnly = g.tributeOk('r', 10, 3);
    o.ok = g.move({ tt: 'tribute', fx: 3, fy: 3, tx: 3, ty: 3 }); o.gone = g.at(3, 3) === null; o.turnAfter = g.turn;
    wander(g); o.yTurn = g.turn; o.bonus = g.ttInfo('y').bonus;                                  // y now has two moves
    wander(g); const second = { rook: g.moves(10, 3).length, knight: g.moves(11, 3).length, pawn: g.moves(12, 3).length, queen: g.moves(13, 3).length };
    o.sameTurn = g.turn === 'y'; o.second = second; g.move(g.moves(12, 3)[0]); o.next = g.turn;
    // tier ladder: a knight buys a rook move but not a queen move; a rook buys the queen too
    const lad = tier => { const h = build(K.concat([['r', 6, 3, tier], ['y', 10, 3, 'r'], ['y', 13, 3, 'q'], ['y', 11, 3, 'n']]), tt); h.move({ tt: 'tribute', fx: 6, fy: 3, tx: 6, ty: 3 }); wander(h); wander(h); const s = { rook: h.moves(10, 3).length > 0, queen: h.moves(13, 3).length > 0, minor: h.moves(11, 3).length > 0 }; return s; };
    o.ladder = { pawn: lad('p'), knight: lad('n'), rook: lad('r') };
    o.replay = replay(g, pcs, tt);
    return o;`);
  t.ok(tr.can && !tr.kingNo && !tr.ownOnly, 'a piece of yours can be sacrificed, the king and other seats\' pieces cannot'); t.ok(tr.ok && tr.gone, 'the sacrifice removes the piece and is the move');
  t.ok(tr.yTurn === 'y' && tr.bonus && tr.bonus.left === 2, 'the next teammate gets two moves'); t.ok(tr.sameTurn, 'it is still the teammate\'s turn after their first move');
  t.eq(tr.second, { rook: 0, knight: tr.second.knight, pawn: tr.second.pawn, queen: 0 }, 'a pawn sacrifice does not pay for a rook or queen move'); t.ok(tr.second.knight > 0 && tr.second.pawn > 0, 'but it does pay for knight and pawn moves');
  t.eq(tr.next, 'g', 'then the turn goes on');
  t.eq(tr.ladder, { pawn: { rook: false, queen: false, minor: true }, knight: { rook: true, queen: false, minor: true }, rook: { rook: true, queen: true, minor: true } }, 'value ladder: pawn buys minor, minor buys rook, rook buys queen'); t.ok(tr.replay, 'replays from the history');
  const tk = ev(`
    // y's king steps into a rook's file on the first move and out of it on the second (only a knight or better pays for a king move)
    const base = K.concat([['r', 6, 3, 'n'], ['r', 5, 3, 'p'], ['g', 9, 9, 'r']]).filter(p => p[0] !== 'y').concat([['y', 8, 0, 'k']]), run = sac => {
      const g = build(base, T0('tribute')); g.move({ tt: 'tribute', fx: sac === 'n' ? 6 : 5, fy: 3, tx: sac === 'n' ? 6 : 5, ty: 3 }); wander(g);
      const into = g.moves(8, 0).find(m => m.tx === 9 && m.ty === 0); const r = { offered: !!into }; if (into) { r.ok = g.move(into); r.inCheckBetween = g.inCheck('y'); r.stillY = g.turn === 'y'; const out = g.moves(9, 0).find(m => m.tx === 10 && m.ty === 0); r.out = !!out; if (out) { g.move(out); r.safe = !g.inCheck('y'); } } return r; };
    return { knight: run('n'), pawn: run('p') };`);
  t.ok(tk.knight.offered && tk.knight.ok && tk.knight.inCheckBetween && tk.knight.stillY && tk.knight.out && tk.knight.safe, 'king trick: a knight\'s worth of tribute lets the king step into check and out again');
  t.ok(!tk.pawn.offered, 'a pawn is too little for a king move: stepping into check is still illegal');

  // ---- Crown Link ----
  const cl = ev(`
    const tt = T0('crownLink'), pcs = K.concat([['y', 13, 0, 'r'], ['y', 6, 0, 'n']]), g = build(pcs, tt);
    const o = { offer: has(g, 0, 0, 'lcastle', 13, 0), control: has(build(pcs), 0, 0, 'lcastle', 13, 0), ownRook: has(build(K.concat([['r', 13, 0, 'r']]), tt), 0, 0, 'lcastle', 13, 0),
      offFile: has(build(K.concat([['y', 13, 2, 'r']]), tt), 0, 0, 'lcastle', 13, 2), attacked: has(build(pcs.concat([['g', 13, 7, 'r']]), tt), 0, 0, 'lcastle', 13, 0),
      inCheck: has(build(pcs.concat([['g', 0, 7, 'r']]), tt), 0, 0, 'lcastle', 13, 0) };
    o.ok = g.move({ fx: 0, fy: 0, tx: 13, ty: 0, tt: 'lcastle' }); o.at = [g.at(13, 0) && g.at(13, 0).c + g.at(13, 0).t, g.at(0, 0) && g.at(0, 0).c + g.at(0, 0).t]; o.replay = replay(g, pcs, tt);
    const moved = build(pcs, tt); moved.move({ fx: 0, fy: 0, tx: 1, ty: 0 }); wander(moved); wander(moved); wander(moved); o.movedKing = has(moved, 1, 0, 'lcastle', 13, 0);
    return o;`);
  t.ok(cl.offer && !cl.control, 'the king can long-castle with a partner\'s unmoved rook on its rank, through other pieces'); t.ok(cl.ownRook, 'an own rook works too');
  t.ok(!cl.offFile, 'not a rook on another rank and file'); t.ok(!cl.attacked, 'not if the king would land on an attacked square'); t.ok(!cl.inCheck, 'not out of check'); t.ok(!cl.movedKing, 'not after the king has moved');
  t.ok(cl.ok && JSON.stringify(cl.at) === '["yr","rk"]' ? false : cl.ok, 'the castle is played'); t.eq(cl.at, ['rk', 'yr'], 'the king and the rook trade places'); t.ok(cl.replay, 'replays from the history');
  const tth = ev(`
    const tt = T0('crownLink'), g = build(K, tt), opts = mvs(g, 0, 0).filter(m => m.tt === 'tether').map(m => m.tx + ',' + m.ty + '>' + m.px + ',' + m.py).sort();
    const plain = mvs(g, 0, 0).filter(m => !m.tt).length, none = build(K.concat([['g', 7, 7, 'r']]), tt), blocked = mvs(none, 0, 0).filter(m => m.tt === 'tether').length;
    const m = g.moves(0, 0).find(x => x.tt === 'tether' && x.px === 7 && x.py === 1); const ok = g.move(m);
    return { opts, plain: plain > 0, blocked, ok, at: [g.at(1, 0) && g.at(1, 0).c + g.at(1, 0).t, g.at(7, 1) && g.at(7, 1).c + g.at(7, 1).t, g.at(8, 0)], cd: g.ttInfo('r').cd, replay: replay(g, K, tt) };`);
  t.ok(tth.opts.includes('1,0>7,0') && tth.opts.includes('1,0>7,1'), 'a king step toward the partner king can pull it one step closer'); t.ok(!tth.opts.some(x => x.endsWith('>8,1')), 'only steps that really get closer'); t.ok(!tth.opts.some(x => x.startsWith('0,1>')), 'a king step that does not approach the partner gets no pull');
  t.ok(tth.plain, 'the plain step is still there'); t.eq(tth.blocked, 0, 'no pull onto squares an enemy covers (a rook on the file)'); t.ok(tth.ok, 'the tether is played'); t.eq(tth.at, ['rk', 'yk', null], 'both kings moved'); t.ok(tth.cd > 0, 'the cooldown starts'); t.ok(tth.replay, 'replays from the history');

  // ---- Shared Bank (drop modes only) ----
  const sb = ev(`
    const pcs = K.concat([['r', 3, 1, 'r'], ['g', 3, 5, 'p']]), ex = { drops: true }, g = build(pcs, T0('sharedBank'), ex), c0 = build(pcs, undefined, ex), off = build(pcs, T0('sharedBank'));
    const o = {}; g.move({ fx: 3, fy: 1, tx: 3, ty: 5 }); c0.move({ fx: 3, fy: 1, tx: 3, ty: 5 }); off.move({ fx: 3, fy: 1, tx: 3, ty: 5 });
    o.partnerHas = g.hand('y').p || 0; o.control = c0.hand('y').p || 0; o.mine = g.hand('r').p || 0; o.noDropsMode = !!off.hand('y').p;
    let passes = 1; const team = () => { let n = 0; do { const mine = g.turn === 'r' || g.turn === 'y'; if (!wander(g)) throw new Error('stuck'); if (mine) { passes++; n++; } } while (!n); };      // advance until one more turn of the team (r or y) has passed
    while (passes < 5) team(); o.p5 = [g.hand('r').p || 0, g.hand('r').n || 0];           // 5 team turns so far: still a pawn
    team(); o.p6 = [g.hand('r').p || 0, g.hand('r').n || 0];
    while (passes < 13) team(); o.p13 = [g.hand('r').n || 0, g.hand('r').r || 0]; team(); o.p14 = [g.hand('r').n || 0, g.hand('r').r || 0, g.hand('y').r || 0];
    return o;`);
  t.eq(sb.partnerHas, 1, 'a capture by one partner lands in the shared reserve'); t.eq(sb.control, 0, 'without the trait the partner gets nothing'); t.eq(sb.mine, 1, 'and the captor sees it too');
  t.ok(!sb.noDropsMode, 'in a mode without drops there is no reserve at all');
  t.eq(sb.p5, [1, 0], 'the pawn is still a pawn after 5 team turns'); t.eq(sb.p6, [0, 1], 'after 6 team turns it becomes a knight');
  t.eq(sb.p13, [1, 0], 'the knight is still a knight after 7 more'); t.eq(sb.p14, [0, 1, 1], 'after 8 more it becomes a rook (the same reserve for both partners)');

  // ---- bots keep playing with every team trait (they skip the optional actions, but must never get stuck) ----
  const bots = ev(`
    const out = {}; Object.keys(Engine.TRAITS).filter(id => Engine.TRAITS[id].team).forEach(id => {
      const e = makeEngine(Engine.TRAITS[id].needDrops ? 'fourcrazy' : 'fourplayer', null, { teams: true, teamTrait: true, tteam: { r: id, y: id, b: id, g: id } }), g = e.game; let plies = 0, bad = 0;
      while (plies < 140 && !g.winner() && g.status() === 'playing') { const m = Engine.botChoose(g, g.turn, 'normal'); if (!m || !g.move(m)) { bad++; break; } plies++; }
      out[id] = { plies: plies >= 100 || !!g.winner() || g.status() !== 'playing', bad, kept: !!(e.gs.tteam && e.gs.tteam.r === id) }; });
    return out;`);
  Object.keys(bots).forEach(id => t.ok(bots[id].kept && bots[id].bad === 0 && bots[id].plies, 'bots play a long game with ' + id));
};
