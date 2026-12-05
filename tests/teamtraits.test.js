// Team traits in the engine (headless): the shared per-team trait map, Mutual Defence, Avenger Pact, Relay Pawns, Inheritance and Open Ranks.
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'team traits (engine): Mutual Defence, Avenger Pact, Relay Pawns, Open Ranks, Inheritance, settings cleaning';
exports.run = async t => {
  const root = path.join(__dirname, '..'), ctx = vm.createContext({ console, Math, Date, JSON }); ctx.globalThis = ctx;
  for (const f of ['engine.js', 'imperial.js', 'promotion.js', 'core.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  vm.runInContext(`
    // pieces = [seat, x, y, type] in board squares; tt = { r: id, y: id, b: id, g: id } (the team trait of each seat, optional)
    const INV = { wide: { r: (x, y) => [x, y], y: (x, y) => [x - 8, y], b: (x, y) => [15 - x, 9 - y], g: (x, y) => [7 - x, 9 - y] },
                  cross: { r: (x, y) => [x - 3, y], b: (x, y) => [10 - y, x], y: (x, y) => [10 - x, 13 - y], g: (x, y) => [y - 3, 13 - x] } };
    globalThis.build = (wide, pieces, tt) => { const armies = { r: [], b: [], y: [], g: [] };
      pieces.forEach(([c, x, y, ty]) => { const [u, r] = INV[wide ? 'wide' : 'cross'][c](x, y); armies[c].push({ u, r, t: ty }); });
      return Engine.create(Object.assign({}, Engine.FOUR, { seats: ['r', 'b', 'y', 'g'], dead: [], teams: { r: 0, y: 0, b: 1, g: 1 }, board: wide ? 'wide' : undefined, height: 10, armies, tteam: tt })); };
    globalThis.canGo = (g, x, y, tx, ty, fn) => (g[fn || 'reach'](x, y) || []).some(m => m.tx === tx && m.ty === ty);
    globalThis.T0 = id => ({ r: id, y: id }), globalThis.T1 = id => ({ b: id, g: id });
    globalThis.KINGS = [['r', 0, 0, 'k'], ['y', 8, 0, 'k'], ['b', 15, 9, 'k'], ['g', 7, 9, 'k']];
  `, ctx);
  const ev = code => JSON.parse(vm.runInContext('JSON.stringify((() => {' + code + '})())', ctx));

  // ---- Mutual Defence (team 0 = r + y); the enemy rook at (3,7) hits the pawn at (3,3) ----
  const md = ev(`
    const K = KINGS, tt = T0('mutualDefence'), P = ['r', 3, 3, 'p'], atk = ['g', 3, 7, 'r'];
    const at = (extra, trait) => canGo(build(true, K.concat([P, atk], extra), trait ? tt : undefined), 3, 7, 3, 3);
    return { control: at([], false), noGuard: at([], true), ownKnight: at([['r', 2, 1, 'n']], true), partnerKnight: at([['y', 5, 2, 'n']], true), bishop: at([['r', 5, 5, 'b']], true),
      bishopBlocked: at([['r', 5, 5, 'b'], ['r', 4, 4, 'p']], true), rookNoGuard: at([['r', 3, 1, 'r']], true), queenNoGuard: at([['y', 6, 3, 'q']], true), enemyKnight: at([['g', 2, 1, 'n']], true),
      knightStillTakeable: canGo(build(true, K.concat([P, ['r', 2, 1, 'n'], ['g', 2, 7, 'r']]), tt), 2, 7, 2, 1) };`);
  t.eq(md.control, true, 'without the trait the pawn can be taken'); t.eq(md.noGuard, true, 'with the trait but no guard it can still be taken');
  t.eq(md.ownKnight, false, 'a knight of your own guards the pawn'); t.eq(md.partnerKnight, false, 'a partner\'s knight guards it too');
  t.eq(md.bishop, false, 'a bishop on the diagonal guards it'); t.eq(md.bishopBlocked, true, 'a bishop with a blocked diagonal does not guard');
  t.eq(md.rookNoGuard, true, 'a rook does not guard'); t.eq(md.queenNoGuard, true, 'a queen does not guard'); t.eq(md.enemyKnight, true, 'an ENEMY knight does not guard');
  t.eq(md.knightStillTakeable, true, 'the guarding knight itself can be captured (it is not protected)');

  // ---- Avenger Pact (team 1 = b + g); r moves first ----
  const av = ev(`
    const K = KINGS, tt = T1('avengerPact');
    const play = (pieces, from, to, trait) => { const g = build(true, K.concat(pieces), trait ? tt : undefined); const ok = g.move({ fx: from[0], fy: from[1], tx: to[0], ty: to[1] }); const q = g.at(to[0], to[1]); return { ok, left: q ? q.c + q.t : null }; };
    return { rook: play([['r', 5, 1, 'r'], ['b', 5, 5, 'r']], [5, 1], [5, 5], true), control: play([['r', 5, 1, 'r'], ['b', 5, 5, 'r']], [5, 1], [5, 5], false),
      queen: play([['r', 5, 1, 'r'], ['g', 5, 5, 'q']], [5, 1], [5, 5], true), pawnTakes: play([['r', 4, 4, 'p'], ['b', 5, 5, 'r']], [4, 4], [5, 5], true),
      knightVictim: play([['r', 5, 1, 'r'], ['b', 5, 5, 'n']], [5, 1], [5, 5], true), kingTakes: play([['b', 1, 1, 'q']], [0, 0], [1, 1], true) };`);
  t.eq(av.rook, { ok: true, left: null }, 'capturing a team rook destroys the capturer too'); t.eq(av.control, { ok: true, left: 'rr' }, 'without the trait the capturer survives');
  t.eq(av.queen, { ok: true, left: null }, 'a captured queen (partner seat) avenges as well'); t.eq(av.pawnTakes, { ok: true, left: null }, 'a pawn that captures a rook is destroyed too');
  t.eq(av.knightVictim, { ok: true, left: 'rr' }, 'a captured knight is not avenged'); t.eq(av.kingTakes, { ok: true, left: 'rk' }, 'a king that captures survives');

  // ---- Relay Pawns ----
  const rl = ev(`
    const K = KINGS, tt = T0('relayPawns');
    const hit = (pieces, trait) => canGo(build(true, K.concat(pieces), trait ? tt : undefined), 6, 4, 7, 3);
    // cross board, r pawn at (6,5) with a partner (y) pawn right ahead at (6,6)
    const sq = (c, x, y) => [c, x, y, 'p'], KX = [['r', 3, 0, 'k'], ['y', 10, 13, 'k'], ['b', 0, 10, 'k'], ['g', 13, 3, 'k']];
    const steps = (ahead, trait) => { const g = build(false, KX.concat([sq('r', 6, 5), ahead]), trait ? tt : undefined); return (g.moves(6, 5) || []).map(m => m.tx + ',' + m.ty).sort(); };
    return { sideControl: hit([['r', 7, 3, 'p'], ['y', 8, 3, 'p'], ['g', 6, 4, 'p']], false), sideShield: hit([['r', 7, 3, 'p'], ['y', 8, 3, 'p'], ['g', 6, 4, 'p']], true),
      loneStillTaken: canGo(build(true, K.concat([['r', 3, 3, 'p'], ['g', 2, 4, 'p']]), tt), 2, 4, 3, 3), rookStillTakes: canGo(build(true, K.concat([['r', 7, 3, 'p'], ['y', 8, 3, 'p'], ['g', 7, 7, 'r']]), tt), 7, 7, 7, 3),
      stepsWith: steps(['y', 6, 6, 'p'], true), stepsControl: steps(['y', 6, 6, 'p'], false), stepsEnemyBlock: steps(['b', 6, 6, 'r'], true) };`);
  t.eq(rl.sideControl, true, 'without the trait an enemy pawn takes the pawn'); t.eq(rl.sideShield, false, 'a partner pawn beside it shields it from enemy pawns');
  t.eq(rl.loneStillTaken, true, 'a pawn with no partner beside it can still be taken'); t.eq(rl.rookStillTakes, true, 'the shield only works against pawns');
  t.eq(rl.stepsWith, ['5,6', '7,6'], 'blocked head-on by a partner pawn: two diagonal steps'); t.eq(rl.stepsControl, [], 'without the trait the pawn is simply stuck');
  t.eq(rl.stepsEnemyBlock, [], 'an enemy blocker gives no diagonal step');

  // ---- Open Ranks and Inheritance now come from the team trait ----
  const op = ev(`
    const K = KINGS, pcs = [['r', 3, 1, 'r'], ['y', 3, 3, 'n'], ['g', 3, 6, 'p']];
    const g1 = build(true, K.concat(pcs), T0('openRanks')), g0 = build(true, K.concat(pcs));
    return { through: [canGo(g1, 3, 1, 3, 6), canGo(g1, 3, 1, 3, 3), canGo(g1, 3, 1, 3, 2)], control: canGo(g0, 3, 1, 3, 6) };`);
  t.eq(op.through, [true, false, true], 'Open Ranks (team trait): slides through the partner, never lands on it, still moves to open squares'); t.eq(op.control, false, 'without it the partner blocks the rook');
  const inh = ev(`
    const run = trait => { const g = build(true, KINGS.concat([['r', 14, 5, 'r'], ['r', 0, 8, 'r'], ['r', 13, 3, 'r']]), trait ? T1('inheritance') : undefined);
      const ok = g.move({ fx: 13, fy: 3, tx: 15, ty: 3 }), q = g.at(15, 9); return { ok, alive: g.alive('b'), king: q ? [q.c, q.t, !!q.dead] : null }; };
    return { with: run(true), without: run(false) };`);
  t.eq(inh.with.ok, true, 'the mating move is legal'); t.eq(inh.with.alive, false, 'the checkmated player is out');
  t.eq(inh.with.king, ['g', 'c', false], 'Inheritance (team trait): the pieces pass to the partner (the king becomes a commoner)');
  t.eq(inh.without.king && inh.without.king[2], true, 'without the trait the pieces turn gray');

  // ---- settings cleaning (core.js): bad team traits never reach the engine; the option needs teams and a mode that supports it ----
  const cl = ev(`
    const tt = { r: 'mutualDefence', y: 'mutualDefence', b: 'flanker', g: 'nonsense', x: 'avengerPact' };
    const a = makeEngine('fourplayer', null, { teams: true, teamTrait: true, tteam: tt }).gs, b = makeEngine('fourplayer', null, { teams: false, teamTrait: true, tteam: tt }).gs,
          c = makeEngine('standard', null, { teams: true, teamTrait: true, tteam: tt }).gs, d = makeEngine('fouralice', null, { teams: true, teamTrait: true, tteam: tt }).gs;
    return { a: [a.teamTrait, a.tteam], b: [b.teamTrait, b.tteam], c: [c.teamTrait, c.tteam], d: [d.teamTrait, d.tteam] };`);
  t.eq(cl.a, [true, { r: 'mutualDefence', y: 'mutualDefence' }], 'only real team traits for real seats are kept'); t.eq(cl.b, [false, null], 'no teams: the option is off');
  t.eq(cl.c, [false, null], 'a two-player mode ignores it'); t.eq(cl.d, [false, null], 'a mode without the option ignores it');
};
