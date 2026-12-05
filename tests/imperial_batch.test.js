// Imperial batch: base changes, Grand forms, High King/Queen, second forms, Archduchess (4,4) shots, retinue, locks
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'imperial batch: Lancer/Raider/Sapper, auras, retinue, Grand forms, last-rank promotions';
exports.run = async t => {
  const root = path.join(__dirname, '..'), ctx = vm.createContext({ console, Math, Date, JSON }); ctx.globalThis = ctx;
  for (const f of ['engine.js', 'imperial.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  const run = code => JSON.parse(vm.runInContext('JSON.stringify((() => {' + code + '})())', ctx));
  const base = `const C = Imperial.CODES, mk = pcs => Imperial.create({ pieces: pcs });
    const P = (t, c, x, y, extra) => Object.assign({ t, c, x, y, m: true, o: false }, extra || {});
    const K = [P('E','w',8,1), P('E','b',8,14), P('p','b',2,14), P('p','w',2,1)];      // two lone Imperials need a non-Imperial each (else "bare")
    const sq = (g, x, y) => g.reach(x, y).map(m => m.tx + ',' + m.ty + (m.shoot ? 's' : '') + (m.promo ? '=' + m.promo : ''));`;
  let r;
  // ---- Archduchess: 36 shot squares incl. (4,4); line of sight on the diagonal arm
  r = run(base + `const g = mk(K.concat([P(C.AZ,'w',8,6)])); const open = sq(g, 8, 6);
    const g2 = mk(K.concat([P(C.AZ,'w',8,6), P('p','b',12,10), P('p','w',10,8)])); const blocked = sq(g2, 8, 6);
    const g3 = mk(K.concat([P(C.AZ,'w',8,6), P('p','b',12,10), P('n','b',5,4), P('n','b',11,8)]));
    return { n: g.range(8, 6).length, s44: sq(g3, 8, 6).includes('12,10s'), s32: sq(g3, 8, 6).includes('5,4s') && sq(g3, 8, 6).includes('11,8s'), blk: blocked.includes('12,10s'), jump: open.includes('10,8') };`);
  t.eq(r.n, 36, 'Archduchess: 36 shot squares');
  t.ok(r.s44, 'Archduchess: shoots the (4,4) square'); t.ok(r.s32, 'Archduchess: shoots (3,2)-type squares');
  t.eq(r.blk, false, 'Archduchess: a piece on the diagonal blocks the (4,4) shot'); t.ok(r.jump, 'Archduchess: jumps (2,2)');
  // ---- Lancer
  r = run(base + `const g = mk(K.concat([P('j','w',8,5), P('p','b',9,6), P('p','b',8,9)])); const a = sq(g, 8, 5);
    const g2 = mk(K.concat([P('j','w',8,5), P('p','b',8,11)])); const g3 = mk(K.concat([P('j','w',8,5)]));
    return { diag: a.includes('9,6s'), four: a.includes('8,9s'), jump: a.includes('9,8') && a.includes('7,8'), lunge: sq(g2, 8, 5).includes('8,11'), step: sq(g3, 8, 5).includes('9,6') && !sq(g3, 8, 5).includes('9,6s') };`);
  t.ok(r.diag && r.four, 'Lancer: thrusts the forward diagonal and 4 ahead'); t.ok(r.jump, 'Lancer: (+-1,3) jumps'); t.ok(r.lunge, 'Lancer: lunge reaches 6'); t.ok(r.step, 'Lancer: empty (1,1) is a plain step');
  // ---- Champion impale
  r = run(base + `const g = mk(K.concat([P(C.CH,'w',8,5), P('p','b',8,8), P('n','b',8,9), P('r','b',9,9)])); g.move({ fx: 8, fy: 5, tx: 8, ty: 8, shoot: true });
    const h = mk(K.concat([P(C.CH,'w',8,5), P('p','b',8,8), P('E','b',8,9), P('p','b',3,3)])); h.move({ fx: 8, fy: 5, tx: 8, ty: 8, shoot: true });
    return { both: !g.at(8, 8) && !g.at(8, 9), side: !!g.at(9, 9), imp: !!h.at(8, 9) };`);
  t.ok(r.both, 'Champion: thrust impales the piece behind'); t.ok(r.side, 'Champion: nothing else is hit'); t.ok(r.imp, 'Champion: never impales an Imperial');
  // ---- Raider / Marauder hops
  r = run(base + `const g = mk(K.concat([P('d','w',6,5), P('p','w',8,5), P('p','b',10,5), P('p','b',11,5)])); const a = sq(g, 6, 5);
    const h = mk(K.concat([P(C.MA,'w',3,5), P('p','w',5,5), P('p','w',7,5), P('p','b',9,5), P('p','b',10,5)])); const b = sq(h, 3, 5);
    return { cap: a.includes('10,5'), land: a.includes('9,5'), second: a.includes('11,5'), m2: b.includes('9,5'), m3: b.includes('10,5') };`);
  t.ok(r.cap, 'Raider: captures beyond the hopped piece'); t.eq(r.land, false, 'Raider: cannot land beyond the hop'); t.eq(r.second, false, 'Raider: only one hop');
  t.ok(r.m2, 'Marauder: two hops'); t.eq(r.m3, false, 'Marauder: not a third');
  // ---- Sapper hop, never captures
  r = run(base + `const g = mk(K.concat([P('s','w',8,5), P('p','w',9,6), P('p','b',10,5)])); const a = sq(g, 8, 5);
    return { d: a.includes('10,7'), s: a.includes('12,5'), cap: a.includes('9,6') };`);
  t.ok(r.d && r.s, 'Sapper: hops to the next landing'); t.eq(r.cap, false, 'Sapper: still never captures');
  // ---- Aura swap
  r = run(base + `const k = (t, tx, ty, att) => { const g = mk(K.concat([P('k','b',tx + 1,ty + 1), P(t,'b',tx,ty), P('p','w',att[0],att[1])])); return g.reach(att[0], att[1]).some(m => m.tx === tx && m.ty === ty); };
    const q = (t, tx, ty, att) => { const g = mk(K.concat([P('q','b',tx + 1,ty + 1), P(t,'b',tx,ty), P('p','w',att[0],att[1])])); return g.reach(att[0], att[1]).some(m => m.tx === tx && m.ty === ty); };
    return { kGuard: k('g', 8, 8, [7, 7]), kRook: k('r', 8, 8, [7, 7]), qRook: q('r', 8, 8, [7, 7]), qGuard: q('g', 8, 8, [7, 7]) };`);
  t.eq(r.kGuard, false, 'King aura now shields the Guard'); t.eq(r.kRook, true, 'King aura no longer shields the Rook');
  t.eq(r.qRook, false, 'Queen aura now shields the Rook'); t.eq(r.qGuard, true, 'Queen aura no longer shields the Guard');
  // ---- Retinue
  r = run(base + `const near = mk(K.concat([P('X','w',9,1), P('r','w',8,6), P('E','w',8,3)])), far = mk(K.concat([P('X','w',9,1), P('r','w',8,6)]));
    const dead = mk(K.concat([P('r','w',8,6), P('E','w',8,4)]));
    return { near: sq(near, 8, 6).includes('10,7'), far: sq(far, 8, 6).includes('10,7'), shrunk: sq(dead, 8, 6).includes('10,7') };`);
  t.ok(r.near, 'Retinue: Rook near the Emperor has knight moves'); t.eq(r.far, false, 'Retinue: not when far away');
  t.eq(r.shrunk, false, 'Retinue: radius shrinks to 1 without the Empress');
  // ---- Grand zone promotion + High forms
  r = run(base + `const g = mk(K.concat([P('g','w',8,11,{o:true}), P('q','w',3,11,{o:true}), P('k','w',12,11,{o:true}), P('f','w',6,11,{o:true}), P('t','w',5,11,{o:true}), P('g','w',10,11)]));
    const pr = (x, y) => sq(g, x, y).filter(s => s.includes('=')).map(s => s.split('=')[1]);
    return { g: pr(8, 11)[0] === C.GG, q: pr(3, 11)[0] === C.HQ, k: pr(12, 11)[0] === C.HK, f: pr(6, 11)[0] === C.GF, t: pr(5, 11)[0] === C.GT, not: pr(10, 11).length };`);
  t.ok(r.g && r.q && r.k && r.f && r.t, 'originals promote at the zone'); t.eq(r.not, 0, 'non-original Guard does not promote');
  // ---- Last-rank promotions + lock
  r = run(base + `const g = mk(K.concat([P('j','w',6,13), P('d','w',4,13), P('y','w',3,14), P('z','w',12,14)]));
    const pr = (x, y) => sq(g, x, y).filter(s => s.includes('=')).map(s => s.split('=')[1]);
    const h = mk(K.concat([P('y','w',3,14), P('p','w',2,1), P('v','w',9,12)])); h.move({ fx: 3, fy: 14, tx: 3, ty: 15, promo: C.AD });
    const picks = h.moves(9, 12).filter(m => m.ty === 13 && false).length;
    const h2 = mk(K.concat([P('y','w',3,14), P('v','w',9,11)])); h2.move({ fx: 3, fy: 14, tx: 3, ty: 15, promo: C.AD }); h2.move({ fx: 8, fy: 14, tx: 8, ty: 13 });
    const opts = h2.reach(9, 11).filter(m => m.ty === 12).map(m => m.promo);
    return { cj: pr(6, 13).includes(C.CH), md: pr(4, 13).includes(C.MA), ad: pr(3, 14).includes(C.AD), az: pr(12, 14).includes(C.AZ), hasY: opts.includes('y') || opts.includes('z'), hasLancer: opts.includes('j') || opts.includes(C.CH) };`);
  t.ok(r.cj && r.md && r.ad && r.az, 'last rank: Lancer, Raider, Prince, Princess upgrade'); t.eq(r.hasY, false, 'Archduke earned: no new Prince / Princess offered');
  // ---- Grand Guard / Archer / Chariot / Catapult / Sapper
  r = run(base + `const g = mk(K.concat([P(C.GG,'w',8,5), P('p','w',8,8), P('u','b',8,11), P(C.GU,'b',12,5), P('r','w',9,8)]));
    const arch = g.reach(8, 11).some(m => m.shoot && m.tx === 8 && m.ty === 8);
    const gu = mk(K.concat([P(C.GU,'w',8,8), P('p','b',11,8), P('p','b',8,12), P('p','b',10,10)])); const a = sq(gu, 8, 8);
    return { archBlocked: arch, g3: a.includes('11,8s'), g4: a.includes('8,12s'), g22: a.includes('10,10s'), n: gu.range(8,8).length };`);
  t.ok(r.g3 && r.g4 && r.g22, 'Grand Archer: shoots straight at 3 and 4 and the (2,2) corners'); t.eq(r.n, 24, 'Grand Archer: 24 shot squares');
  r = run(base + `const g = mk(K.concat([P(C.GH,'w',8,5), P('p','w',8,6), P('p','b',8,8), P('p','b',11,4), P('p','b',11,6)])); const a = sq(g, 8, 5);
    return { hop: a.includes('8,8'), land: a.includes('8,7'), k3: a.includes('11,4') && a.includes('11,6') };`);
  t.ok(r.hop, 'Grand Chariot: hops one piece to capture'); t.ok(r.land, 'Grand Chariot: may land on an empty square beyond the hop'); t.ok(r.k3, 'Grand Chariot: (3,+-1) squares with a blocker allowed in the leg');
  r = run(base + `const g = mk(K.concat([P(C.GT,'w',8,5), P('p','b',8,9), P('p','b',9,9), P('p','b',7,9), P('p','b',8,8), P('p','b',8,10)]));
    g.move({ fx: 8, fy: 5, tx: 8, ty: 9, shoot: true }); return { side: !g.at(9, 9) && !g.at(7, 9), unreachable: !!g.at(8, 8) && !!g.at(8, 10) };`);
  t.ok(r.side, 'Grand Catapult: splash hits neighbours it could reach'); t.ok(r.unreachable, 'Grand Catapult: no splash on neighbours outside its own target squares');
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5,{m:true})])); g.move({ fx: 8, fy: 5, tx: 9, ty: 6 });
    const p1 = g.pend; g.move({ fx: 9, fy: 6, tx: 10, ty: 6, wall: true }); const p2 = g.pend; g.move({ fx: 9, fy: 6, tx: 9, ty: 7, wall: true });
    return { p1: !!p1, p2: !!p2, after: !!g.pend, turn: g.turn, w1: g.wallLife(10, 6), w2: g.wallLife(9, 7) };`);
  t.ok(r.p1 && r.p2, 'Grand Sapper: offered a second wall'); t.eq(r.after, false, 'Grand Sapper: two walls end the turn'); t.eq(r.turn, 'b', 'Grand Sapper: turn passes');
  r = run(base + `const hit = S => { const g = mk(K.concat([P(S,'w',9,8), P('b','b',9,6), P('n','b',3,14)])); g.move({ fx: 9, fy: 8, tx: 10, ty: 7 }); g.move({ fx: 10, fy: 7, tx: 10, ty: 6, wall: true }); g.move({ fx: 10, fy: 7, tx: 9, ty: 7, wall: true }); return g.turn === 'b' && g.reach(9, 6).some(m => m.tx === 10 && m.ty === 7); };
    return { grand: hit(C.GS), plain: hit('s') };`);
  t.eq(r.grand, false, 'Grand Wall: a bishop cannot slip through two diagonal Grand walls'); t.eq(r.plain, true, 'Plain Sapper walls do not seal the gap');
  // ---- Pawn sidestep when blocked by a teammate (2v2 cross board)
  r = run(`const g = Imperial.create({ four: true, teams: { r: 0, y: 0, b: 1, g: 1 }, seats: ['r','b','y','g'], pieces: [{t:'E',c:'r',x:14,y:2},{t:'p',c:'r',x:14,y:10,m:true},{t:'p',c:'y',x:14,y:11,m:true},{t:'p',c:'b',x:2,y:14},{t:'E',c:'b',x:3,y:14},{t:'E',c:'y',x:14,y:26},{t:'E',c:'g',x:26,y:14},{t:'p',c:'g',x:26,y:12}] });
    return g.reach(14, 10).map(m => m.tx + ',' + m.ty);`);
  t.ok(r.includes('15,10') && r.includes('13,10'), 'Pawn blocked by a teammate may step sideways');
  r = run(base + `const g = mk(K.concat([P(C.CH,'w',8,5), P('p','b',10,5), P('p','b',8,2)])); const a = sq(g, 8, 5);
    return { sideCap: a.includes('10,5'), backCap: a.includes('8,2') };`);
  t.eq(r.sideCap, false, 'Champion: sideways is move only, like the Lancer'); t.ok(r.backCap, 'Champion: may capture 3 squares straight back');
  r = run(base + `const h = mk(K.concat([P(C.GS,'w',8,5), P('p','b',2,13)])); h.move({ fx: 8, fy: 5, tx: 9, ty: 6 }); h.move({ skip: true, fx: 9, fy: 6 }); h.move({ fx: 2, fy: 13, tx: 2, ty: 12 });
    h.move({ fx: 9, fy: 6, tx: 10, ty: 7 }); return { pend: !!h.pend };`);
  t.ok(r.pend, 'Grand Sapper: offered walls again on the very next move (no cooldown)');
  // ---- Grand Sapper ward
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5), P('n','w',10,6), P('r','b',10,12), P('p','b',2,13)]));
    const st1 = g.move({ fx: 8, fy: 5, tx: 9, ty: 6 }); const opts = g.moves(9, 6).filter(m => m.ward).map(m => m.tx + ',' + m.ty);
    const w = g.move({ fx: 9, fy: 6, tx: 10, ty: 6, ward: true }); const second = !!g.pend && g.pend.second;
    g.move({ fx: 9, fy: 6, tx: 9, ty: 6, skip: true });                        // done
    const warded = g.at(10, 6).wd !== undefined;
    const caps = g.moves(10, 12).filter(m => m.tx === 10 && m.ty === 6).length;
    g.move({ fx: 10, fy: 12, tx: 10, ty: 6 });                                  // the rook tries to take the warded knight
    const rookAt = g.at(10, 7) ? 'stopped short' : g.at(10, 6) && g.at(10, 6).t === 'r' ? 'captured' : 'other';
    return { st1, opts, w, second, warded, caps, rookAt, knight: !!g.at(10, 6) && g.at(10, 6).t === 'n', ward: g.at(10, 6) && g.at(10, 6).wd };`);
  t.ok(r.st1 && r.w, 'Grand Sapper: moves, then wards a friend'); t.ok(r.opts.includes('9,6') && r.opts.includes('10,6'), 'Ward options: itself and friends in the 3x3');
  t.ok(r.second, 'Grand Sapper: a second action is offered after the first'); t.ok(r.warded, 'Ward is set on the piece');
  t.ok(r.knight, 'Ward: the warded Knight survives the capture attempt'); t.eq(r.rookAt, 'stopped short', 'Ward: the sliding attacker stops on the square before it');
  t.ok(r.ward === undefined, 'Ward: used up by the bump');
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5), P('n','w',10,6), P('r','b',3,12), P('p','b',2,13)]));
    g.move({ fx: 8, fy: 5, tx: 9, ty: 6 }); g.move({ fx: 9, fy: 6, tx: 10, ty: 6, ward: true }); g.move({ fx: 9, fy: 6, tx: 9, ty: 6, skip: true });
    const during = g.at(10, 6).wd !== undefined;                                 // black is to move: the ward is still up
    g.move({ fx: 3, fy: 12, tx: 3, ty: 11 });
    return { during, after: g.at(10, 6).wd === undefined, turn: g.turn };`);
  t.ok(r.during, 'Ward still stands during the enemy turn'); t.ok(r.after, 'Ward ends when its owner\'s next turn begins');
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5), P('p','w',9,7), P('u','b',9,9), P('p','b',2,13)]));
    g.move({ fx: 8, fy: 5, tx: 9, ty: 6 }); g.move({ fx: 9, fy: 6, tx: 9, ty: 7, ward: true }); g.move({ fx: 9, fy: 6, tx: 9, ty: 6, skip: true });
    const shot = g.moves(9, 9).find(m => m.shoot && m.tx === 9 && m.ty === 7); const ok = !!shot && g.move(shot);
    return { ok, alive: !!g.at(9, 7), ward: g.at(9, 7) && g.at(9, 7).wd, turn: g.turn };`);
  t.ok(r.ok && r.alive, 'Ward: a shot at a warded piece is wasted'); t.ok(r.ward === undefined && r.turn === 'w', 'Ward: used up, the shooter still spent its turn');
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5), P('p','w',9,7), P('p','b',2,13)]));
    g.move({ fx: 8, fy: 5, tx: 9, ty: 6 }); g.move({ fx: 9, fy: 6, tx: 9, ty: 6, ward: true }); const own = g.at(9, 6).wd !== undefined;
    const imp = g.moves(9, 6).filter(m => m.ward && g.at(m.tx, m.ty).t === 'E').length;
    return { own, imp };`);
  t.ok(r.own, 'Ward: the Sapper can ward itself'); t.eq(r.imp, 0, 'Ward: never offered on an Imperial');
  r = run(base + `const g = mk(K.concat([P(C.GS,'w',8,5)])); const a = sq(g, 8, 5), h = mk(K.concat([P('s','w',8,5)])), b = sq(h, 8, 5);
    return { st: ['9,5', '7,5', '8,6', '8,4'].every(x => a.includes(x)), plain: ['9,5', '8,6'].some(x => b.includes(x)) };`);
  t.ok(r.st, 'Grand Sapper: single orthogonal steps'); t.eq(r.plain, false, 'Plain Sapper: no single orthogonal steps');
  r = run(base + `const gr = mk(K.concat([P('R','w',8,5), P('p','b',10,6), P('p','b',8,8)])), a = sq(gr, 8, 5);
    const rr = mk(K.concat([P('r','w',8,5), P('E','w',8,6), P('X','w',9,1), P('p','b',10,6)])), b = sq(rr, 8, 5);
    const gb = mk(K.concat([P('B','w',8,5)])), c = sq(gb, 8, 5), bb = mk(K.concat([P('b','w',8,5), P('X','w',8,6)])), d = sq(bb, 8, 5);
    return { gcap: a.includes('10,6'), rcap: b.includes('10,6'), gb3: c.includes('8,8') && c.includes('11,5'), rb3: d.includes('8,8') };`);
  t.ok(r.gcap, 'Grand Rook: knight jumps capture'); t.eq(r.rcap, false, 'Retinue Rook: knight jumps only move');
  t.ok(r.gb3, 'Grand Bishop: straight slides go 3'); t.eq(r.rb3, false, 'Retinue Bishop: straight slides stay at 2');
};
