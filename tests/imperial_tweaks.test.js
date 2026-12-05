// Imperial: Lancer facing + seat rotation, Raider seat rotation, Jester borrowing Imperial moves, Prince/Princess pawn immunity
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'imperial tweaks: Lancer facing, Raider/Lancer seat rotation, Jester + Imperial, Prince/Princess immunity';
exports.run = async t => {
  const root = path.join(__dirname, '..'), ctx = vm.createContext({ console, Math, Date, JSON }); ctx.globalThis = ctx;
  for (const f of ['engine.js', 'imperial.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  const run = code => JSON.parse(vm.runInContext('JSON.stringify((() => {' + code + '})())', ctx));
  const base = `const mk = (o, pcs) => Imperial.create(Object.assign({ pieces: pcs }, o));
    const P = (t, c, x, y, extra) => Object.assign({ t, c, x, y, m: true, o: false }, extra || {});
    const rel = (g, x, y) => g.reach(x, y).filter(m => !m.shoot).map(m => [m.tx - x, m.ty - y].join(',')).sort();`;

  // ---- 2-player: Lancer starts facing forward; stepping sideways turns it; the new facing changes its thrust
  let r = run(base + `
    const g = mk({}, [P('E','w',8,0), P('E','b',8,15), P('j','w',8,6), P('p','b',10,6), P('p','b',8,9)]);
    const before = g.reach(8, 6).filter(m => m.shoot).map(m => m.tx + ',' + m.ty).sort();
    const ok = g.move({ fx: 8, fy: 6, tx: 9, ty: 6 });          // white steps its Lancer sideways (+x)
    return { before, ok, face: g.facings().find(f => f.x === 9 && f.y === 6) };`);
  t.eq(r.before, ['8,9'], 'Lancer thrusts straight ahead at the start');
  t.ok(r.ok, 'Lancer sidestep is legal');
  t.eq([r.face.fx, r.face.fy], [1, 0], 'sidestep +x turns the Lancer to face +x');

  r = run(base + `
    const g = mk({}, [P('E','w',8,0), P('E','b',8,15), P('j','w',9,6,{ face: [1,0] }), P('p','b',11,6), P('p','b',9,9)]);
    return g.reach(9, 6).filter(m => m.shoot).map(m => m.tx + ',' + m.ty).sort();`);
  t.eq(r, ['11,6'], 'a Lancer facing +x thrusts along x, no longer up the board');

  r = run(base + `
    const g = mk({}, [P('E','w',8,0), P('E','b',8,15), P('j','w',8,6), P('p','b',8,12)]);
    g.move({ fx: 8, fy: 6, tx: 9, ty: 8 });                    // forward-diagonal-ish step (1,2): must not turn it
    return g.facings().find(f => f.x === 9 && f.y === 8);`);
  t.eq([r.fx, r.fy], [0, 1], 'a diagonal step keeps the facing');

  // ---- 4-player: Lancer sideways and Raider long axis follow the seat (blue sits on the left and faces +x)
  const fourMoves = (type, seat, x, y) => run(base + `
    const g = mk({ four: true }, [P('E','${seat}',${x},${y}), P('${type}','${seat}',${x},${y})].slice(1));
    return rel(g, ${x}, ${y});`);
  const rr = fourMoves('d', 'r', 14, 8), rb = fourMoves('d', 'b', 8, 14), ry = fourMoves('d', 'y', 14, 20), rg = fourMoves('d', 'g', 20, 14);
  const rotate = (list, f) => list.map(s => f(...s.split(',').map(Number)).join(',')).sort();
  t.eq(rotate(rr, (a, b) => [b, -a]), rb.slice().sort(), 'Raider: blue seat is red rotated a quarter turn (long axis across its own board)');
  t.eq(rotate(rr, (a, b) => [-a, -b]), ry.slice().sort(), 'Raider: yellow seat is red turned round');
  t.eq(rotate(rr, (a, b) => [-b, a]), rg.slice().sort(), 'Raider: green seat is red rotated the other way');
  const lr = fourMoves('j', 'r', 14, 8), lb = fourMoves('j', 'b', 8, 14);
  t.eq(rotate(lr, (a, b) => [b, -a]), lb.slice().sort(), 'Lancer: blue seat is red rotated (sideways steps stay sideways)');

  // ---- GRAND Jester next to an Imperial borrows its moves from the Imperial's square, onto opposite-colour squares only
  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('X','w',8,0), P('E','b',15,13), P('\u05d5','w',3,3)]);   // Jester (3,3) sits diagonally off the white Emperor (2,2); the Empress lives, so his reach is 16
    const mv = g.reach(3, 3).filter(m => !m.shoot), col = (x, y) => (x + y) & 1;
    const wrongColour = mv.filter(m => col(m.tx, m.ty) === col(3, 3) && Math.abs(m.tx - 3) + Math.abs(m.ty - 3) > 4).length;   // beyond its own 5x5 hops
    const farLine = mv.some(m => m.tx === 2 && m.ty === 7);   // up the Emperor's file, 5 from the Emperor (an odd-parity square for the Jester)
    const capped = !mv.some(m => m.tx === 2 && m.ty === 9);   // 7 up his file: parity is fine but past the cap
    const tooFar = mv.some(m => Math.max(Math.abs(m.tx - 2), Math.abs(m.ty - 2)) > 5 && !(Math.abs(m.tx - 3) <= 2 && Math.abs(m.ty - 3) <= 2));
    return { n: mv.length, wrongColour, farLine, tooFar, capped };`);
  t.eq(r.wrongColour, 0, 'Jester: Imperial-borrowed moves only land on the opposite colour');
  t.ok(r.farLine, 'Jester: reaches along the Emperor\'s own file, played from the Emperor\'s square');
  t.eq(r.tooFar, false, 'Jester: Imperial-borrowed reach is capped');
  t.ok(r.capped, 'Jester: a square 7 up the Emperor\'s file is out of reach even with his full 16');

  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('E','b',15,13), P('\u05d5','w',3,3)]);
    const a = g.reach(3, 3).length;
    const g2 = mk({}, [P('E','w',10,2), P('E','b',15,13), P('\u05d5','w',3,3)]);   // no Imperial beside it: just its own hops
    return { a, b: g2.reach(3, 3).length };`);
  t.ok(r.a > r.b, 'Jester gains moves only when an Imperial is beside it');

  // ---- Prince and Princess can't be taken by pawn-family pieces; an ordinary Rook still can
  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('E','b',15,13), P('p','w',8,5), P('v','w',10,5), P('y','b',9,6), P('z','b',7,6), P('r','w',8,0)]);
    const cap = (x, y) => g.reach(x, y).filter(m => m.tx === 9 && m.ty === 6 || m.tx === 7 && m.ty === 6).map(m => m.tx + ',' + m.ty);
    return { pawn: cap(8, 5), pike: cap(10, 5) };`);
  t.eq(r.pawn, [], 'a Pawn cannot capture the Prince or Princess');
  t.eq(r.pike, [], 'a Pikeman cannot capture the Prince or Princess');
  // ---- Lancer buffs: retreats, walks straight ahead (move only), thrust can't be blocked
  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('E','b',15,13), P('j','w',8,6), P('p','w',8,7), P('p','b',8,9), P('p','b',8,4)]);   // own pawn right in front, enemy pawns 3 ahead and 2 behind
    const all = g.reach(8, 6);
    return { thrustOverShield: all.some(m => m.shoot && m.tx === 8 && m.ty === 9), retreat: all.some(m => !m.shoot && m.tx === 8 && m.ty === 5), backCapture: all.some(m => m.tx === 8 && m.ty === 4) };`);
  t.ok(r.thrustOverShield, 'Lancer: the thrust reaches past a piece standing in front of it');
  t.ok(r.retreat, 'Lancer: can retreat onto an empty square behind it');
  t.ok(r.backCapture, 'Lancer: can still capture behind');
  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('E','b',15,13), P('j','w',8,6), P('p','b',8,9)]);
    const all = g.reach(8, 6).filter(m => !m.shoot).map(m => m.tx + ',' + m.ty);
    return { walk: ['8,7','8,8'].every(k => all.includes(k)), noCaptureByWalk: !all.includes('8,9') };`);
  t.ok(r.walk, 'Lancer: walks straight ahead');
  t.ok(r.noCaptureByWalk, 'Lancer: a capture straight ahead is the thrust only (no duplicate move)');

  // ---- Raider: captures along its whole 5-square slide
  r = run(base + `
    const g = mk({}, [P('E','w',2,2), P('E','b',15,13), P('d','w',4,6), P('p','b',9,6)]);
    return g.reach(4, 6).some(m => m.tx === 9 && m.ty === 6);`);
  t.ok(r, 'Raider: captures at the 5th square sideways');

  // ---- Prince / Princess cover each other (Archer reaches 2 squares; rooks come along a clear rank/file)
  const pp = `const hit = (g, from, to) => g.reach(from[0], from[1]).some(m => m.tx === to[0] && m.ty === to[1]);
    const E2 = [P('E','w',2,2), P('E','b',15,13)];`;
  r = run(base + pp + `
    const near = mk({}, E2.concat([P('y','b',9,8), P('z','b',10,8), P('r','w',4,8), P('u','w',9,6)]));
    const close = mk({}, E2.concat([P('y','b',9,8), P('z','b',10,8), P('r','w',9,5)]));
    const lone = mk({}, E2.concat([P('y','b',9,8), P('r','w',4,8), P('u','w',9,6)]));
    return { farRook: hit(near, [4, 8], [9, 8]), closeRook: hit(close, [9, 5], [9, 8]), archerShot: hit(near, [9, 6], [9, 8]),
             loneFarRook: hit(lone, [4, 8], [9, 8]), loneArcher: hit(lone, [9, 6], [9, 8]) };`);
  t.eq(r.farRook, false, 'Prince: a capture from 5 away fails while the Princess is near');
  t.eq(r.closeRook, true, 'Prince: a close capture (3 away) still works');
  t.eq(r.archerShot, false, 'Prince: shots can not hit him while the Princess is near');
  t.eq(r.loneFarRook, true, 'Prince: without the Princess the same far rook takes him');
  t.eq(r.loneArcher, true, 'Prince: without the Princess an Archer shoots him');
  r = run(base + pp + `
    const g = mk({}, E2.concat([P('y','b',9,8), P('z','b',10,8), P('r','w',10,12), P('u','w',10,6)]));
    const lone = mk({}, E2.concat([P('z','b',10,8), P('r','w',10,12)]));
    return { rook: hit(g, [10, 12], [10, 8]), arch: hit(g, [10, 6], [10, 8]), loneRook: hit(lone, [10, 12], [10, 8]) };`);
  t.eq(r.rook, false, 'Princess: a normal capture fails while the Prince is near');
  t.eq(r.arch, true, 'Princess: she can still be shot');
  t.eq(r.loneRook, true, 'Princess: without the Prince she can be taken');

  // ---- 4-player promotion depth
  r = run(`const g = Imperial.create({ four: true }); return [g.inPromo(14, 19, 'r'), g.inPromo(14, 20, 'r'), g.inPromo(20, 14, 'b'), g.inPromo(19, 14, 'b')];`);
  t.eq(r, [false, true, true, false], '4-player: the promotion zone starts on rank 20');
};
