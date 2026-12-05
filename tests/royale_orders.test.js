// Chess Royale order rework (headless sim): pawn trade, Rook Hold, Hold posts, deploy stance, Promote run, Move, Focus.
const Royale = require('../royale.js');
exports.name = 'royale orders: pawn trade, Hold post, deploy stance, Promote run, Move rings, Focus rules';
exports.run = async t => {
  const mk = o => { o = o || {}; return Royale.create(Object.assign({ shuffle: false }, o, { cfg: Object.assign({ TOWERS_FIRE: false, FORTRESS_HP: 12, BASTION_HP: 6, ORDER_COOLDOWN: 0 }, o.cfg || {}) })); };
  const I = { idle: true };
  const run = (sim, n) => { for (let i = 0; i < n; i++) sim.step(); };
  const pos = (sim, id) => { const u = sim.st.units.find(v => v.id === id); return u ? [u.x, u.y] : null; };
  const get = (sim, id) => sim.st.units.find(v => v.id === id);
  const noWait = sim => sim.st.units.forEach(u => { u.ready = 0; });

  // ---- pawn trade: a Phalanx duel is fair whoever was placed first
  let s = mk(); const a1 = s._.place('b', 'p', 5, 6), a2 = s._.place('b', 'p', 3, 6), c1 = s._.place('w', 'p', 4, 5); noWait(s); const ev = s.step();
  t.ok(!get(s, c1.id) && (get(s, a1.id) ? !get(s, a2.id) : !!get(s, a2.id)), 'one white pawn trades with exactly one black pawn (both die), the other black pawn lives');
  t.ok(ev.filter(e => e.e === 'kill' && e.trade).length === 1, 'the trade emits a second kill event flagged trade');
  [true, false].forEach(whiteFirst => {
    const g = mk(), put = sd => (sd === 'w' ? [3, 4, 5] : [4, 5, 6]).forEach(x => g._.place(sd, 'p', x, sd === 'w' ? 5 : 6));
    if (whiteFirst) { put('w'); put('b'); } else { put('b'); put('w'); } noWait(g); run(g, 40);
    const n = side => g.st.units.filter(u => u.side === side && u.t === 'p').length;
    t.eq(3 - n('w'), 3 - n('b'), 'Phalanx vs Phalanx (' + (whiteFirst ? 'white' : 'black') + ' placed first): both sides lose the same number of pawns');
  });

  // ---- Rook may Hold; Knight and Camel stay locked
  s = mk(); const rk = s._.place('w', 'r', 5, 4), kn = s._.place('w', 'n', 3, 4);
  t.ok(s.command('w', { type: 'order', ids: [rk.id], order: 'hold' }).ok, 'the Rook accepts Hold');
  t.ok(!s.command('w', { type: 'order', ids: [kn.id], order: 'hold' }).ok, 'the Knight still takes no orders');
  t.ok(s.command('w', { type: 'move', ids: [rk.id], x: 5, y: 6 }).ok && !s.command('w', { type: 'move', ids: [kn.id], x: 5, y: 6 }).ok, 'the Rook can be sent with Move, the Knight cannot');

  // ---- Hold post: a Hold piece hits what is in reach, and after a capture walks back to its post
  s = mk(); const bh = s._.place('w', 'b', 4, 3), foe = s._.place('b', 'p', 6, 5); noWait(s); foe.hp = 1;
  s.command('w', { type: 'order', ids: [bh.id], order: 'hold' }); s.step();
  t.eq(get(s, bh.id).post, { x: 4, y: 3 }, 'Hold records the square the piece was standing on as its post');
  s = mk(); const bk = s._.place('w', 'b', 4, 3), tgt = s._.place('b', 'p', 6, 5, I); noWait(s); s.command('w', { type: 'order', ids: [bk.id], order: 'hold' }); run(s, 8);
  t.ok(!get(s, tgt.id), 'the Hold bishop killed the pawn in reach'); run(s, 12); t.eq(pos(s, bk.id), [4, 3], 'and then walked back to its post');
  s = mk(); const pw = s._.place('w', 'p', 4, 3); s.command('w', { type: 'order', ids: [pw.id], order: 'hold' }); s.step(); t.eq(get(s, pw.id).post, null, 'a pawn has no post (it cannot walk back)');

  // ---- deploy stance: new pieces start in the chosen stance
  s = mk(); t.ok(s.command('w', { type: 'deployStance', stance: 'hold' }).ok, 'deployStance command is accepted'); t.ok(!s.command('w', { type: 'deployStance', stance: 'promote' }).ok, 'only Attack or Hold can be a deploy stance'); s.step();
  const nb = s._.place('w', 'b', 4, 2), nk = s._.place('w', 'n', 6, 2), npw = s._.place('w', 'p', 8, 2), eb = s._.place('b', 'b', 4, 16);
  t.eq([get(s, nb.id).stance, get(s, nb.id).post, get(s, nk.id).stance || 'attack', get(s, npw.id).stance, get(s, eb.id).stance || 'attack'], ['hold', { x: 4, y: 2 }, 'attack', 'hold', 'attack'], 'new bishop/pawn start on Hold (the bishop with a post), the Knight stays locked, the enemy is unaffected');
  t.eq(s.snapshot().deployStance, { w: 'hold', b: 'attack' }, 'the snapshot carries the deploy stances');
  s = mk(); s.command('w', { type: 'deployStance', stance: 'hold' }); s.step(); s.st.hands.w.hand[0] = 'p'; s.st.mat.w = 99999; s.command('w', { type: 'deploy', slot: 0, x: 3, y: 3 }); s.step();
  t.eq(s.st.units.filter(u => u.side === 'w').map(u => u.stance), ['hold'], 'a pawn deployed from a card arrives on Hold');
  s = mk(); s.command('w', { type: 'deployStance', stance: 'hold' }); s.step(); s.st.hands.w.hand[0] = 'ph'; s.st.mat.w = 99999; s.command('w', { type: 'deploy', slot: 0, x: 5, y: 3 }); s.step();
  t.eq(s.st.units.filter(u => u.side === 'w').map(u => u.stance).join(), 'hold,hold,hold', 'a Phalanx arrives on Hold');

  // ---- Promote is a directive: it keeps the stance, and a capture that moves the pawn forward is still taken
  s = mk(); const pr = s._.place('w', 'p', 4, 5), hurt = s._.place('b', 'b', 5, 6, I); get(s, hurt.id).hp = 1; noWait(s);
  s.command('w', { type: 'order', ids: [pr.id], order: 'hold' }); s.step(); s.command('w', { type: 'order', ids: [pr.id], order: 'promote' }); s.step();
  t.eq([get(s, pr.id).stance, get(s, pr.id).dir], ['hold', 'promote'], 'Promote does not change the stance');
  s = mk(); const pr2 = s._.place('w', 'p', 4, 5), tough = s._.place('b', 'b', 5, 6, I); noWait(s); s.command('w', { type: 'order', ids: [pr2.id], order: 'promote' }); s.step();
  t.eq([get(s, tough.id).hp, pos(s, pr2.id)], [3, [4, 6]], 'a running pawn ignores a piece it cannot kill and keeps walking');
  s = mk(); const pr3 = s._.place('w', 'p', 4, 5), weak = s._.place('b', 'b', 5, 6, I); get(s, weak.id).hp = 1; noWait(s); s.command('w', { type: 'order', ids: [pr3.id], order: 'promote' }); s.step();
  t.eq(pos(s, pr3.id), [5, 6], 'a running pawn takes a kill that moves it forward');
  s = mk(); const pr4 = s._.place('w', 'p', 4, 17); s.command('w', { type: 'order', ids: [pr4.id], order: 'promote' }); noWait(s); run(s, 14);
  t.ok(get(s, pr4.id).t !== 'p' && !get(s, pr4.id).dir, 'promotion clears the run');
  s = mk(); const pr5 = s._.place('w', 'p', 4, 5); s.command('w', { type: 'order', ids: [pr5.id], order: 'promote' }); s.step(); s.command('w', { type: 'order', ids: [pr5.id], order: 'attack' }); s.step();
  t.eq(get(s, pr5.id).dir, null, 'Attack ends a Promote run');

  // ---- Move: only the Rook (and the King) take it. Centre first, then the 3x3, pieces get different squares
  ['p', 'b', 'q', 'n'].forEach(ty => { const g = mk(), x = g._.place('w', ty, 5, 3); t.ok(!g.command('w', { type: 'move', ids: [x.id], x: 5, y: 7 }).ok, ty + ' ignores Move'); });
  s = mk(); const m1 = s._.place('w', 'r', 5, 3); t.ok(s.command('w', { type: 'move', ids: [m1.id], x: 5, y: 7 }).ok, 'the Rook accepts Move'); s.step(); t.eq(get(s, m1.id).go.x + ',' + get(s, m1.id).go.y, '5,7', 'a lone piece aims at the exact square');
  noWait(s); for (let i = 0; i < 40 && get(s, m1.id).go; i++) s.step(); t.eq(pos(s, m1.id), [5, 7], 'and arrives'); t.eq(get(s, m1.id).go, null, 'the directive ends on arrival');
  s = mk(); const blocker = s._.place('w', 'q', 5, 7, I), q2 = s._.place('w', 'r', 5, 3); s.command('w', { type: 'move', ids: [q2.id], x: 5, y: 7 }); s.step();
  t.ok(Math.max(Math.abs(get(s, q2.id).go.x - 5), Math.abs(get(s, q2.id).go.y - 7)) === 1, 'centre taken: it settles on the ring around it');
  s = mk(); const grp = [3, 4, 5, 6].map(x => s._.place('w', 'r', x, 2)); s.command('w', { type: 'move', ids: grp.map(u => u.id), x: 5, y: 6 }); s.step();
  const goals = grp.map(u => get(s, u.id).go.x + ',' + get(s, u.id).go.y); t.eq(new Set(goals).size, 4, 'a group gets four different squares'); t.ok(goals.includes('5,6'), 'one of them takes the centre');
  t.ok(grp.every(u => Math.max(Math.abs(get(s, u.id).go.x - 5), Math.abs(get(s, u.id).go.y - 6)) <= 1), 'all four fit inside the 3x3');
  s = mk(); const bp2 = s._.place('w', 'p', 4, 8), q3 = s._.place('w', 'r', 4, 3); t.ok(s.command('w', { type: 'move', ids: [bp2.id, q3.id], x: 4, y: 6 }).ok, 'a mixed group still goes'); s.step();
  t.eq([get(s, bp2.id).go, !!get(s, q3.id).go], [null, true], 'the pawn ignores it, the Rook takes it');
  s = mk(); const kg = s._.place('w', 'r', 2, 2); t.ok(s.command('w', { type: 'move', ids: [kg.id], x: 2, y: 6 }).ok, 'the Rook may also be sent backwards or sideways');
  // Hold + Move: walks without fighting, and the new post is where it settles
  s = mk(); const hm = s._.place('w', 'r', 5, 2), enemyNear = s._.place('b', 'p', 6, 4, I); noWait(s); s.command('w', { type: 'order', ids: [hm.id], order: 'hold' }); s.step(); s.command('w', { type: 'move', ids: [hm.id], x: 2, y: 2 }); run(s, 24);
  t.eq(pos(s, hm.id), [2, 2], 'Hold + Move relocates'); t.eq(get(s, hm.id).post, { x: 2, y: 2 }, 'and the post becomes the square it settled on');
  // Attack + Move fights what is in reach on the way
  s = mk(); const am = s._.place('w', 'r', 5, 2), prey = s._.place('b', 'p', 5, 4, I); noWait(s); s.command('w', { type: 'move', ids: [am.id], x: 5, y: 8 }); run(s, 1); t.ok(!get(s, prey.id), 'Attack + Move hits what is in reach on the way');
  // timeout
  s = mk(); const to = s._.place('w', 'r', 0, 0); noWait(s); s.command('w', { type: 'move', ids: [to.id], x: 0, y: 6 }); s.step(); get(s, to.id).go.until = 0; get(s, to.id).ready = 0; s.step(); t.eq(get(s, to.id).go, null, 'a directive gives up when its time is up');

  // ---- Focus
  s = mk(); const fq = s._.place('w', 'q', 5, 5), eA = s._.place('b', 'p', 7, 7, I), eB = s._.place('b', 'q', 5, 8, I); noWait(s);
  t.ok(!s.command('w', { type: 'focus', ids: [fq.id], targets: [] }).ok, 'Focus needs a target'); t.ok(!s.command('w', { type: 'focus', ids: [fq.id], targets: [fq.id] }).ok, 'you cannot focus your own piece');
  s.command('w', { type: 'focus', ids: [fq.id], targets: [eA.id] }); s.step();
  t.ok(get(s, eB.id).hp === 5 && !get(s, eA.id), 'Focus picks the focused enemy over the Queen\u2019s usual choice (the pricier bishop)');
  s = mk(); const fq2 = s._.place('w', 'q', 5, 5), eC = s._.place('b', 'q', 5, 8, I); noWait(s); const T2 = s.st.towers.find(x => x.side === 'b' && x.kind === 'bastion');
  s.command('w', { type: 'focus', ids: [fq2.id], targets: [T2.id] }); s.step(); t.ok(get(s, eC.id).hp < 5, 'a tower focus does not override the Queen\u2019s own priority: enemy pieces in reach come first');
  s = mk(); const fq3 = s._.place('w', 'q', 5, 3), far = s._.place('b', 'q', 1, 14, I); noWait(s); s.command('w', { type: 'focus', ids: [fq3.id], targets: [far.id] }); const before = Math.abs(5 - 1) + Math.abs(3 - 14); run(s, 8);
  t.ok(Math.abs(get(s, fq3.id).x - 1) + Math.abs(get(s, fq3.id).y - 14) < before, 'with nothing in reach an Attack piece chases its focus target');
  s = mk(); const fq4 = s._.place('w', 'q', 5, 3), far2 = s._.place('b', 'q', 1, 14, I); noWait(s); s.command('w', { type: 'order', ids: [fq4.id], order: 'hold' }); s.step(); s.command('w', { type: 'focus', ids: [fq4.id], targets: [far2.id] }); run(s, 8); t.eq(pos(s, fq4.id), [5, 3], 'a Hold piece with a focus target stays at its post');
  s = mk(); const fp = s._.place('w', 'p', 4, 10), behind = s._.place('b', 'p', 8, 5, I); noWait(s); s.command('w', { type: 'focus', ids: [fp.id], targets: [behind.id] }); s.step(); s.step();
  t.eq(get(s, fp.id).focus, null, 'a pawn drops a target that is behind it');
  s = mk(); const fb = s._.place('w', 'b', 4, 3), wrongColour = s._.place('b', 'p', 5, 13, I); noWait(s); s.command('w', { type: 'focus', ids: [fb.id], targets: [wrongColour.id] }); run(s, 3);
  t.eq(get(s, fb.id).focus, null, 'an unreachable target (a bishop cannot reach the other colour) is forgotten');
  s = mk(); const fk = s._.place('w', 'q', 5, 3), dead = s._.place('b', 'p', 5, 4, I); noWait(s); s.command('w', { type: 'focus', ids: [fk.id], targets: [dead.id] }); run(s, 9); t.eq(get(s, fk.id).focus, null, 'the focus ends when the target is dead');
  t.ok(!s.command('w', { type: 'focus', ids: [fk.id], targets: [dead.id] }).ok, 'and a dead target cannot be focused');

  // ---- directives replace each other
  s = mk(); const dq = s._.place('w', 'r', 5, 3); get(s, dq.id).focus = [999]; s.command('w', { type: 'move', ids: [dq.id], x: 5, y: 6 }); s.step();
  t.eq([get(s, dq.id).focus, !!get(s, dq.id).go], [null, true], 'Move replaces a Focus');

  // ---- the order cooldown covers directives too
  s = mk({ cfg: { ORDER_COOLDOWN: 8 } }); const cq = s._.place('w', 'r', 5, 3); s.command('w', { type: 'order', ids: [cq.id], order: 'hold' }); s.step();
  t.ok(!s.command('w', { type: 'move', ids: [cq.id], x: 5, y: 6 }).ok, 'a piece that was just ordered does not take another order yet');

  // ---- replay: the new commands replay exactly
  s = mk({ seed: 5 }); const r1 = s._.place('w', 'q', 5, 3); noWait(s); s.command('w', { type: 'deployStance', stance: 'hold' }); run(s, 2); s.command('w', { type: 'move', ids: [r1.id], x: 5, y: 7 }); run(s, 20);
  const rec = s.record(); const rp = Royale.replay(rec); t.ok(JSON.stringify(rp.st.deployStance) === JSON.stringify(s.st.deployStance), 'the deploy stance replays');
};
