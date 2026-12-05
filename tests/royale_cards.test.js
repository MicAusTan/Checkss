// Chess Royale new cards (headless sim): Berolina Pawn + Phalanx, Alfil, Wazir (two intervals), per-pawn-type promotion cap, trade rule by interval.
const Royale = require('../royale.js');
exports.name = 'royale cards: Berolina, Berolina Phalanx, Alfil, Wazir (two intervals), promotion cap per pawn type, trade rule';
exports.run = async t => {
  const BER = '\u03c1', WAZ = '\u03c8', ALF = '\u03be', NIT = '\u03bd';
  const mk = o => { o = o || {}; return Royale.create(Object.assign({ shuffle: false }, o, { cfg: Object.assign({ TOWERS_FIRE: false, ORDER_COOLDOWN: 0 }, o.cfg || {}) })); };
  const I = { idle: true };
  const run = (sim, n) => { let ev = []; for (let i = 0; i < n; i++) ev = ev.concat(sim.step()); return ev; };
  const get = (sim, id) => sim.st.units.find(v => v.id === id), pos = (sim, id) => { const u = get(sim, id); return u ? [u.x, u.y] : null; };
  const noWait = sim => sim.st.units.forEach(u => { u.ready = 0; });

  // ---- cards exist with sane numbers
  const D = Royale.DEFS;
  t.ok(D[BER] && D[WAZ] && D[ALF] && Royale.CARDS.phb, 'the new cards are defined');
  t.eq([D[WAZ].cost, D[WAZ].hp, D[WAZ].dmg, D[WAZ].cdMove, D[WAZ].cdAtk], [5, 8, 4, 4, 8], 'Wazir: cost 5, Health 8, Damage 4, moves every 1 s, attacks every 2 s');
  t.ok(D[WAZ].hp > D.r.hp && D[WAZ].cost > D.r.cost && D[WAZ].dmg > D.r.dmg, 'the Wazir costs more, has more Health and hits harder than the Rook');
  t.eq([D[ALF].cost, D[ALF].hp, D[ALF].dmg], [2, 2, 2], 'Alfil: cost 2, Health 2, Damage 2'); t.eq([D[BER].cost, D[BER].hp, D[BER].dmg], [1, 1, 1], 'Berolina: a 1/1/1 pawn');

  // ---- Berolina: steps diagonally, hits straight ahead
  let s = mk(); const b1 = s._.place('w', BER, 5, 3); noWait(s); s.step(); t.ok(Math.abs(get(s, b1.id).x - 5) === 1 && get(s, b1.id).y === 4, 'a Berolina steps one square diagonally forward');
  run(s, 4); t.ok(get(s, b1.id).y === 5 && get(s, b1.id).x !== get(s, b1.id).lastDx + 99, 'and keeps going (one rank per second)');
  s = mk(); const b2 = s._.place('w', BER, 5, 5), foe = s._.place('b', 'p', 5, 6, I); noWait(s); s.step(); t.ok(!get(s, foe.id), 'it hits the piece straight ahead'); t.eq(pos(s, b2.id), [5, 6], 'and a kill moves it straight onto the square');
  s = mk(); const b3 = s._.place('w', BER, 5, 5), diag = s._.place('b', 'p', 6, 6, I); noWait(s); s.step(); t.ok(!!get(s, diag.id), 'it does NOT hit a piece on its diagonal (that pawn is safe from it)');
  s = mk(); const dstep = s._.place('w', 'p', 4, 5), b4 = s._.place('b', BER, 5, 6); noWait(s); s.step(); t.ok(!get(s, b4.id) && !!get(s, dstep.id), 'a pawn on a Berolina\u2019s diagonal can hit it, and the Berolina cannot answer');

  s = mk(); const be = s._.place('b', BER, 5, 6), pw = s._.place('w', 'p', 5, 5); noWait(s); s.step(); t.ok(!get(s, pw.id) && !!get(s, be.id), 'a Berolina beats a pawn standing directly in front of it (the pawn cannot hit what is straight ahead)');
  // trade rules
  s = mk(); const ba = s._.place('w', BER, 5, 5), bb = s._.place('b', BER, 5, 6); noWait(s); s.step(); t.ok(!get(s, ba.id) && !get(s, bb.id), 'two Berolinas facing each other trade (same interval)');
  s = mk(); const pa = s._.place('w', 'p', 4, 5), pb = s._.place('b', 'p', 5, 6); noWait(s); s.step(); t.ok(!get(s, pa.id) && !get(s, pb.id), 'two ordinary pawns still trade');
  // ---- Haste: a 5x5 spell, friendly pieces act 1.5x as often for 6 s; the trade rule yields to it
  s = mk(); s.st.mat.w = 99999; s.st.hands.w.hand[0] = 'haste'; const hp1 = s._.place('w', 'p', 4, 5), hp2 = s._.place('w', 'p', 8, 5), cold = s._.place('w', 'p', 2, 2); noWait(s);
  t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }).ok, 'Haste can be cast on a 5x5 area'); run(s, 3);
  t.ok(get(s, hp1.id).hasteUntil > s.st.tick, 'friendly pieces in the area are hasted'); t.ok(!get(s, cold.id).hasteUntil, 'a piece outside the area is not');
  const sn = s.snapshot().units.find(u => u.id === hp1.id); t.ok(sn.hasteUntil > 0, 'the snapshot reports it');
  s = mk(); const hz = s._.place('w', 'q', 5, 3, I); noWait(s); get(s, hz.id).hasteUntil = 1000; const rd = []; for (let i = 0; i < 24; i++) { get(s, hz.id).idle = false; get(s, hz.id).ready = 0; const before = s.st.tick; get(s, hz.id).ready = s.st.tick; s.step(); rd.push(get(s, hz.id).ready - before); } t.eq(rd.slice(0, 6).reduce((a, x) => a + x, 0) / 6 <= 3 && rd.slice(0, 6).every(x => x >= 2 && x <= 3), true, 'a hasted 4 tick interval runs 2 to 3 ticks');
  s = mk(); const hq = s._.place('w', 'r', 5, 3, I); get(s, hq.id).hasteUntil = 10 ** 6; get(s, hq.id).idle = false; noWait(s); let tot = 0, cnt = 0; for (let i = 0; i < 60; i++) { const b4 = get(s, hq.id).ready; s.step(); if (get(s, hq.id).ready !== b4) { cnt++; tot += get(s, hq.id).ready - (s.st.tick - 1); } } t.ok(Math.abs(tot / cnt - 8 / 3) < 0.2, 'over time a hasted interval averages exactly two thirds (2.67 ticks)');
  s = mk(); const ha = s._.place('w', 'p', 4, 5), hb = s._.place('b', 'p', 5, 6); noWait(s); get(s, ha.id).hasteUntil = 1000; s.step(); t.ok(!!get(s, ha.id) && !get(s, hb.id), 'a hasted pawn does not trade: it wins the duel on its speed');
  s = mk(); const hc = s._.place('w', 'p', 4, 5), hd = s._.place('b', 'p', 5, 6); noWait(s); get(s, hd.id).hasteUntil = 1000; s.step(); t.ok(!!get(s, hc.id) && !get(s, hd.id), 'a hasted pawn that is hit first does not strike back: no trade (speed only helps over time)');
  // ---- Berolina: sideways as a last resort
  s = mk(); const bs = s._.place('w', BER, 5, 8); s._.place('b', 'q', 4, 9, I); s._.place('b', 'q', 6, 9, I); const bsx = s._.place('b', 'n', 3, 8, I); noWait(s); s.st.barr.push({ x: 4, y: 9, until: 1000 }, { x: 6, y: 9, until: 1000 }); s.st.units = s.st.units.filter(u => u.t !== 'q'); s.step();
  t.ok(Math.abs(get(s, bs.id).x - 5) === 1 && get(s, bs.id).y === 8, 'with both diagonals blocked a Berolina steps sideways instead of waiting');
  // promotion
  s = mk(); const bp = s._.place('w', BER, 2, 17); get(s, bp.id).promoteTo = 'q'; noWait(s); s.step(); s.step(); run(s, 8); t.ok(['q'].includes(get(s, bp.id).t) && get(s, bp.id).from === BER, 'a Berolina promotes on the last rank and remembers it came from a Berolina');

  // ---- promotion cap per pawn type: a Pawn and a Berolina can each have a promoted Queen
  s = mk(); const pp = s._.place('w', 'p', 3, 18), pq = s._.place('w', BER, 7, 18); get(s, pp.id).promoteTo = 'q'; get(s, pq.id).promoteTo = 'q'; noWait(s); run(s, 2);
  t.eq([get(s, pp.id).t, get(s, pq.id).t], ['q', 'q'], 'a Pawn and a Berolina can each become a Queen');
  s = mk({ cfg: { PROMO_FALLBACK: false } }); const p1 = s._.place('w', 'p', 3, 18), p2 = s._.place('w', 'p', 7, 18); get(s, p1.id).promoteTo = 'q'; get(s, p2.id).promoteTo = 'q'; noWait(s); run(s, 2);
  t.eq([get(s, p1.id).t, get(s, p2.id).t], ['q', 'p'], 'but two ordinary pawns cannot both (the second waits)');

  // ---- Berolina Phalanx
  s = mk(); s.st.mat.w = 99999; s.st.hands.w.hand[0] = 'phb'; t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 4 }).ok, 'a Berolina Phalanx can be deployed'); s.step();
  t.eq(s.st.units.filter(u => u.side === 'w').map(u => u.t).join(), [BER, BER, BER].join(), 'it puts three Berolinas side by side'); t.eq(Royale.CARDS.phb.cost, 2, 'for 2 Material');

  // ---- Alfil: leaps exactly two squares diagonally
  s = mk(); const a1 = s._.place('w', ALF, 5, 6); const L = s._.attackSquares ? s._.attackSquares(a1).map(q => q.join(',')).sort() : null;
  if (L) t.eq(L, ['3,4', '3,8', '7,4', '7,8'], 'Alfil reaches exactly the four squares two away diagonally');
  s = mk(); const a2 = s._.place('w', ALF, 5, 8), wallB = s._.place('b', 'q', 6, 9, I), tgt = s._.place('b', 'p', 7, 10, I); noWait(s); s.step(); t.ok(!!get(s, tgt.id) && get(s, tgt.id).hp === 1 && pos(s, a2.id) !== null, 'the Alfil ignores pieces completely (even a pawn it could hit)');
  s = mk(); const a4 = s._.place('w', ALF, 2, 7); noWait(s); const F0 = s.st.towers.find(x => x.side === 'b' && x.kind === 'fortress'); run(s, 120); t.ok(F0.hp < F0.maxhp, 'it leaps on (by its own lattice, over everything) until it can hit the Fortress');
  const par = []; s = mk(); const a5 = s._.place('w', ALF, 4, 3); noWait(s); for (let i = 0; i < 12; i++) { s.step(); const u = get(s, a5.id); par.push((u.x % 2) + ',' + (u.y % 2)); } t.eq(new Set(par).size, 1, 'an Alfil stays on its quarter of the board (same parity of x and y for life)');
  s = mk(); s._.place('b', 'r', 6, 9, I); const a6 = s._.place('w', ALF, 4, 8); noWait(s); run(s, 4); t.ok(get(s, a6.id).y >= 8, 'a Barricade or piece on the leap path does not block it');

  // ---- Wazir: two intervals
  s = mk(); const w1 = s._.place('w', WAZ, 5, 4); noWait(s); s.step(); const r1 = get(s, w1.id).ready - s.st.tick + 1;
  t.eq([Math.abs(get(s, w1.id).x - 5) + Math.abs(get(s, w1.id).y - 4), get(s, w1.id).ready], [1, 4], 'a Wazir moves one square and recovers for 1 s (4 ticks)');
  s = mk(); const w2 = s._.place('w', WAZ, 5, 5), v = s._.place('b', 'q', 5, 6, I); noWait(s); s.step(); t.eq([get(s, v.id).hp, get(s, w2.id).ready], [1, 8], 'a Wazir attack (Damage 4 on a Queen) recovers for 2 s (8 ticks)');
  s = mk(); const w3 = s._.place('w', WAZ, 5, 4); noWait(s); s.step(); t.eq(s.snapshot().units.find(u => u.id === w3.id).cd, 4, 'the snapshot reports the interval it is actually running (move: 4)');
  s = mk(); const w4 = s._.place('w', WAZ, 5, 5), v2 = s._.place('b', 'q', 5, 6, I); noWait(s); s.step(); t.eq(s.snapshot().units.find(u => u.id === w4.id).cd, 8, 'and after an attack: 8');
  s = mk(); const w5 = s._.place('w', WAZ, 5, 5), v3 = s._.place('b', 'p', 5, 6, I); noWait(s); s.step(); t.eq([pos(s, w5.id), get(s, w5.id).ready], [[5, 6], 8], 'a killing blow that moves the Wazir still counts as an attack (8 ticks)');
  s = mk(); const w6 = s._.place('w', WAZ, 5, 4); noWait(s); const seen = []; for (let i = 0; i < 12; i++) { s.step(); seen.push(get(s, w6.id).y); } t.eq(Math.abs(get(s, w6.id).x - 5) + Math.abs(get(s, w6.id).y - 4), 3, 'it plods one square per second (3 squares in 3 s)');
  // orders: Wazir takes Hold, ignores Move
  s = mk(); const w7 = s._.place('w', WAZ, 5, 4); t.ok(s.command('w', { type: 'order', ids: [w7.id], order: 'hold' }).ok, 'the Wazir can Hold'); t.ok(!s.command('w', { type: 'move', ids: [w7.id], x: 5, y: 6 }).ok, 'and ignores Move');

  {
  // ---- Nightrider: tower-shy hunter
  t.ok(D[NIT] && D[NIT].cost === 5 && D[NIT].hp === 2 && D[NIT].dmg === 2, 'Nightrider: cost 5, Health 2, Damage 2 (a fragile defender)');
  s = mk(); const n1 = s._.place('w', NIT, 5, 5); const NL = s._.attackSquares(n1).map(q => q.join(',')).sort(); t.ok(NL.includes('6,7') && NL.includes('4,3') && NL.includes('3,9') && !NL.includes('7,8'), 'it rides the knight jump along a line (up to 2 jumps)');
  s = mk(); const n2 = s._.place('w', NIT, 5, 5), v1 = s._.place('b', 'q', 6, 7, I), v2 = s._.place('b', 'p', 4, 7, I); noWait(s); s.step(); t.ok(get(s, v1.id).hp === 3 && !!get(s, v2.id) && get(s, v2.id).hp === 1, 'it hits the dearest piece in reach (the Queen, not the pawn)');
  s = mk(); const n3 = s._.place('w', NIT, 5, 12), v3 = s._.place('b', 'p', 7, 13, I); noWait(s); const fort = s.st.towers.find(x => x.side === 'b' && x.kind === 'fortress'); const f0 = fort.hp; run(s, 20); t.eq(fort.hp, f0, 'it ignores towers (the Fortress is untouched)');
  s = mk(); const n4 = s._.place('w', NIT, 5, 10), bait = s._.place('b', 'q', 5, 15, I); noWait(s); run(s, 24); t.ok(get(s, bait.id).hp === 5, 'it will not hit a piece that stands under enemy tower fire');
  s = mk(); const n5 = s._.place('w', NIT, 5, 6), prey = s._.place('b', 'q', 0, 8, I); noWait(s); const exposedNow = () => s.st.towers.some(x => x.side === 'b' && x.hp > 0 && Math.max(x.x0 - get(s, n5.id).x, 0, get(s, n5.id).x - (x.x0 + x.w - 1)) <= (x.kind === 'fortress' ? 4 : 3) && Math.max(x.y0 - get(s, n5.id).y, 0, get(s, n5.id).y - (x.y0 + x.h - 1)) <= (x.kind === 'fortress' ? 3 : 3)); let ever = false; for (let i = 0; i < 80; i++) { s.step(); if (exposedNow()) ever = true; } t.ok(!ever, 'it never enters the range of an enemy tower'); t.ok(!get(s, prey.id) || get(s, prey.id).hp < 5, 'and still hunts a piece on its own side');
  s = mk(); const n6 = s._.place('w', NIT, 5, 5), mine = s._.place('w', 'q', 6, 7, I), foe2 = s._.place('b', 'p', 4, 7, I); noWait(s); s.step(); t.ok(!!get(s, mine.id) && !get(s, foe2.id), 'it never hits its own pieces');
  t.ok(s.command('w', { type: 'order', ids: [n6.id], order: 'hold' }).ok && !s.command('w', { type: 'move', ids: [n6.id], x: 5, y: 7 }).ok, 'it takes Hold and ignores Move');
  }
  {
    // ---- Alfil: dodges one tower shot every 5 s and leaps away
    const CANNON = '\u03c0', MORTAR = '\u03c5';
    let g = mk({ cfg: { TOWERS_FIRE: true } }); const al = g._.place('w', ALF, 5, 12); noWait(g); const b6 = g.st.towers.find(x => x.side === 'b' && x.kind === 'bastion'); b6.ready = 0; al.ready = 10 ** 6;
    let evs = []; for (let i = 0; i < 2; i++) evs = evs.concat(g.step());
    t.ok(evs.some(e => e.e === 'dodge') && get(g, al.id).hp === 2, 'the Alfil dodges the first tower shot (no damage)');
    t.ok(pos(g, al.id) && (pos(g, al.id)[0] !== 5 || pos(g, al.id)[1] !== 12), 'and leaps away for free');
    g.st.towers.forEach(x => { x.ready = 0; }); g.st.units.forEach(u => { u.ready = 10 ** 6; }); const evs2 = g.step();
    t.ok(!evs2.some(e => e.e === 'dodge'), 'a second shot right after is not dodged (5 s recharge)');
    // ---- Cannon: a stationary ranged piece-killer
    g = mk(); const cn = g._.place('w', CANNON, 5, 6), cv = g._.place('b', 'q', 7, 9 + 0, I), far = g._.place('b', 'p', 5, 12, I); noWait(g); g.step();
    t.ok(get(g, cv.id).hp === 3 && !!get(g, far.id) && get(g, far.id).hp === 1, 'a Cannon hits the nearest piece within its range (Chebyshev) and not one farther');
    t.eq(pos(g, cn.id), [5, 6], 'and never moves'); t.eq(get(g, cn.id).ready - g.st.tick + 1, Royale.DEFS[CANNON].cd, 'at its own interval (' + Royale.DEFS[CANNON].cd / 4 + ' s)');
    g = mk(); const cn2 = g._.place('w', CANNON, 5, 6), tw = g.st.towers.find(x => x.side === 'b' && x.kind === 'bastion'); noWait(g); run(g, 8); t.eq(tw.hp, tw.maxhp, 'a Cannon never shoots towers');
    g = mk(); const cn3 = g._.place('w', CANNON, 5, 6); noWait(g); const lifeC = Royale.DEFS[CANNON].life + Royale.DEFS[CANNON].delay; run(g, lifeC - 2); t.ok(!!get(g, cn3.id), 'it is still there just before its lifetime ends'); run(g, 4); t.ok(!get(g, cn3.id), 'and gone after about ' + Royale.DEFS[CANNON].life / 4 + ' s (it expires)');
    g = mk(); const cn4 = g._.place('w', CANNON, 5, 6), ally = g._.place('w', 'q', 6, 8, I); const e4 = g._.place('b', 'q', 7, 7, I); noWait(g); g.step(); t.ok(get(g, ally.id).hp === 5, 'it never shoots its own pieces');
    // ---- Mortar: shells towers 2 to 6 squares away, not adjacent
    g = mk(); const mo = g._.place('w', MORTAR, 8, 8); noWait(g); const T6 = g.st.towers.find(x => x.side === 'b' && x.id === 'T6'), h0 = T6.hp; g.step();
    t.eq(T6.hp, h0 - Royale.DEFS[MORTAR].dmg, 'a Mortar shells a tower from across the river');
    t.eq(get(g, mo.id).ready - g.st.tick + 1, Royale.DEFS[MORTAR].cd, 'at its own (slow) interval');
    g = mk(); const mo2 = g._.place('w', MORTAR, 5, 8), near = g._.place('b', 'p', 5, 9 + 1, I), adj = g._.place('b', 'p', 6, 8, I); noWait(g); g.st.towers.forEach(x => { if (x.side === 'b') x.hp = 0; }); g.step();
    t.ok(get(g, adj.id).hp === 1 && !get(g, near.id), 'a Mortar cannot hit an adjacent piece (minimum range 2); it takes the one farther away');
    g = mk(); const mo3 = g._.place('w', MORTAR, 5, 3); noWait(g); const T5 = g.st.towers.find(x => x.id === 'T5'); g.step(); t.eq(T5.hp, T5.maxhp, 'a tower out of range 6 is not shelled');
    t.ok(!g.command('w', { type: 'order', ids: [mo3.id], order: 'hold' }).ok && !g.command('w', { type: 'move', ids: [mo3.id], x: 1, y: 9 }).ok, 'buildings take no orders');
    // deploy as a card
    g = mk(); g.st.mat.w = 99999; g.st.hands.w.hand[0] = CANNON; t.ok(g.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }).ok, 'a Cannon can be deployed from the hand'); g.step();
    t.ok(g.st.units.some(u => u.t === CANNON && u.side === 'w'), 'it appears on the board'); t.eq([Royale.CARDS[CANNON].cost, Royale.CARDS[MORTAR].cost], [4, 5], 'costs 4 and 5');
    // surge gives it a free shot
  }
  {
    // ---- Skewer: a 1x7 file strip, forward from the square, live for 1 s after a 0.5 s cast
    const cast = (g, card, x, y, side) => { g.st.mat[side || 'w'] = 99999; g.st.hands[side || 'w'].hand[0] = card; return g.command(side || 'w', { type: 'deploy', slot: 0, x, y }); };
    let g = mk(); const e1 = g._.place('b', 'q', 5, 6, I), e2 = g._.place('b', 'q', 5, 12, I), e3 = g._.place('b', 'p', 5, 13, I), side1 = g._.place('b', 'p', 6, 8, I), own = g._.place('w', 'q', 5, 9 + 0, I); noWait(g);
    t.ok(cast(g, 'skewer', 5, 6).ok, 'Skewer can be cast anywhere'); run(g, 2); t.eq(get(g, e1.id).hp, 5, 'nothing happens during the 0.5 s cast delay'); run(g, 1);
    t.eq([get(g, e1.id).hp, get(g, e2.id).hp], [3, 3], 'it hits every enemy piece on the file strip once (2 damage): the Queen at the start and the Queen 6 squares ahead');
    t.ok(!!get(g, e3.id) && get(g, e3.id).hp === 1, 'a piece beyond the 7 squares is safe'); t.ok(get(g, side1.id).hp === 1, 'a piece on the next file is safe'); t.ok(get(g, own.id).hp === 5, 'your own pieces are safe');
    run(g, 6); t.eq(get(g, e1.id).hp, 3, 'each piece is hit only once per cast');
    const T = g.st.towers.find(x => x.side === 'b' && x.id === 'T6'); g = mk(); cast(g, 'skewer', 8, 8); run(g, 6); t.eq(g.st.towers.find(x => x.id === 'T6').hp, g.st.towers.find(x => x.id === 'T6').maxhp, 'towers on the strip are not hit');
    g = mk(); const late = g._.place('b', 'q', 6, 8, I); noWait(g); cast(g, 'skewer', 5, 6); run(g, 3); get(g, late.id).x = 5; run(g, 1); t.eq(get(g, late.id).hp, 3, 'a piece that steps onto the live strip within 1 s is hit');
    g = mk(); const late2 = g._.place('b', 'q', 6, 8, I); cast(g, 'skewer', 5, 6); run(g, 8); get(g, late2.id).x = 5; run(g, 1); t.eq(get(g, late2.id).hp, 5, 'but not after the strip has gone');
    g = mk(); const bq = g._.place('w', 'q', 5, 12, I), bp = g._.place('w', 'p', 5, 7, I); cast(g, 'skewer', 5, 14, 'b'); run(g, 3); t.eq([get(g, bq.id).hp, get(g, bp.id).hp], [3, 1], 'Black\u2019s Skewer runs toward White (downward)');
    g = mk(); const kill1 = g._.place('b', 'p', 5, 7, I); cast(g, 'skewer', 5, 6); run(g, 3); t.ok(!get(g, kill1.id), 'it can kill (a pawn dies)'); t.eq(g.snapshot().zones.length, 1, 'the snapshot shows the live strip');
    // ---- Sanctuary: heal 2 in a 3x3
    g = mk(); const h1 = g._.place('w', 'q', 5, 5, I), h2 = g._.place('w', 'r', 6, 6, I), h3 = g._.place('w', 'q', 8, 5, I), hf = g._.place('b', 'q', 4, 4, I);
    get(g, h1.id).hp = 1; get(g, h2.id).hp = 3; get(g, h3.id).hp = 1; get(g, hf.id).hp = 1; cast(g, 'sanct', 5, 5); run(g, 3);
    t.eq([get(g, h1.id).hp, get(g, h2.id).hp, get(g, h3.id).hp, get(g, hf.id).hp], [3, 4, 1, 1], 'Sanctuary heals friendly pieces in the 3x3 by 2 (never above maximum); outside it and enemies are untouched');
    g = mk(); const hk = g._.place('w', 'q', 5, 5, I); get(g, hk.id).hp = 5; const ev3 = []; cast(g, 'sanct', 5, 5); for (let i = 0; i < 3; i++) ev3.push(...g.step()); t.ok(!ev3.some(e => e.e === 'heal'), 'a full-health piece is not healed (no event)');
  }
};
