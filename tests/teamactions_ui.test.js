exports.name = 'team trait actions (UI): Tribute button and click flow, partner bonus move, panel status, notation, picker labels';
exports.run = async t => {
  const p = await t.open(), pg = p.pg;
  await pg.evaluate(() => { $('modeSel').value = 'fourplayer'; $('modeSel').dispatchEvent(new Event('change')); $('teamsChk').checked = true; $('teamsChk').dispatchEvent(new Event('change')); $('teamTraitChk').checked = true; $('hostBtn').click(); });
  await pg.waitForSelector('#addBotBtn:visible');
  const r = await pg.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), o = {};
    window.__teamIds = Object.keys(Engine.TRAITS).filter(id => Engine.TRAITS[id].team);
    Object.keys(Engine.TRAITS).forEach(id => { if (id !== 'tribute') Engine.TRAITS[id].team = false; });            // the pool is just Tribute, so the draft deals it
    const mk = () => { const h = {}; return { open: true, sent: [], on(e, f) { (h[e] = h[e] || []).push(f); }, send(m) { this.sent.push(m); }, close() {}, emit(e, d) { (h[e] || []).forEach(f => f(d)); } }; };
    lobbyBots.length = 0; const cs = [mk(), mk(), mk()]; window.__cs = cs; cs.forEach((c, i) => { acceptConn(c); c.emit('data', { type: 'hello', token: 'T' + i, name: 'P' + i }); }); await wait(250);
    startMulti(); await wait(60);
    teamVote('tribute'); cs.filter(c => game.teams[c.seat] === game.teams[mySeat]).forEach(c => c.emit('data', { type: 'tvote', id: 'tribute' }));
    cs.filter(c => game.teams[c.seat] !== game.teams[mySeat]).forEach(c => c.emit('data', { type: 'tvote', id: 'tribute' })); await wait(80);
    o.started = !draft && gs.tteam && gs.tteam[mySeat] === 'tribute'; o.myTurn = game.turn === mySeat;
    o.panel = $('teamTraitBar').textContent.includes('Tribute');
    o.btn = !$('tributeBtn').classList.contains('hidden');
    // the click flow: button, then one of my pawns, confirm
    window.askConfirm = async () => true; $('tributeBtn').click(); o.mode = tributeMode; o.status = $('hint').textContent.includes('Tribute');
    let pawn = null; for (let y = 0; y < game.h && !pawn; y++) for (let x = 0; x < game.w && !pawn; x++) { const q = game.at(x, y); if (q && q.c === mySeat && q.t === 'p') pawn = [x, y]; }
    const king = (() => { for (let y = 0; y < game.h; y++) for (let x = 0; x < game.w; x++) { const q = game.at(x, y); if (q && q.c === mySeat && q.t === 'k') return [x, y]; } })();
    await tributeClick(king[0], king[1]); o.kingRefused = game.at(king[0], king[1]) && game.at(king[0], king[1]).t === 'k' && game.turn === mySeat;
    await tributeClick(pawn[0], pawn[1]); await wait(60);
    o.gone = game.at(pawn[0], pawn[1]) === null; o.passed = game.turn !== mySeat; o.modeOff = !tributeMode; o.btnHidden = $('tributeBtn').classList.contains('hidden');
    o.sentTribute = cs.every(c => c.sent.some(m => m.type === 'mmove' && m.m && m.m.tt === 'tribute'));
    o.list = (() => { try { return mlText(game, game.history()[0]); } catch (e) { return 'ERR ' + e.message; } })();
    // the teammate gets two moves in a row (played here by the engine's own bot for every seat)
    const mate = cs.find(c => game.teams[c.seat] === game.teams[mySeat]); let guard = 0;
    while (game.turn !== mate.seat && guard++ < 6) { const m = Engine.botChoose(game, game.turn, 'easy'); const cn = cs.find(c => c.seat === game.turn); cn.emit('data', { type: 'tryMove', m }); }
    o.mateTurn = game.turn === mate.seat; o.bonus = game.ttInfo(mate.seat).bonus;
    const m1 = Engine.botChoose(game, mate.seat, 'easy'); mate.emit('data', { type: 'tryMove', m: m1 }); o.stillMate = game.turn === mate.seat;
    const m2 = Engine.botChoose(game, mate.seat, 'easy'); if (m2) mate.emit('data', { type: 'tryMove', m: m2 }); o.thenOn = game.turn !== mate.seat;
    // notation, picker labels, the friendly-fire confirm exemption
    const sq = (x, y) => sqName(x, y), E = [{ tt: 'switch', fx: 1, fy: 1, tx: 2, ty: 2 }, { tt: 'double', fx: 1, fy: 1, tx: 2, ty: 2 }, { tt: 'anchor', fx: 1, fy: 1, tx: 2, ty: 2 }, { tt: 'lcastle', fx: 1, fy: 1, tx: 2, ty: 2 }, { tt: 'tether', fx: 1, fy: 1, tx: 2, ty: 2, qx: 5, qy: 5, px: 4, py: 4 }, { tt: 'tribute', fx: 1, fy: 1, tx: 1, ty: 1 }];
    o.notes = E.map(e => ttText(e, sq));
    return o;
  });
  t.ok(r.started, 'the draft ends with the team trait in place'); t.ok(r.panel, 'the team trait panel names it'); t.ok(r.myTurn && r.btn, 'the Tribute button shows on your turn');
  t.ok(r.mode && r.status, 'it starts Tribute mode with a hint under the turn line'); t.ok(r.kingRefused, 'the king cannot be sacrificed');
  t.ok(r.gone && r.passed, 'a sacrificed pawn is removed and that is the move'); t.ok(r.modeOff && r.btnHidden, 'the button goes away again'); t.ok(r.sentTribute, 'every guest receives the Tribute move');
  t.ok(/tribute/.test(r.list), 'the move list names it'); t.ok(r.mateTurn && r.bonus && r.bonus.left === 2, 'the teammate has a bonus (two moves)'); t.ok(r.stillMate, 'and still moves after their first move'); t.ok(r.thenOn, 'then the turn moves on');
  t.eq(r.notes.length, 6, 'notation exists for every action'); t.ok(r.notes.every(x => x.length > 2), 'and none is empty');
  const fp = await pg.evaluate(() => {              // a long castle needs a confirming second click (it is once per game)
    let x = -1, y = -1, rook = null; for (let yy = 0; yy < game.h && !rook; yy++) for (let xx = 0; xx < game.w && !rook; xx++) { const q = game.at(xx, yy); if (q && q.t === 'r') rook = [xx, yy, q.c]; }
    const k = (() => { for (let yy = 0; yy < game.h; yy++) for (let xx = 0; xx < game.w; xx++) { const q = game.at(xx, yy); if (q && q.c === mySeat && q.t === 'k') return [xx, yy]; } })();
    sel = { x: k[0], y: k[1] }; pendingFriendly = null; const cand = [{ tt: 'lcastle', tx: rook[0], ty: rook[1] }];
    const first = friendlyPending(rook[0], rook[1], cand), second = friendlyPending(rook[0], rook[1], cand), norm = friendlyPending(rook[0], rook[1], [{ tt: 'anchor' }]);
    sel = null; pendingFriendly = null; return { first, second, norm: rook[2] !== mySeat ? norm : null };
  });
  t.ok(fp.first === true && fp.second === false, 'a long castle waits for a second click, then goes ahead'); t.ok(fp.norm === false || fp.norm === null, 'other actions do not ask');
  const pk = await pg.evaluate(() => { const c = [{ tx: 3, ty: 3, fx: 1, fy: 1 }, { tx: 3, ty: 3, fx: 1, fy: 1, tt: 'tether', qx: 5, qy: 5, px: 4, py: 4 }]; showPromo(c); return [...$('promo').querySelectorAll('button')].map(b => b.textContent); });
  t.ok(pk.some(x => /Step \+ pull partner king/.test(x)) && pk.some(x => x === 'Move'), 'the picker offers the plain step and the pull');
  // a real click-through on a custom position: select the rook, click the partner's knight (Switcheroo), then the Anchor jump, through clickMulti
  const cl = await pg.evaluate(async () => {
    window.__teamIds.forEach(id => { Engine.TRAITS[id].team = true; });          // (the draft is over: bring the other team traits back)
    const wait = ms => new Promise(r => setTimeout(r, ms)), o = {};
    const INV = { r: (x, y) => [x, y], y: (x, y) => [x - 8, y], b: (x, y) => [15 - x, 9 - y], g: (x, y) => [7 - x, 9 - y] };
    const mkGame = (pcs, tt) => { const armies = { r: [], b: [], y: [], g: [] }; pcs.forEach(([c, x, y, ty]) => { const [u, r] = INV[c](x, y); armies[c].push({ u, r, t: ty }); });
      return Engine.create(Object.assign({}, Engine.FOUR, { seats: ['r', 'b', 'y', 'g'], dead: [], teams: { r: 0, y: 0, b: 1, g: 1 }, board: 'wide', height: 10, armies, tteam: tt })); };
    const K = [['r', 0, 0, 'k'], ['y', 8, 0, 'k'], ['b', 15, 9, 'k'], ['g', 7, 9, 'k']];
    const sw = pcs => { sel = null; pendingFriendly = null; game = mkGame(pcs.concat(K), { r: pcs.tt, y: pcs.tt, b: pcs.tt, g: pcs.tt }); mySeat = 'r'; render(); };
    let a = [['r', 3, 1, 'r'], ['y', 3, 5, 'n']]; a.tt = 'switcheroo'; sw(a);
    clickMulti(3, 1); o.selected = !!sel; o.hasTarget = selMoves().some(m => m.tt === 'switch' && m.tx === 3 && m.ty === 5);
    clickMulti(3, 5); await wait(60); o.swapped = game.at(3, 5).c === 'r' && game.at(3, 5).t === 'r' && game.at(3, 1).c === 'y' && game.at(3, 1).t === 'n'; o.turnMoved = game.turn !== 'r';
    o.listed = (() => { try { return mlText(game, game.history()[0]); } catch (e) { return 'ERR'; } })();
    let b = [['r', 3, 1, 'n'], ['y', 5, 1, 'r']]; b.tt = 'anchor'; sw(b);
    clickMulti(3, 1); clickMulti(4, 1); await wait(60); o.anchored = game.at(4, 1) && game.at(4, 1).t === 'n' && game.at(3, 1) === null;
    let c = [['r', 0, 0, 'k'], ['y', 13, 0, 'r']].filter(q => q[3] !== 'k' || q[0] !== 'r'); c.tt = 'crownLink'; sw(c);
    clickMulti(0, 0); clickMulti(13, 0); o.firstClickWaits = game.at(13, 0).t === 'r' && game.turn === 'r'; clickMulti(13, 0); await wait(60);
    o.castled = game.at(13, 0).t === 'k' && game.at(0, 0).t === 'r' && game.turn !== 'r';
    return o;
  });
  t.ok(cl.selected && cl.hasTarget, 'selecting the rook shows the partner knight as a Switcheroo target'); t.ok(cl.swapped && cl.turnMoved, 'clicking the partner\'s knight swaps the two and ends the move');
  t.ok(/switch/.test(cl.listed), 'the move list says switch'); t.ok(cl.anchored, 'an Anchor jump works through clicks'); t.ok(cl.firstClickWaits && cl.castled, 'long castle: the first click waits, the second castles');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
