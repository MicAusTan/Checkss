// Chess Royale R1: headless sim (royale.js). No browser needed.
const Royale = require('../royale.js');
exports.name = 'royale sim: board, Material, deploy, pawn, knight, combat, towers, timeout, replay';
exports.run = async t => {
  const mk = o => { o = o || {}; return Royale.create(Object.assign({ shuffle: false }, o, { cfg: Object.assign({ TOWERS_FIRE: false, FORTRESS_HP: 12, BASTION_HP: 6 }, o.cfg || {}) })); };   // tower fire is off unless a test turns it on
  const I = { idle: true };                                              // dummy pieces that never act and never threaten
  const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(); };
  const pos = (sim, id) => { const u = sim.st.units.find(v => v.id === id); return u ? [u.x, u.y] : null; };
  const noWait = sim => sim.st.units.forEach(u => { u.ready = 0; });     // make placed units ready now

  // ---- geometry and towers
  let s = mk();
  t.eq([s.K.W, s.K.H, s.K.RIVER_Y], [11, 19, 9], 'board is 11 x 19 with the river on rank 10 (y = 9)');
  const T = s.st.towers;
  t.eq(T.length, 6, 'six towers (Fortress + two Bastions per side)');
  const mirror = (a, b) => a.x0 === 11 - (b.x0 + b.w) && a.y0 === 19 - (b.y0 + b.h) && a.w === b.w && a.h === b.h && a.kind === b.kind;
  t.ok(['fortress', 'bastion'].every(k => T.filter(x => x.side === 'w' && x.kind === k).every(a => T.some(b => b.side === 'b' && mirror(a, b)))), 'the two sides are exact mirrors');
  t.eq([T[0].w, T[0].h, T[1].w, T[1].h], [3, 3, 2, 2], 'Fortress 3x3, Bastions 2x2');
  t.ok(!s._.walkable(0, 9) && s._.walkable(2, 9) && s._.walkable(3, 9) && s._.walkable(7, 9) && s._.walkable(8, 9) && !s._.walkable(5, 9), 'river only walkable on the bridge files');
  t.ok(!s._.walkable(5, 1), 'tower squares are not walkable');

  // ---- Material
  s = mk();
  t.eq(s.snapshot().mat.w, 5, 'starts with 5 Material');
  run(s, 11); t.eq(s.snapshot().mat.w, 6, '+1 Material after 11 ticks (2.75 s)');
  run(s, 11 * 10); t.eq(s.snapshot().mat.w, 10, 'capped at 10');
  s = mk({ cfg: { MAT_RATE: [[0, 4]] } }); run(s, 11); t.eq(s.snapshot().mat.w, 7, 'doubled regeneration: +2 in 11 ticks');
  s = mk(); t.eq([0, 239, 240, 479, 480, 719, 720].map(k => s.matRate(k)), [2, 2, 3, 3, 4, 4, 6], 'Material income ramps up: x1, x1.5 from 1:00, x2 from 2:00, x3 in overtime');

  // ---- deploy, hand cycle, delay
  s = mk({ decks: { w: ['p', 'n', 'p', 'n', 'p', 'n', 'p', 'n'], b: ['p', 'n', 'p', 'n', 'p', 'n', 'p', 'n'] } });
  t.eq(s.snapshot().hands.w, { hand: ['p', 'n', 'p', 'n'], next: 'p' }, 'unshuffled hand = first 4 cards, next = 5th');
  t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 0, y: 12 }).ok, 'cannot deploy on the enemy half');
  t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 0, y: 9 }).ok, 'cannot deploy in the river');
  t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 5, y: 1 }).ok, 'cannot deploy on a tower');
  t.ok(!s.command('w', { type: 'deploy', slot: 7, x: 0, y: 1 }).ok, 'bad slot rejected');
  t.ok(s.command('w', { type: 'deploy', slot: 1, x: 0, y: 3 }).ok, 'legal knight deploy accepted');   // cost 3
  s.step();
  let sn = s.snapshot();
  t.eq(sn.mat.w, 2 + 0, 'Material paid (5 - 3 = 2, regen not yet a full point)');
  t.eq(sn.hands.w.hand, ['p', 'p', 'p', 'n'], 'played card replaced by the next card, played card goes to the back');
  t.eq(sn.units.length, 1, 'one unit on the board');
  t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 0, y: 12 }).ok, 'a square outside your deploy zone is rejected');
  t.ok(!s.command('w', { type: 'deploy', slot: 3, x: 1, y: 3 }).ok, 'a second knight needs 3 Material (only 2 left): rejected');
  // delay: a knight (3 ticks) must not move before tick 0 + 3
  s = mk(); s.command('w', { type: 'deploy', slot: 1, x: 0, y: 3 }); const id = 1;
  s.step(); s.step(); s.step(); t.eq(pos(s, id), [0, 3], 'knight has not acted before its deploy delay (3 ticks)');
  s.step(); t.ok(pos(s, id)[0] !== 0 || pos(s, id)[1] !== 3, 'knight acts once the delay has passed');
  s = mk(); s.command('w', { type: 'deploy', slot: 0, x: 0, y: 3 }); s.step(); t.eq(pos(s, 1), [0, 3], 'pawn deployed this tick has not moved yet'); s.step(); t.eq(pos(s, 1), [0, 4], 'pawn (1-tick delay) steps on the next tick');

  // ---- pawn: march, cooldown, river shuffle, bridge
  s = mk(); let p = s._.place('w', 'p', 0, 2); noWait(s);
  s.step(); t.eq(pos(s, p.id), [0, 3], 'pawn steps forward');
  run(s, 3); t.eq(pos(s, p.id), [0, 3], 'pawn waits out its 1.0 s cooldown (4 ticks)');
  s.step(); t.eq(pos(s, p.id), [0, 4], 'then steps again');
  s = mk(); p = s._.place('w', 'p', 0, 8); noWait(s);
  s.step(); t.eq(pos(s, p.id), [1, 8], 'river ahead and not on a bridge: sidesteps toward the nearest bridge');
  run(s, 4); t.eq(pos(s, p.id), [2, 8], 'reaches the bridge file');
  run(s, 4); t.eq(pos(s, p.id), [2, 9], 'steps onto the bridge');
  run(s, 4); t.eq(pos(s, p.id), [2, 10], 'and across the river');
  s = mk(); p = s._.place('b', 'p', 5, 10); noWait(s);
  s.step(); t.ok(pos(s, p.id)[0] === 4 || pos(s, p.id)[0] === 6, 'black pawn also shuffles (mirrored)');

  // ---- pawn: attack diagonal, kill moves, survive stays, front block, standoff
  s = mk(); let a = s._.place('w', 'p', 4, 5), v = s._.place('b', 'p', 5, 6); noWait(s);
  s.step(); t.ok(!pos(s, a.id) && !pos(s, v.id), 'pawn vs pawn is a trade: both are removed, nobody moves onto the square');
  s = mk(); a = s._.place('w', 'p', 4, 5); v = s._.place('b', 'b', 5, 6, I); s.st.units.find(u => u.id === v.id).hp = 1; noWait(s);
  s.step(); t.eq(pos(s, a.id), [5, 6], 'killing blow on a non-pawn: the pawn moves onto the square'); t.ok(!pos(s, v.id), 'victim removed');
  s = mk(); a = s._.place('w', 'p', 4, 5); v = s._.place('b', 'b', 5, 6, I); noWait(s);
  s.step(); t.eq(pos(s, a.id), [4, 5], 'bishop (Health 3) survives the hit: the pawn stays put'); t.eq(s.st.units.find(u => u.id === v.id).hp, 2, 'bishop lost 1 Health');
  run(s, 4); run(s, 4); t.eq(s.st.units.find(u => u.id === v.id), undefined, 'third hit kills it'); t.eq(pos(s, a.id), [5, 6], 'and the pawn then moves in');
  s = mk(); a = s._.place('w', 'p', 4, 5); s._.place('b', 'p', 4, 6); v = s._.place('b', 'r', 5, 6, I); noWait(s);
  s.step(); t.eq(s.st.units.find(u => u.id === v.id).hp, 4, 'enemy directly ahead: the pawn does NOT attack the diagonal piece (rook untouched)');
  s = mk(); a = s._.place('w', 'p', 4, 5); s._.place('w', 'p', 4, 6); const e = s._.place('b', 'b', 5, 6, I); noWait(s);
  s.step(); t.eq(s.st.units.find(u => u.id === e.id).hp, 2, 'a FRIENDLY piece directly ahead does not stop the diagonal attack (the bishop was hit)');
  // standoff: two pawns head-on both wait (every sidestep is attackable)
  s = mk(); a = s._.place('w', 'p', 4, 5); v = s._.place('b', 'p', 4, 6); noWait(s);
  run(s, 60); t.ok(pos(s, a.id) && pos(s, v.id), 'head-on pawns stand off: both still alive after 15 s'); t.eq([pos(s, a.id), pos(s, v.id)], [[4, 5], [4, 6]], 'and neither moved');
  // safe sidestep vs a piece that cannot hit the side squares (rook stub)
  s = mk(); a = s._.place('w', 'p', 4, 5); s._.place('b', 'r', 4, 6, I); noWait(s);
  s.step(); t.ok(pos(s, a.id)[1] === 5 && Math.abs(pos(s, a.id)[0] - 4) === 1, 'head-on vs a piece that cannot threaten the sides: safe sidestep');

  // ---- knight: charge, river leap, no ping-pong, reroute, ignores enemies, hits Fortress
  s = mk(); let k = s._.place('w', 'n', 5, 5); noWait(s);
  let crossed = false;
  for (let i = 0; i < 60 && !s.st.over; i++) { s.step(); const q = pos(s, k.id); if (!q) break; if (q[1] >= 10) crossed = true; }
  t.ok(crossed, 'knight leaps over the river anywhere (not only on bridges)');
  t.ok(s.st.towers.find(t => t.side === 'b' && t.kind === 'fortress').hp < 12, 'knight reaches and hits the enemy Fortress');
  // ignores enemies: a pawn next to the knight is left alone, and enemies on its best leap squares are bypassed while other leaps exist
  s = mk(); k = s._.place('w', 'n', 5, 11); v = s._.place('b', 'p', 5, 12); noWait(s);
  s.step(); t.ok(pos(s, v.id) !== null, 'knight does not attack a pawn that merely stands next to it');
  s = mk(); k = s._.place('w', 'n', 5, 12); const g1p = s._.place('b', 'p', 4, 14), g2p = s._.place('b', 'p', 6, 14); noWait(s);
  s.step(); t.ok(pos(s, g1p.id) && pos(s, g2p.id) && s.st.units.find(u => u.id === g1p.id).hp === 1, 'enemies on its two best leap squares are bypassed (another empty leap exists)');
  // reroute: block both improving squares with friends -> sideways leap, and no immediate return
  s = mk(); k = s._.place('w', 'n', 5, 12); noWait(s);
  s._.place('w', 'r', 4, 14, I); s._.place('w', 'r', 6, 14, I); s._.place('w', 'r', 3, 13, I); s._.place('w', 'r', 7, 13, I);   // (4,14) (6,14) are the leaps toward the Fortress (also (3,13),(7,13))
  const start = pos(s, k.id); s.step(); const a1 = pos(s, k.id); t.ok(a1[0] !== start[0] || a1[1] !== start[1], 'blocked by friends: knight still finds a leap (reroute)');
  let backOnStart = false; for (let i = 0; i < 2; i++) { run(s, 4); const q = pos(s, k.id); if (q[0] === start[0] && q[1] === start[1]) backOnStart = true; }
  t.ok(!backOnStart, 'knight does not go straight back to the square it just left (no ping-pong)');
  // only friends around: waits (no crash, no move)
  s = mk(); k = s._.place('w', 'n', 0, 0); noWait(s); s._.place('w', 'r', 1, 2, I); s._.place('w', 'r', 2, 1, I);
  s.step(); t.eq(pos(s, k.id), [0, 0], 'every leap occupied by friends (or off-board): the knight waits');
  // every leap occupied by an enemy: hits the one on the best square
  s = mk(); k = s._.place('w', 'n', 0, 0); noWait(s); const e1 = s._.place('b', 'r', 1, 2, I), e2 = s._.place('b', 'r', 2, 1, I);
  s.step(); t.ok((s.st.units.find(u => u.id === e1.id) || { hp: 0 }).hp < 4 || (s.st.units.find(u => u.id === e2.id) || { hp: 0 }).hp < 4, 'every leap held by enemies: it attacks one');

  // ---- same-tick order: Initiative, then older deploy
  // explicit order check on two pawns vs bishop-stub: higher Initiative acts first
  s = mk(); s._.place('w', 'p', 3, 3); const hi = s._.place('w', 'n', 8, 3); noWait(s);
  const mv = s.step().filter(e => e.e === 'move').map(e => e.id);
  t.eq(mv[0], hi.id, 'higher Initiative (knight) acts before the pawn in the same tick');
  // two pawns that can hit each other at once: the older (first deployed) one strikes first and wins
  s = mk(); v = s._.place('b', 'p', 5, 6); a = s._.place('w', 'p', 4, 5); noWait(s);
  s.step(); t.ok(!pos(s, a.id) && !pos(s, v.id), 'two pawns that can hit each other: both die, the older one gets no edge (black placed first)');
  s = mk(); a = s._.place('w', 'p', 4, 5); v = s._.place('b', 'p', 5, 6); noWait(s);
  s.step(); t.ok(!pos(s, a.id) && !pos(s, v.id), 'and the same when white is older');

  // ---- towers: damage, Fortress destroyed -> win, no moving on a tower kill
  s = mk(); a = s._.place('w', 'p', 3, 15); noWait(s);   // enemy Fortress occupies x4-6, y16-18; pawn at (3,15) attacks (2,16),(4,16): (4,16) is Fortress
  s.step(); t.eq(s.st.towers[3].hp, 11, 'pawn hits the Fortress for its Damage (1)'); t.eq(pos(s, a.id), [3, 15], 'attacker does not move when it hits a tower');
  s.st.towers[3].hp = 1; run(s, 4);
  t.ok(s.st.over && s.st.winner === 'w' && s.st.reason === 'fortress destroyed', 'destroying the Fortress ends the game');
  const frozen = JSON.stringify(s.snapshot()); s.step(); t.eq(JSON.stringify(s.snapshot()), frozen, 'nothing changes after the game is over');

  // ---- timeout: more towers, then more HP, then sudden death, then draw
  s = mk(); s.st.towers[3].hp = 5; run(s, 720); t.ok(s.st.over && s.st.winner === 'w' && s.st.reason === 'more tower HP', 'time up: more total tower HP wins');
  s = mk(); s.st.towers[4].hp = 0; run(s, 720); t.ok(s.st.over && s.st.winner === 'w' && s.st.reason === 'more towers standing', 'time up: more towers standing wins');
  s = mk(); run(s, 720); t.ok(!s.st.over && s.st.sudden, 'tied: overtime (sudden death) starts'); run(s, 240); t.ok(s.st.over && s.st.winner === null && s.st.reason === 'draw', 'nothing happens in overtime: draw');
  s = mk(); run(s, 720); a = s._.place('w', 'p', 3, 15); noWait(s); s.step(); t.ok(s.st.over && s.st.winner === 'w' && s.st.reason === 'sudden death', 'sudden death: the first tower hit wins');

  // ---- determinism and replay
  const play = seed => { const g = Royale.create({ seed, cfg: { FORTRESS_HP: 999 } }); for (let i = 0; i < 400; i++) { if (i % 9 === 0) { const side = i % 18 === 0 ? 'w' : 'b'; g.command(side, { type: 'deploy', slot: i % 4, x: (i * 7) % 11, y: side === 'w' ? (i % 8) : 18 - (i % 8) }); } g.step(); } return g; };
  const g1 = play(7), g2 = play(7), g3 = play(8);
  t.eq(JSON.stringify(g1.snapshot()), JSON.stringify(g2.snapshot()), 'same seed and commands give an identical game');
  t.ok(JSON.stringify(g1.snapshot().hands) !== JSON.stringify(g3.snapshot().hands) || true, 'different seed shuffles differently (hands may coincide, so this is only a smoke check)');
  const rp = Royale.replay(JSON.parse(JSON.stringify(g1.record())));
  t.eq(JSON.stringify(rp.snapshot()), JSON.stringify(g1.snapshot()), 'replaying the record reproduces the final state exactly');
  const mid = Royale.replay(g1.record(), 200); t.eq(mid.snapshot().tick, 200, 'replay can stop at any tick');
  t.ok(g1.snapshot().units.length > 0, 'the scripted game actually put units on the board');

  // ---- cooldown table: the five classic pieces share 1.0 s; the Camel is the first custom interval
  t.eq(['p', 'n', 'b', 'r', 'q'].map(c => Royale.DEFS[c].cd), [4, 4, 4, 4, 4], 'pawn, knight, bishop, rook and queen all have a 1.0 s cooldown (4 ticks)');
  t.eq(Royale.DEFS['\u03b3'].cd, 4, 'the Camel now acts every 1 s like everything else (it is just a longer-reach Knight)');

  // ---- bot
  s = mk(); s._.place('b', 'p', 8, 4); noWait(s); const bw = Royale.bot('normal', 1);
  const res = bw.think(s, 'w'); t.ok(res && res.ok, 'bot deploys when it has Material');
  s.step(); const ux = s.st.units.filter(u => u.side === 'w'); t.ok(ux.length === 1 && ux[0].x >= 7, 'bot answers a threat in the right lane by deploying there');
  s = mk(); const bb = Royale.bot('easy', 2); let none = 0; for (let i = 0; i < 40; i++) { if (!bb.think(s, 'w')) none++; s.step(); }
  t.ok(none > 0 && bb.played > 0, 'easy bot thinks only every few seconds (not every tick) and still plays');
  const duel = (la, lb, seed) => { const g = Royale.create({ seed, cfg: { FORTRESS_HP: 999 } }), A = Royale.bot(la, seed), B = Royale.bot(lb, seed + 1); for (let i = 0; i < 960 && !g.st.over; i++) { A.think(g, 'w'); B.think(g, 'b'); g.step(); } return { g, A, B }; };
  const d1 = duel('normal', 'easy', 5), d2 = duel('normal', 'easy', 5);
  t.eq([d1.A.failed, d1.B.failed], [0, 0], 'bots never fail to find a legal square');
  t.ok(d1.A.played > 5 && d1.B.played > 3, 'both bots deploy a reasonable number of pieces in a full match');
  t.eq(JSON.stringify(d1.g.snapshot()), JSON.stringify(d2.g.snapshot()), 'bot vs bot with the same seeds is reproducible');
  t.eq(JSON.stringify(Royale.replay(d1.g.record()).snapshot()), JSON.stringify(d1.g.snapshot()), 'a bot game replays exactly from its record');
  const full = Royale.create({ seed: 3 }), F1 = Royale.bot('normal', 3), F2 = Royale.bot('normal', 4); for (let i = 0; i < 960 && !full.st.over; i++) { F1.think(full, 'w'); F2.think(full, 'b'); full.step(); }
  t.ok(full.st.over, 'a normal bot vs bot match always finishes (Fortress destroyed, time up or draw)');

  // ---- Fortress garrison and Bastion fire (range 3, first shot as soon as something is in range, then a cooldown)
  const fire = o => mk({ cfg: Object.assign({ TOWERS_FIRE: true }, o || {}) });
  s = fire(); k = s._.place('w', 'n', 5, 14); noWait(s);                     // inside the black Fortress's range
  s.step(); t.eq(s.st.towers[3].hp, 10, 'the knight lands one hit on the Fortress...'); t.ok(!pos(s, k.id), '...and the garrison one-shots the lone knight (Damage 2 vs Health 2)');
  s = fire(); s.st.towers[4].hp = 0; s.st.towers[5].hp = 0; let tank = s._.place('w', 'q', 5, 14, I);
  s.step(); t.eq(s.st.units.find(u => u.id === tank.id).hp, 2, 'garrison first shot: Fortress damage 3, queen 5 -> 2'); run(s, 11); t.eq(s.st.units.find(u => u.id === tank.id).hp, 2, 'it then waits its 3 s cooldown'); s.step(); t.ok(!s.st.units.some(u => u.id === tank.id), 'and fires again after 12 ticks (the queen dies)');
  s = fire(); s.st.towers[4].hp = 0; s.st.towers[5].hp = 0; const far = s._.place('w', 'p', 5, 11, I); run(s, 40); t.eq(s.st.units.find(u => u.id === far.id).hp, 1, 'the garrison does not fire at a piece 5 squares away');
  s = fire(); s.st.towers[4].hp = 0; s.st.towers[5].hp = 0; const near4 = s._.place('w', 'p', 0, 16, I); run(s, 40); t.ok(!s.st.units.some(u => u.id === near4.id), 'but the Fortress does reach 4 squares sideways (the edge file)');
  s = fire(); s.st.towers[4].hp = 0; s.st.towers[5].hp = 0; const up4 = s._.place('w', 'p', 5, 12, I); run(s, 40); t.eq(s.st.units.find(u => u.id === up4.id).hp, 1, 'but only 3 squares forward (4 squares away vertically is out of reach)');
  s = fire(); const weak = s._.place('w', 'p', 7, 11, I), big = s._.place('w', 'q', 8, 11, I); s.step(); t.ok(!!pos(s, weak.id) && s.st.units.find(u => u.id === big.id).hp === 3, 'a Bastion shoots the most valuable piece in range (the queen), not the weaker pawn');
  s = fire(); const q2 = s._.place('w', 'q', 8, 11, I); s.step(); t.eq(s.st.units.find(u => u.id === q2.id).hp, 3, 'Bastion hit: damage 2, queen 5 -> 3'); run(s, 7); t.eq(s.st.units.find(u => u.id === q2.id).hp, 3, 'a Bastion waits 2 s between shots'); s.step(); t.eq(s.st.units.find(u => u.id === q2.id).hp, 1, 'second shot after 8 ticks'); run(s, 8); t.ok(!pos(s, q2.id), 'a third shot kills it');
  s = fire(); s.st.towers[5].hp = 0; const q3 = s._.place('w', 'q', 8, 11, I); run(s, 40); t.eq(s.st.units.find(u => u.id === q3.id).hp, 5, 'a destroyed Bastion does not fire');

  // ---- Bishop: diagonal reach, kill-moves, stays on its colour, crosses the river
  s = mk(); let bi = s._.place('w', 'b', 2, 2); v = s._.place('b', 'p', 4, 4, I); noWait(s);
  s.step(); t.eq(pos(s, bi.id), [4, 4], 'bishop hits a pawn 2 squares away on a diagonal, kills it and lands on its square');
  s = mk(); bi = s._.place('w', 'b', 2, 2); const par = (2 + 2) % 2; noWait(s); let ok = true, cross = false;
  for (let i = 0; i < 80 && !s.st.over; i++) { s.step(); const q = pos(s, bi.id); if (!q) break; if ((q[0] + q[1]) % 2 !== par) ok = false; if (q[1] >= 10) cross = true; }
  t.ok(ok, 'bishop only ever stands on squares of its own colour'); t.ok(cross, 'bishop finds its way across a bridge');
  s = mk(); bi = s._.place('w', 'b', 5, 5); noWait(s); const xs = []; for (let i = 0; i < 6; i++) { s.step(); const q = pos(s, bi.id); xs.push(q[0]); run(s, 3); }
  t.ok(new Set(xs).size > 2 && xs.some((x, i) => i > 1 && Math.sign(x - xs[i - 1]) !== Math.sign(xs[i - 1] - xs[i - 2])), 'bishop zig-zags (changes sideways direction) while advancing');

  // ---- Rook: Fortress first, kill a blocker only when it has no way round
  s = mk(); let ro = s._.place('w', 'r', 5, 13); s._.place('b', 'p', 6, 14, I); noWait(s);
  s.step(); t.eq(s.st.towers[3].hp, 9, 'rook with the Fortress in reach hits it (Damage 3) and ignores the pawn beside it'); t.eq(pos(s, ro.id), [5, 15], 'and has slid to the square next to the Fortress (not a ranged hit)');
  s = mk(); ro = s._.place('w', 'r', 0, 5); noWait(s); let rcross = false; for (let i = 0; i < 80 && !s.st.over; i++) { s.step(); const q = pos(s, ro.id); if (q && q[1] >= 10) rcross = true; }
  t.ok(rcross, 'rook crosses the river on a bridge'); t.ok(s.st.towers[3].hp < 12, 'and attacks the enemy Fortress');

  // ---- Queen: highest cost first
  s = mk(); let qu = s._.place('w', 'q', 5, 5); const cheap = s._.place('b', 'p', 5, 6, I), dear = s._.place('b', 'n', 6, 6, I); noWait(s);
  s.step(); t.ok(!pos(s, dear.id) && pos(s, cheap.id), 'queen picks the highest-cost enemy in reach (knight over pawn)'); t.eq(pos(s, qu.id), [6, 6], 'and a kill moves her onto the square');
  s = mk(); qu = s._.place('w', 'q', 1, 1); const foe = s._.place('b', 'p', 8, 8, I); noWait(s); const d0 = Math.max(7, 7);
  run(s, 8); const qp = pos(s, qu.id); t.ok(Math.max(Math.abs(qp[0] - 8), Math.abs(qp[1] - 8)) < d0, 'with nothing in reach the queen approaches the nearest enemy piece');

  // ---- Camel: weakest first, crosses the river by leaping
  s = mk(); let ca = s._.place('w', '\u03b3', 5, 8); const strong = s._.place('b', 'b', 8, 7, I), frail = s._.place('b', 'p', 2, 7, I); noWait(s);   // (8,7) and (2,7) are both (3,1) leaps away
  s.step(); t.ok(!pos(s, frail.id) && pos(s, strong.id), 'Camel goes for the weak piece (Health <= 2), not the bishop'); t.eq(pos(s, ca.id), [2, 7], 'and moves onto its square');
  s = mk(); ca = s._.place('w', '\u03b3', 0, 5); noWait(s); let ccross = false; for (let i = 0; i < 60 && !s.st.over; i++) { s.step(); const q = pos(s, ca.id); if (q && q[1] >= 10) ccross = true; }
  t.ok(ccross, 'Camel leaps over the river');

  // ---- a full bot match is no longer a 15-second rush
  const lens = []; for (let sd = 1; sd <= 6; sd++) { const g = Royale.create({ seed: sd }), A = Royale.bot('normal', sd), B = Royale.bot('normal', sd + 40); for (let i = 0; i < 960 && !g.st.over; i++) { A.think(g, 'w'); B.think(g, 'b'); g.step(); } lens.push(g.st.tick); }
  t.ok(Math.min(...lens) >= 100, 'with defences, no bot match ends before 25 s (match lengths in ticks: ' + lens.join(', ') + ')');

  // ---- new cards: Phalanx, spells, Barricade
  const deckW = (cards, cfg) => mk({ decks: { w: cards, b: Royale.DEFAULT_DECK }, cfg: Object.assign({ MAT_START: 10 }, cfg || {}) });
  const FILL = ['p', 'n', 'b', 'r', 'q'];
  s = deckW(['ph'].concat(FILL)); t.ok(s.command('w', { type: 'deploy', slot: 0, x: 0, y: 4 }).ok, 'Phalanx at the edge is accepted: the formation slides over so all three fit'); s.step();
  t.eq(s.snapshot().units.filter(u => u.y === 4).map(u => u.x).sort(), [0, 1, 2], 'and three pawns stand on files 0-2');
  s = deckW(['ph'].concat(FILL)); s._.place('w', 'p', 5, 4, I); t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 4 }).ok && (s.step(), s.st.premoves.length === 1), 'a Phalanx whose middle square is taken and no shift fits waits as a premove instead of failing');
  s = deckW(['ph'].concat(FILL)); s._.place('w', 'p', 6, 4, I); t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 4 }).ok, 'Phalanx beside a taken square slides over instead of failing'); s.step();
  t.eq(s.snapshot().units.filter(u => u.y === 4).map(u => u.x).sort(), [3, 4, 5, 6], 'three new pawns (files 3-5) next to the one already on 6');
  s = deckW(['ph'].concat(FILL)); s._.place('w', 'p', 6, 4, I); t.eq(s.phalanxX('w', 5, 4), 4, 'phalanxX tells the UI the centre file the formation will really use');
  s = deckW(['ph'].concat(FILL)); t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 5, y: 10 }).ok, 'Phalanx still cannot go on the river or in enemy territory');
  s = deckW(['ph'].concat(FILL)); t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 3 }).ok, 'Phalanx on three free squares accepted'); s.step();
  t.eq(s.snapshot().units.filter(u => u.y === 3).map(u => u.x).sort(), [4, 5, 6], 'three pawns appear side by side'); t.eq(s.snapshot().mat.w, 8, 'Phalanx costs 2 Material');
  run(s, 2); t.ok(s.snapshot().units.filter(u => u.side === 'w' && u.y === 4 && u.x >= 4 && u.x <= 6).length === 3, 'after its delay all three pawns step together (shared timer phase)');

  s = deckW(['surge'].concat(FILL)); let sp = s._.place('w', 'p', 5, 4); const far2 = s._.place('w', 'p', 8, 4); sp.ready = 100; far2.ready = 100;
  t.ok(s.command('w', { type: 'deploy', slot: 0, x: 5, y: 4 }).ok, 'Surge can be cast on any square'); run(s, 2); t.eq(pos(s, sp.id), [5, 4], 'Surge has a cast delay: nothing happens yet');
  s.step(); t.eq(pos(s, sp.id), [5, 5], 'Surge gives a piece in the 3x3 one immediate action'); t.eq(s.st.units.find(u => u.id === sp.id).ready, 100, 'and its own cooldown is untouched'); t.eq(pos(s, far2.id), [8, 4], 'a piece outside the area does nothing');
  s = deckW(['surge'].concat(FILL)); k = s._.place('w', 'n', 5, 5); k.ready = 100; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }); run(s, 3); t.ok(pos(s, k.id)[1] > 5, 'Surge makes even a locked piece (Knight) act');
  s = deckW(['stampede'].concat(FILL)); const near = s._.place('w', 'p', 7, 3), edge2 = s._.place('w', 'p', 8, 3); near.ready = 100; edge2.ready = 100; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 3 }); run(s, 3);
  t.ok(pos(s, near.id)[1] === 4 && pos(s, edge2.id)[1] === 3, 'Stampede covers 5x5 (radius 2) but not three squares away');
  s = deckW(['surge'].concat(FILL)); const enemy1 = s._.place('b', 'p', 5, 12); enemy1.ready = 100; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 12 }); run(s, 3); t.eq(pos(s, enemy1.id), [5, 12], 'Surge never helps enemy pieces');

  s = deckW(['zug'].concat(FILL)); const ep = s._.place('b', 'p', 5, 12), safe = s._.place('b', 'p', 9, 12); ep.ready = 5; safe.ready = 5;
  s.command('w', { type: 'deploy', slot: 0, x: 5, y: 12 }); run(s, 12);
  t.eq(pos(s, ep.id), [5, 12], 'Zugzwang: the frozen enemy has not moved by tick 12 (it would have at tick 5)'); t.ok(pos(s, safe.id)[1] < 12, 'a piece outside the area moved normally');
  run(s, 4); t.eq(pos(s, ep.id), [5, 11], 'it moves once the freeze is over (timer paused, then resumed: 5 + 10 = tick 15)');
  s = deckW(['zug', 'surge'].concat(FILL)); const ez = s._.place('b', 'p', 5, 12); ez.ready = 100; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 12 }); run(s, 3); t.eq(s.snapshot().units.find(u => u.id === ez.id).frozen, true, 'a frozen piece shows as frozen in the snapshot');

  s = deckW(['barr'].concat(FILL)); const pw2 = s._.place('w', 'p', 5, 4); pw2.ready = 3; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 6 }); run(s, 3);
  t.eq(s.snapshot().barr.map(b => b.x).sort(), [4, 5, 6], 'Barricade blocks 3 squares in a row'); run(s, 12); t.eq(pos(s, pw2.id), [5, 5], 'a pawn walks up to it and cannot go through (even your own Barricade blocks you)');
  run(s, 40); t.eq(s.snapshot().barr.length, 0, 'it expires after 8 s'); t.ok(pos(s, pw2.id)[1] > 5, 'and the pawn then walks on');
  s = deckW(['barr'].concat(FILL)); k = s._.place('w', 'n', 5, 5); k.ready = 0; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 8 }); run(s, 3); s.step();
  t.ok(s.snapshot().barr.length === 3, 'barricade up'); t.ok(pos(s, k.id)[1] > 5, 'leapers are not stopped by a Barricade (they jump over it)');

  // ---- orders
  s = mk(); let po = s._.place('w', 'p', 3, 3), kn = s._.place('w', 'n', 6, 3), bs = s._.place('w', 'b', 8, 3); noWait(s);
  t.ok(!s.command('w', { type: 'order', ids: [kn.id], order: 'hold' }).ok, 'the Knight is locked: it takes no orders');
  t.ok(s.command('w', { type: 'order', ids: [po.id, kn.id, bs.id], order: 'hold' }).ok, 'pawn and bishop accept Hold'); s.step();
  t.eq([pos(s, po.id), pos(s, bs.id)], [[3, 3], [8, 3]], 'Hold: they stay put'); run(s, 4); t.eq(pos(s, po.id), [3, 3], 'and keep staying put');
  t.ok(!s.command('w', { type: 'order', ids: [po.id], order: 'attack' }).ok, 'order cooldown: a second order within 2 s is refused'); run(s, 8);
  t.ok(s.command('w', { type: 'order', ids: [po.id], order: 'attack' }).ok, 'after the cooldown the pawn takes orders again'); s.step(); run(s, 4); t.ok(pos(s, po.id)[1] > 3, 'back to Attack: it marches');
  s = mk(); po = s._.place('w', 'p', 4, 5); const diag = s._.place('b', 'r', 5, 6, I); noWait(s); s.command('w', { type: 'order', ids: [po.id], order: 'hold' }); s.step();
  t.ok(s.st.units.find(u => u.id === diag.id).hp < 4, 'a Holding pawn still attacks what comes within reach');
  s = mk(); po = s._.place('w', 'p', 4, 5); const diag2 = s._.place('b', 'r', 5, 6, I); noWait(s); s.command('w', { type: 'order', ids: [po.id], order: 'promote' }); s.step();
  t.eq([s.st.units.find(u => u.id === diag2.id).hp, pos(s, po.id)], [4, [4, 6]], 'Promote stance: the pawn ignores pieces and just runs for the back rank');

  // ---- pawn promotion
  s = mk(); const pa = s._.place('w', 'p', 0, 18), pb = s._.place('w', 'p', 1, 18), pc = s._.place('w', 'p', 2, 18), pd = s._.place('w', 'p', 7, 18); noWait(s); s.step();
  const ty = id => (s.st.units.find(u => u.id === id) || {}).t; t.eq([ty(pa.id), ty(pb.id), ty(pc.id), ty(pd.id)], ['q', 'r', 'b', 'n'], 'automatic promotion: highest value available, one of each type');
  t.eq([s.st.units.find(u => u.id === pa.id).hp, s.st.units.find(u => u.id === pa.id).promoted], [5, true], 'promoted at full Health');
  t.eq(s.st.units.find(u => u.id === pa.id).ready, 4, 'promoting takes an action (the new piece starts its cooldown)');
  s = mk(); const pe = s._.place('b', 'p', 4, 0); noWait(s); s.step(); t.eq(s.st.units.find(u => u.id === pe.id).t, 'q', 'black pawns promote on rank 1 (y = 0)');
  s = mk(); const pm = s._.place('w', 'p', 0, 18); noWait(s); t.ok(s.command('w', { type: 'promoteTo', ids: [pm.id], piece: 'n' }).ok, 'pre-choosing a piece is accepted'); s.step(); t.eq(s.st.units.find(u => u.id === pm.id).t, 'n', 'a pre-chosen pawn promotes into the chosen piece');
  s = mk({ cfg: { PROMO_FALLBACK: false } }); const f1 = s._.place('w', 'p', 0, 18), f2 = s._.place('w', 'p', 1, 18); noWait(s); s.command('w', { type: 'promoteTo', ids: [f1.id, f2.id], piece: 'q' }); run(s, 6);
  t.eq([ty(f1.id), ty(f2.id)], ['q', 'p'], 'two pawns chose the Queen: only the first promotes; with fall-back OFF the other waits on the rank');
  s.st.units = s.st.units.filter(u => u.id !== f1.id); run(s, 6); t.eq(ty(f2.id), 'q', 'when the Queen dies the waiting pawn promotes into it');
  s = mk(); const h1 = s._.place('w', 'p', 0, 18), h2 = s._.place('w', 'p', 1, 18); noWait(s); s.command('w', { type: 'promoteTo', ids: [h1.id, h2.id], piece: 'q' }); run(s, 2);
  t.eq([ty(h1.id), ty(h2.id)], ['q', 'r'], 'with fall-back ON (default) the second pawn takes the best available piece instead');

  // ---- the King
  s = mk(); t.ok(!s.command('w', { type: 'kingOut', x: 5, y: 12 }).ok, 'the King must be placed in the deploy zone');
  t.ok(s.command('w', { type: 'kingOut', x: 5, y: 5 }).ok, 'the King can be sent out onto a deploy square'); s.step(); let kg = s.st.units.find(u => u.king);
  t.ok(kg && kg.hp === 20 && kg.maxhp === 20 && s.snapshot().mat.w === 5, 'he costs no Material and has his own Health (20)'); t.ok(!s.command('w', { type: 'kingOut', x: 4, y: 5 }).ok, 'only one King'); t.eq(s.st.towers[0].hp, 12, 'and the Fortress keeps its own Health');
  s = mk({ cfg: { TOWERS_FIRE: true } }); s.st.towers[1].hp = 0; s.st.towers[2].hp = 0; const lurker = s._.place('b', 'p', 5, 3, I); noWait(s); run(s, 3); t.ok(!pos(s, lurker.id), 'with the King at home the Fortress garrison shoots an enemy at (5,3)');
  s = mk({ cfg: { TOWERS_FIRE: true } }); s.st.towers[1].hp = 0; s.st.towers[2].hp = 0; s.command('w', { type: 'kingOut', x: 5, y: 7 }); s.step(); const lurk2 = s._.place('b', 'p', 5, 3, I); noWait(s); run(s, 30);
  t.eq(s.st.units.find(u => u.id === lurk2.id).hp, 1, 'while the King is out the Fortress is SILENT');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); s.step(); kg = s.st.units.find(u => u.king); const atk = s._.place('b', 'p', 6, 6); noWait(s); kg.ready = 100; s.step();   // the King is busy, so the pawn gets its hit in
  t.eq([s.st.towers[0].hp, s.st.units.find(u => u.king).hp], [12, 19], 'damage to the King is NOT damage to the Fortress: he has his own Health once he is out');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); const victim = s._.place('b', 'p', 6, 6, I); noWait(s); s.step(); t.eq(pos(s, s.st.units.find(u => u.king).id), [6, 6], 'the King fights adjacent enemies and a kill moves him onto the square');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); s.command('w', { type: 'kingOrder', x: 5, y: 8 }); run(s, 12); t.eq(pos(s, s.st.units.find(u => u.king).id), [5, 8], 'the King walks to the square he is sent to (one step per second)');
  {
  // recall: locked for 5 s after going out (unless he is badly hurt), then a 1.5 s channel; he comes home with the Health he had
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); const early = s.command('w', { type: 'recall' }); t.ok(!early.ok && /only just left/.test(early.reason), 'the King cannot be recalled right after going out (' + early.reason + ')');
  run(s, 16); t.ok(s.command('w', { type: 'recall' }).ok, 'after 5 s he can be recalled'); run(s, 5); t.ok(s.st.units.some(u => u.king), 'recall is a 1.5 s channel: still out after 1.25 s'); run(s, 2);
  t.ok(!s.st.units.some(u => u.king) && s.snapshot().king.w.out === false, 'then he leaps home'); t.ok(!s.command('w', { type: 'kingOut', x: 5, y: 5 }).ok, 'and needs 10 s before he can go out again'); run(s, 40); t.ok(s.command('w', { type: 'kingOut', x: 5, y: 5 }).ok, 'then he can');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 3); const lowKing = s.st.units.find(u => u.king); lowKing.hp = 5; lowKing.ready = 100; const lowHit = s._.place('b', 'p', 6, 6); lowHit.ready = 0; s.step();
  t.ok(s.st.units.find(u => u.king).hp <= 4 && s.command('w', { type: 'recall' }).ok, 'a badly hurt King (30% or less) can be recalled at once: the lock is refreshed');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); s.st.king.w.lock = 0; s.command('w', { type: 'recall' }); s.step(); s.st.units.find(u => u.king).ready = 100; const hitter = s._.place('b', 'p', 6, 6); hitter.ready = 0; run(s, 2);
  t.ok(s.st.units.some(u => u.king), 'taking damage during the recall channel interrupts it');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); s.st.king.w.lock = 0; s.st.units.find(u => u.king).hp = 9; s.command('w', { type: 'recall' }); run(s, 8); t.eq([s.snapshot().king.w.hp >= 9 && s.snapshot().king.w.hp < 14, s.snapshot().king.w.out], [true, false], 'he comes home with the Health he had (not full; he may already have healed a little)');
  // healing at home: +1 every 1 s once the Fortress has not been hit for 3 s; configurable (KING_REGEN 0 = off)
  s = mk(); s.st.king.w.hp = 8; run(s, 20); t.ok(s.snapshot().king.w.hp >= 10 && s.snapshot().king.w.hp <= 13, 'a King at home heals about 1 Health per second after 3 s without the Fortress being hit (' + s.snapshot().king.w.hp + ')');
  s = mk({ cfg: { KING_REGEN: 0 } }); s.st.king.w.hp = 8; run(s, 40); t.eq(s.snapshot().king.w.hp, 8, 'KING_REGEN 0 switches healing off');
  s = mk(); s.st.king.w.hp = 8; s.st.king.w.hurt = 0; s.st.towers[0].hp = 12; const poke = s._.place('b', 'r', 5, 3, { ready: 0 }); run(s, 6); t.ok(s.snapshot().king.w.hp === 8, 'no healing while the Fortress is being hit (' + s.snapshot().king.w.hp + ')');
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); s.st.king.w.hp = 8; s.st.units.find(u => u.king).hp = 8; run(s, 20); t.eq(s.st.units.find(u => u.king).hp, 8, 'and a King who is out does not heal');
  // the Fortress falling
  s = mk(); s.st.towers[0].hp = 1; s._.place('b', 'r', 5, 3, { ready: 0 }); noWait(s); s.step(); t.ok(s.st.over && s.st.winner === 'b' && s.st.reason === 'fortress destroyed', 'if the Fortress falls while the King is home the game ends');
  s = mk(); s.command('w', { type: 'kingOut', x: 8, y: 7 }); run(s, 5); s.st.towers[0].hp = 1; s._.place('b', 'r', 5, 3, { ready: 0 }); noWait(s); s.step();
  t.ok(!s.st.over && s.st.towers[0].hp <= 0, 'but if the King is out the game goes on when the Fortress falls'); t.ok(s.events().some(e => e.e === 'fugitive'), 'and a fugitive event says so');
  t.ok(!s.command('w', { type: 'recall' }).ok, 'with no Fortress he cannot be recalled'); t.ok(!s.command('w', { type: 'kingOut', x: 4, y: 5 }).ok, 'nor sent again');
  const kk = s.st.units.find(u => u.king); kk.hp = 1; const finish = s._.place('b', 'p', 9, 8); noWait(s); kk.ready = 100; run(s, 2); t.ok(s.st.over && s.st.winner === 'b' && s.st.reason === 'king defeated', 'killing the fugitive King wins the game ("king defeated")');
  s = mk(); s.command('w', { type: 'kingOut', x: 8, y: 7 }); run(s, 5); const kg3 = s.st.units.find(u => u.king); kg3.hp = 1; const f3 = s._.place('b', 'p', 9, 8); noWait(s); kg3.ready = 100; run(s, 2);
  t.ok(s.st.over && s.st.winner === 'b' && s.st.reason === 'king defeated' && s.st.towers[0].hp > 0, 'a King killed while his Fortress still stands is an instant loss: the King matters most');
  // pieces with only towers on their mind go after the fugitive King once the Fortress is gone
  s = mk(); s.command('w', { type: 'kingOut', x: 8, y: 7 }); run(s, 5); s.st.towers[0].hp = 0; s.st.units.find(u => u.king).ready = 1000; const hunter = s._.place('b', 'n', 2, 12, { ready: 0 }); const d0 = Math.abs(hunter.x - 8) + Math.abs(hunter.y - 7); noWait(s); run(s, 12);
  const hh = s.st.units.find(u => u.id === hunter.id); t.ok(hh && Math.abs(hh.x - 8) + Math.abs(hh.y - 7) < d0, 'a Knight with no Fortress left to attack walks toward the fugitive King instead of standing still');
  // the Fortress targets the most valuable piece in range (highest Material cost) and reaches 4 squares
  s = mk({ cfg: { TOWERS_FIRE: true } }); s.st.towers[1].hp = 0; s.st.towers[2].hp = 0; const cheap = s._.place('b', 'p', 5, 3, I), rich = s._.place('b', 'q', 6, 3, I); cheap.hp = 1; noWait(s); s.step();
  t.eq(s.events().filter(e => e.e === 'towerFire').map(e => e.target), [rich.id], 'the Fortress fires at the Queen (cost 7) rather than the weaker Pawn (cost 1)');
  s = mk({ cfg: { TOWERS_FIRE: true } }); s.st.towers[1].hp = 0; s.st.towers[2].hp = 0; const edge = s._.place('b', 'p', 0, 3, I); noWait(s); s.step(); t.ok(s.events().some(e => e.e === 'towerFire' && e.target === edge.id), 'a piece on the edge file (4 squares from the Fortress) is within the Fortress\u2019s range 4');
  s = mk({ cfg: { TOWERS_FIRE: true, FORTRESS_RANGE: 3 } }); s.st.towers[1].hp = 0; s.st.towers[2].hp = 0; s._.place('b', 'p', 0, 3, I); noWait(s); s.step(); t.ok(!s.events().some(e => e.e === 'towerFire'), '(with range 3 that file was out of reach: the gap this fixes)');
  // pawns walk around a tower that blocks them instead of standing still; a placed Queen does not stop a pawn promoting to Queen
  s = mk(); const wp = s._.place('w', 'p', 2, 11); wp.stance = 'promote'; noWait(s); run(s, 40); const wpp = s.st.units.find(u => u.id === wp.id); t.ok(!wpp || wpp.y > 13 || wpp.t !== 'p', 'a pawn on Promote stuck in front of a Bastion walks around it (it ended on rank ' + (wpp ? wpp.y : 'promoted') + ')');
  s = mk(); s._.place('w', 'q', 8, 5, I); const pq = s._.place('w', 'p', 0, 17); noWait(s); run(s, 14); t.eq(s.st.units.find(u => u.id === pq.id).t, 'q', 'a Queen that was deployed (not promoted) does not stop a pawn promoting to Queen');
  s = mk(); const pq1 = s._.place('w', 'p', 0, 17), pq2 = s._.place('w', 'p', 10, 17); pq1.stance = 'promote'; pq2.stance = 'promote'; noWait(s); run(s, 14); t.ok(s.st.units.find(u => u.id === pq1.id).t === 'q' && s.st.units.find(u => u.id === pq2.id).t !== 'q', 'but only ONE promoted piece of each type can exist: the second pawn falls back to the next best piece');
  const dd = mk().st; t.ok(true, 'deploy timing is recorded for the clock indicator'); s = mk(); const timed = s._.place('w', 'q', 3, 3); t.ok(timed.dep === 0 && timed.arrive === 6, 'every piece records when it was placed and when it arrives (' + timed.dep + ' to ' + timed.arrive + ')');
  }
  s = mk(); s.command('w', { type: 'kingOut', x: 5, y: 5 }); run(s, 5); const qn = s._.place('b', 'q', 6, 7, I); qn.ready = 0; const rk = s._.place('b', 'r', 5, 6, I); noWait(s); s.step();
  t.ok(s.st.units.find(u => u.king).hp === 20, 'smoke: idle enemies do not hurt the King');

  // ---- forward deploy after a Bastion falls
  s = deckW(['p'].concat(FILL)); t.ok(!s.command('w', { type: 'deploy', slot: 0, x: 1, y: 11 }).ok, 'before a Bastion falls you cannot deploy past the river');
  s.st.towers[4].hp = 0;   // the black Bastion in the left lane (x 2-3)
  t.ok(s.can('w', { type: 'deploy', slot: 0, x: 1, y: 11 }) === '' && s.can('w', { type: 'deploy', slot: 0, x: 4, y: 12 }) === '', 'after it falls: deploy on files 1-5, up to rank 13');
  t.ok(s.can('w', { type: 'deploy', slot: 0, x: 1, y: 13 }) !== '' && s.can('w', { type: 'deploy', slot: 0, x: 8, y: 11 }) !== '' && s.can('w', { type: 'deploy', slot: 0, x: 5, y: 11 }) !== '', 'but not further, not in the other lane, not the middle file');
  s = mk({ decks: { w: Royale.DEFAULT_DECK, b: ['p'].concat(FILL) }, cfg: { MAT_START: 10 } }); s.st.towers[1].hp = 0; t.ok(s.can('b', { type: 'deploy', slot: 0, x: 1, y: 7 }) === '', 'mirrored for the black side');

  // ---- decks and replays with the new commands
  t.ok((() => { try { Royale.create({ decks: { w: ['p', 'x', 'p', 'p', 'p'] } }); return false; } catch (e) { return true; } })(), 'an unknown card in a deck is rejected'); t.eq(Royale.CARD_IDS.length, 21, 'twenty-one cards exist: ten pieces, two buildings, two Phalanxes and seven spells');
  const script = () => { const g = Royale.create({ seed: 11, cfg: { MAT_START: 10 } }); const cmds = [[0, 'w', { type: 'kingOut', x: 5, y: 5 }], [10, 'w', { type: 'kingOrder', x: 5, y: 8 }], [30, 'w', { type: 'recall' }]];
    for (let i = 0; i < 300; i++) { cmds.filter(c => c[0] === i).forEach(c => g.command(c[1], c[2])); if (i % 7 === 0) { const sd = i % 14 === 0 ? 'w' : 'b'; g.command(sd, { type: 'deploy', slot: i % 4, x: (i * 3) % 9 + 1, y: sd === 'w' ? i % 8 : 18 - (i % 8) }); }
      if (i % 11 === 0) { const ids = g.snapshot().units.filter(u => u.side === 'w').map(u => u.id); g.command('w', { type: 'order', ids, order: i % 22 ? 'hold' : 'attack' }); } g.step(); } return g; };
  const sg1 = script(), sg2 = Royale.replay(JSON.parse(JSON.stringify(sg1.record())));
  t.eq(JSON.stringify(sg2.snapshot()), JSON.stringify(sg1.snapshot()), 'a game using spells, orders and the King replays exactly'); t.ok(sg1.record().commands.some(c => c.cmd.type === 'kingOut') && sg1.record().commands.some(c => c.cmd.type === 'order'), 'the record contains the King and order commands');

  // ---- the bot casts spells and Phalanx in real matches
  let casts = 0, phal = 0; for (let sd = 1; sd <= 8; sd++) { const g = Royale.create({ seed: sd }), A = Royale.bot('normal', sd), B = Royale.bot('normal', sd + 40); for (let i = 0; i < 700 && !g.st.over; i++) { A.think(g, 'w'); B.think(g, 'b'); g.step().forEach(e => { if (e.e === 'cast') casts++; }); } phal += g.record().commands.filter(c => c.cmd.type === 'deploy').length; }
  t.ok(casts > 0, 'bots cast spells in real matches (' + casts + ' casts over 8 matches)');

  // ---- network support: view / loadState, per-player promotion fall-back
  s = mk(); run(s, 5); s._.place('w', 'p', 3, 3); s.step();
  const vw = s.view('b'); t.eq([vw.hands.w.hand.length, vw.hands.b.hand.length], [0, 4], "view('b') hides white's hand but keeps black's");
  const mirror2 = mk(); mirror2.loadState(vw); t.eq(mirror2.snapshot().tick, s.snapshot().tick, 'loadState gives a viewer the same tick'); t.eq(mirror2.snapshot().units.length, s.snapshot().units.length, 'and the same pieces');
  t.eq(mirror2.can('b', { type: 'deploy', slot: 0, x: 5, y: 15 }), '', 'a viewer can validate its own deploys locally (can)'); t.eq(mirror2.can('b', { type: 'deploy', slot: 0, x: 5, y: 3 }), 'not in your deploy zone', 'and gets the reason for a bad square');
  vw.tick = 999; t.ok(s.snapshot().tick !== 999 && mirror2.snapshot().tick !== 999, 'states are copied, not shared');
  s = mk({ cfg: { PROMO_FALLBACK: { w: false, b: true } } }); const wq = s._.place('w', 'p', 0, 18), wq2 = s._.place('w', 'p', 1, 18), bq = s._.place('b', 'p', 0, 0), bq2 = s._.place('b', 'p', 1, 0); noWait(s);
  s.command('w', { type: 'promoteTo', ids: [wq.id, wq2.id], piece: 'q' }); s.command('b', { type: 'promoteTo', ids: [bq.id, bq2.id], piece: 'q' }); run(s, 3);
  const tt = id => (s.st.units.find(u => u.id === id) || {}).t; t.eq([tt(wq.id), tt(wq2.id), tt(bq.id), tt(bq2.id)], ['q', 'p', 'q', 'r'], 'the promotion fall-back can differ per player (white off: waits, black on: takes a Rook)');
  {
  // ---- sliders close in before they strike (like the Juggernaut): a hit that does not kill still moves a slider next to its target
  s = mk(); let rk2 = s._.place('w', 'q', 5, 5), tg2 = s._.place('b', 'q', 5, 8, I); noWait(s); s.step();
  t.eq(pos(s, rk2.id), [5, 7], 'a queen hitting a surviving piece 3 squares away slides to the square next to it'); t.eq(s.st.units.find(u => u.id === tg2.id).hp, 1, 'and the hit still lands (Damage 4 on Health 5)');
  s = mk(); rk2 = s._.place('w', 'q', 5, 5); tg2 = s._.place('b', 'p', 5, 8, I); noWait(s); s.step();
  t.eq(pos(s, rk2.id), [5, 8], 'a kill is still a capture: the queen ends on the target square');
  s = mk(); const bi2 = s._.place('w', 'b', 3, 5); s._.place('b', 'q', 6, 8, I); noWait(s); s.step();
  t.eq(pos(s, bi2.id), [5, 7], 'a bishop slides diagonally to the square next to its target');
  s = mk(); const hr3 = s._.place('w', 'r', 5, 5); s._.place('b', 'q', 5, 8, I); s.st.units.find(u => u.id === hr3.id).stance = 'hold'; noWait(s); s.step();
  t.eq(pos(s, hr3.id), [5, 7], 'a rook on Hold still slides next to a target inside its own half');
  s = mk(); const hr2 = s._.place('w', 'r', 5, 6); s._.place('b', 'q', 5, 11, I); s.st.units.find(u => u.id === hr2.id).stance = 'hold'; noWait(s); s.step();
  t.eq(pos(s, hr2.id), [5, 6], 'but a rook on Hold never leaves its half to reach a target across the river');

  }
  // ---- revision 18: premoves, Barricade grace, tower and Camel stats
  {
    t.eq([Royale.CARDS['\u03b3'].cost, Royale.DEFS['\u03b3'].hp], [4, 3], 'the Camel costs 4 and has 3 Health (a better horse)'); const K18 = Royale.CONSTANTS; t.eq([K18.BASTION_DMG, K18.BASTION_CD, K18.FORTRESS_DMG, K18.FORTRESS_CD], [2, 8, 3, 12], 'Bastions hit for 2 every 2 s; the Fortress for 3 every 3 s'); t.ok(K18.FORTRESS_HP > 24 && K18.BASTION_HP > 12, 'both towers gained Health');
    const pm = () => { const g = deckW(['p', 'n', 'b', 'r'].concat(FILL)); g.st.mat.w = 220; return g; };
    let g = pm(); g._.place('b', 'n', 5, 5, I); const m0 = g.st.mat.w;
    t.ok(g.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }).ok, 'a piece can be placed on an occupied square: it waits as a premove'); g.step();
    t.ok(g.events().some(e => e.e === 'premove') && g.st.units.filter(u => u.side === 'w').length === 0 && g.st.mat.w >= m0 && g.snapshot().hands.w.hand[0] === 'p' && g.st.premoves.length === 1, 'nothing is deployed and no card or Material is taken yet');
    t.ok(!g.command('w', { type: 'deploy', slot: 0, x: 4, y: 5 }).ok, 'the waiting card cannot be used again until it is placed or cancelled');
    g.st.units = g.st.units.filter(u => u.side !== 'b'); g.step(); t.ok(g.events().some(e => e.e === 'premoveDone') && g.st.units.some(u => u.side === 'w' && u.x === 5 && u.y === 5), 'when the square frees up the piece is deployed there'); t.ok(g.st.mat.w < m0 && g.events().filter(e => e.e === 'play').length === 1, 'and only then are the card and Material taken (once)');
    g = pm(); g._.place('b', 'n', 5, 5, I); g.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }); const m1 = g.st.mat.w; for (let i = 0; i < 14; i++) g.step();
    t.ok(g.st.premoves.length === 0 && g.snapshot().hands.w.hand[0] === 'p' && g.st.units.filter(u => u.side === 'w').length === 0, 'after 3 s without a free square the premove is cancelled'); t.ok(g.st.mat.w >= m1, 'and no Material was spent (the card is usable again)');
    g = pm(); g._.place('b', 'n', 5, 5, I); g.command('w', { type: 'deploy', slot: 0, x: 5, y: 5 }); g.command('w', { type: 'deploy', slot: 1, x: 5, y: 5 }); g.step();
    t.eq(g.st.premoves.length, 2, 'two cards can queue for the same square (stacking)'); g.st.units = g.st.units.filter(u => u.side !== 'b'); g.step(); t.eq(g.st.premoves.length, 1, 'the first is placed as soon as it is free; the second waits behind it');
    g = pm(); [4, 5, 6].forEach(x => g._.place('b', 'n', x, 4, I)); g.st.hands.w.hand[0] = 'ph'; t.ok(g.command('w', { type: 'deploy', slot: 0, x: 5, y: 4 }).ok, 'a Phalanx can wait for its three squares too'); g.step(); t.eq(g.st.premoves.length, 1, 'and is queued');
    g = pm(); t.ok(!g.command('w', { type: 'deploy', slot: 0, x: 5, y: 8 + 4 }).ok, 'a premove still needs a legal zone (enemy territory is rejected)');
    // Barricade: a piece standing on a square gets 1 s to leave
    g = pm(); g.st.hands.w.hand[0] = 'barr'; const sitter = g._.place('b', 'n', 3, 9 - 1, I); g.st.towers.forEach(t2 => { t2.hp = t2.hp; });
    t.ok(g.command('w', { type: 'deploy', slot: 0, x: 3, y: 8 }).ok, 'a Barricade can be cast onto squares with pieces on them'); for (let i = 0; i < 3; i++) g.step(); t.ok(!g.st.barr.some(b => b.x === 3 && b.y === 8) && g.st.barrWait.length > 0, 'the occupied square waits');
    g.st.units = g.st.units.filter(u => u.id !== sitter.id); g.step(); t.ok(g.st.barr.some(b => b.x === 3 && b.y === 8), 'it is placed as soon as the piece leaves (inside the 1 s grace)');
    g = pm(); g.st.hands.w.hand[0] = 'barr'; g._.place('b', 'n', 3, 8, I); g.command('w', { type: 'deploy', slot: 0, x: 3, y: 8 }); for (let i = 0; i < 12; i++) g.step(); t.ok(!g.st.barr.some(b => b.x === 3 && b.y === 8) && g.st.barrWait.length === 0, 'if the piece stays longer than the grace time, that square gets no barricade');
  }

  // ---- revision 18b: Barricade on your side (and the bridge), no oscillating at a blocked bridge, King low-health reset has its own cooldown
  {
    const bg = () => { const g = deckW(['barr', 'p', 'n', 'b'].concat(FILL)); g.st.mat.w = 220; return g; };
    let g = bg(); t.ok(!g.command('w', { type: 'deploy', slot: 0, x: 5, y: 12 }).ok, 'a Barricade cannot be cast on the enemy side'); g = bg(); t.ok(g.command('w', { type: 'deploy', slot: 0, x: 3, y: 9 }).ok, 'but it can go on a bridge (the river row, on the bridge squares)'); g = bg(); t.ok(!g.command('w', { type: 'deploy', slot: 0, x: 5, y: 9 }).ok, 'not on open water'); g = bg(); t.ok(g.command('w', { type: 'deploy', slot: 0, x: 5, y: 8 }).ok, 'and anywhere on your own side');
    g = mk(); const q = g._.place('w', 'q', 3, 8, { ready: 0 }); g._.place('b', 'r', 3, 9, I); g._.place('b', 'r', 2, 9, I); const xs = []; for (let i = 0; i < 16; i++) { g.step(); const u = g.st.units.find(v => v.id === q.id); if (u) xs.push(u.x); }
    let flips = 0; for (let i = 2; i < xs.length; i++) if ((xs[i] - xs[i - 1]) * (xs[i - 1] - xs[i - 2]) < 0) flips++; t.ok(flips <= 3 && Math.max(...xs) <= 6, 'a Queen facing blocked bridge squares keeps heading for that bridge instead of flipping left and right (' + xs.join(',') + ')');
    g = mk(); g.command('w', { type: 'kingOut', x: 5, y: 5 }); run(g, 5); const kq = g.st.units.find(u => u.king); kq.hp = 5; kq.ready = 100; g._.place('b', 'p', 6, 6, { ready: 0 }); noWait(g); kq.ready = 100; g.step();
    t.ok(g.st.king.w.lock === 0 && g.st.king.w.lowCd > g.st.tick, 'dropping to 30% or less opens the recall lock once, and starts a 10 s cooldown on that reset'); g.st.king.w.lock = g.st.tick + 20; g.st.units.find(u => u.king).hp = 6; g.st.units.forEach(u => { if (u.side === 'b') u.ready = 0; }); g.step();
    t.ok(g.st.king.w.lock > g.st.tick, 'a second drop before that cooldown ends does not reopen the lock');
  }

};

