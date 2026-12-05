exports.name = 'team choice: host picks / players pick / random, caps, lock, guest team buttons';
exports.run = async t => {
  const p = await t.open(), pg = p.pg;
  await pg.evaluate(() => { $('modeSel').value = 'fourcrazy'; $('modeSel').dispatchEvent(new Event('change')); $('teamsChk').checked = true; $('teamsChk').dispatchEvent(new Event('change')); $('hostBtn').click(); });
  await pg.waitForSelector('#addBotBtn:visible');
  const r = await pg.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), o = {};
    const mk = () => { const h = {}; return { open: true, sent: [], on(e, f) { (h[e] = h[e] || []).push(f); }, send(m) { this.sent.push(m); }, close() { this.closed = true; }, emit(e, d) { (h[e] || []).forEach(f => f(d)); } }; };
    lobbyBots.length = 0; const cs = [mk(), mk(), mk()];
    cs.forEach((c, i) => { acceptConn(c); c.emit('data', { type: 'hello', token: 'T' + i, name: 'P' + i }); }); await wait(250);
    o.on = teamsOn(); o.mode0 = teamMode; o.split0 = conns.map(c => c.team).concat(hostTeam).sort().join('');   // 4 players, 2 each
    const last = () => { const m = cs[0].sent.filter(x => x.type === 'mwait' || x.type === 'mroom'); return m[m.length - 1]; };
    // 1. "host picks": a guest click does nothing, and the guest is told so
    const g = conns[0], other = 1 - g.team; cs[0].emit('data', { type: 'pickteam', team: other }); o.hostModeIgnored = g.team !== other;
    o.tmHost = last().pick.tm.how;
    // 2. "players pick": moves when there is room, refused when the team is full
    teamMode = 'free'; renderRoster(); await wait(20);
    const cnt = () => { const a = [0, 0]; lobbyPlayers().forEach(q => a[normTeam(q.team)]++); return a; };
    const mine = g.team, full = [0, 1].find(tm => cnt()[tm] >= 2), room = [0, 1].find(tm => cnt()[tm] < 2);
    o.cnt0 = cnt();
    cs[0].emit('data', { type: 'pickteam', team: full === mine ? 1 - mine : full }); o.fullRefused = cnt().every(n => n === 2);
    // open a place: move a guest of the other team away by the host, then the first guest may move in
    const mover = lobbyPlayers().find(q => q !== g && normTeam(q.team) !== normTeam(g.team)); mover.team = normTeam(g.team); renderRoster();
    o.cnt1 = cnt(); // g's team now 3, other team 1
    cs[0].emit('data', { type: 'pickteam', team: 1 - normTeam(g.team) }); o.movedWhenRoom = true;
    o.cnt2 = cnt();
    o.sideChanged = normTeam(g.team) !== mine;
    o.tmFree = last().pick.tm; 
    // 3. lock
    teamLock = true; renderRoster(); const before = g.team; cs[0].emit('data', { type: 'pickteam', team: 1 - normTeam(g.team) }); o.lockHolds = g.team === before; o.lockedFlag = last().pick.tm.locked;
    teamLock = false;
    // 4. random shuffles everybody evenly, never over the cap
    teamMode = 'random'; const seen = new Set(); for (let i = 0; i < 12; i++) { shuffleTeams(); const c = cnt(); o.evenAlways = (o.evenAlways === undefined ? true : o.evenAlways) && c[0] === 2 && c[1] === 2; seen.add(lobbyPlayers().map(q => normTeam(q.team)).join('')); }
    o.variety = seen.size > 1;
    // 5. a bad payload is ignored
    teamMode = 'free'; const b4 = cnt(); cs[0].emit('data', { type: 'pickteam', team: 'x' }); cs[0].emit('data', { type: 'pickteam', team: 7 }); cs[0].emit('data', { type: 'pickteam', team: -1 }); o.badIgnored = JSON.stringify(cnt()) === JSON.stringify(b4);
    // 6. the roster draws the host's team menu and the guest's pick row draws buttons
    o.hostMenu = !!document.querySelector('#teamHow select');
    drawSeatPick(last().pick); o.guestBtns = document.querySelectorAll('#seatPick .tmBtn').length;
    return o;
  });
  t.ok(r.on, 'teams are on for the test'); t.eq(r.mode0, 'host', 'default: the host picks the teams'); t.eq(r.split0, '0011', '4 players start 2 + 2');
  t.ok(r.hostModeIgnored, '"host picks": a guest click is ignored'); t.eq(r.tmHost, 'host', 'guests are told who picks the teams');
  t.ok(r.fullRefused, 'a full team refuses a new player'); t.eq(r.cnt0, [2, 2], 'teams are full at the start of the test');
  t.eq(r.cnt1.slice().sort(), [1, 3], 'the host can overfill by hand (start stays blocked until it is fixed)');
  t.eq(r.cnt2, [2, 2], 'a guest may move into a team that has room (back to 2 + 2)'); t.ok(r.sideChanged, 'the guest really changed side');
  t.ok(r.lockHolds && r.lockedFlag, 'Lock teams stops guests and tells them');
  t.ok(r.evenAlways, 'random always deals 2 + 2'); t.ok(r.variety, 'random is not always the same split');
  t.ok(r.badIgnored, 'junk team numbers are ignored'); t.ok(r.hostMenu, 'the host sees the team menu'); t.eq(r.guestBtns, 2, 'a guest sees one button per team');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
