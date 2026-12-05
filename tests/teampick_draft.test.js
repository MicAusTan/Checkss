exports.name = 'team trait pick: cards per team, partner votes, agreement, timeout, bots, reconnect, guest screen, reveal';
exports.run = async t => {
  const MK = `const wait = ms => new Promise(r => setTimeout(r, ms)); const mk = () => { const h = {}; return { open: true, sent: [], on(e, f) { (h[e] = h[e] || []).push(f); }, send(m) { this.sent.push(m); }, close() {}, emit(e, d) { (h[e] || []).forEach(f => f(d)); } }; };`;
  // a host room with 4 people (host + 3 mock guests), teams on, team trait on; returns after the game started and the team draft began
  const room = async (opts = {}) => {
    const p = await t.open(), pg = p.pg;
    await pg.evaluate(() => { $('modeSel').value = 'fourcrazy'; $('modeSel').dispatchEvent(new Event('change')); $('teamsChk').checked = true; $('teamsChk').dispatchEvent(new Event('change')); $('teamTraitChk').checked = true; $('hostBtn').click(); });
    await pg.waitForSelector('#addBotBtn:visible');
    await pg.evaluate(async ([MK, bots]) => {
      eval(MK + ';window.__wait = wait; window.__mk = mk;'); lobbyBots.length = 0; window.__cs = [];
      const humans = 3 - bots; for (let i = 0; i < humans; i++) { const c = __mk(); __cs.push(c); acceptConn(c); c.emit('data', { type: 'hello', token: 'T' + i, name: 'P' + i }); }
      await __wait(250); if (bots === 2) conns.forEach(c => { c.team = 0; });      // the host and the guest are one team, the two bots the other
      for (let i = 0; i < bots; i++) lobbyBots.push({ level: 'easy', team: bots === 2 ? 1 : i % 2, pref: null });
      renderRoster(); startMulti(); await __wait(100);
    }, [MK, opts.bots || 0]);
    return { pg, p };
  };

  // ---- 1. four humans: cards, private partner votes, agreement, the other team still deciding ----
  let { pg, p } = await room();
  const a = await pg.evaluate(async () => {
    const o = {}, cs = __cs; o.kind = draft && draft.kind; o.visible = !$('draftBox').classList.contains('hidden'); o.cards = $('draftBox').querySelectorAll('.dcard').length;
    const bySeat = {}; cs.forEach(c => { const m = c.sent.find(x => x.type === 'draft'); bySeat[c.seat] = m; }); o.gotDraft = cs.every(c => bySeat[c.seat] && bySeat[c.seat].kind === 'team' && bySeat[c.seat].offers.length === 3 && bySeat[c.seat].ms > 0);
    o.allTeamTraits = cs.every(c => bySeat[c.seat].offers.every(id => Engine.TRAITS[id].team)); o.distinct = cs.every(c => new Set(bySeat[c.seat].offers).size === 3);
    const mate = cs.find(c => game.teams[c.seat] === game.teams[mySeat]), foes = cs.filter(c => game.teams[c.seat] !== game.teams[mySeat]);
    o.sameCardsForPartners = JSON.stringify(bySeat[mate.seat].offers) === JSON.stringify(draft.mine);
    const A = draft.mine[0], B = draft.mine[1];
    teamVote(A); await __wait(30); o.mateSawHost = mate.sent.some(x => x.type === 'tvoted' && x.seat === mySeat && x.id === A); o.foesSaw = foes.some(c => c.sent.some(x => x.type === 'tvoted'));
    mate.emit('data', { type: 'tvote', id: B }); await __wait(30); o.disagree = !draft.tres[game.teams[mySeat]]; o.hostSawMate = draft.mates[mate.seat] === B;
    o.markers = $('draftBox').textContent.includes('You') && $('draftBox').textContent.toLowerCase().includes('waiting for');
    mate.emit('data', { type: 'tvote', id: 'flanker' }); o.badCardIgnored = draft.votes[mate.seat] === B;                       // not one of the offered cards
    mate.emit('data', { type: 'tvote', id: A }); await __wait(30);
    o.agreed = draft.tres[game.teams[mySeat]] === A; o.mateTold = mate.sent.some(x => x.type === 'tdone' && x.id === A); o.foesNotTold = !foes.some(c => c.sent.some(x => x.type === 'tdone'));
    o.stillOn = !!draft && draft.kind === 'team'; o.lockedShown = $('draftBox').textContent.includes('Waiting for the other team');
    const draftFoe = foes[0]; o.foeVoteCannotMove = (draftFoe.emit('data', { type: 'tvote', id: B }), draft.votes[draftFoe.seat] === undefined || draft.offers[draftFoe.seat].includes(B));
    const foeCard = draft.offers[foes[0].seat][0]; foes.forEach(c => c.emit('data', { type: 'tvote', id: foeCard })); await __wait(60);
    o.started = !draft; o.tteam = gs.tteam; o.ownTeamHas = gs.tteam[mySeat] === A && gs.tteam[mate.seat] === A; o.foeTeamHas = foes.every(c => gs.tteam[c.seat] === foeCard);
    o.sentTraits = cs.every(c => c.sent.some(x => x.type === 'traits' && x.gs && x.gs.tteam && Object.keys(x.gs.tteam).length === 4));
    o.chat = [...document.querySelectorAll('#chat *')].some(e => /team's trait/i.test(e.textContent)) || /team's trait/i.test(document.body.innerText);
    o.bar = !$('teamTraitBar').classList.contains('hidden') && $('teamTraitBar').textContent.includes(Engine.TRAITS[A].name);
    return o;
  });
  t.eq(a.kind, 'team', 'the first draft is the team trait'); t.ok(a.visible && a.cards === 3, 'the host sees three cards'); t.ok(a.gotDraft, 'every guest is dealt 3 cards and the time limit');
  t.ok(a.allTeamTraits && a.distinct, 'the cards are three different team traits'); t.ok(a.sameCardsForPartners, 'partners are dealt the same three cards');
  t.ok(a.mateSawHost, 'a partner sees your vote'); t.ok(!a.foesSaw, 'the other team never sees it'); t.ok(a.disagree && a.hostSawMate, 'different votes do not lock the pick');
  t.ok(a.markers, 'the screen shows your vote and who it waits for'); t.ok(a.badCardIgnored, 'a vote for a card you were not dealt is ignored');
  t.ok(a.agreed, 'the same card from both partners locks it'); t.ok(a.mateTold && a.foesNotTold, 'only that team is told'); t.ok(a.stillOn && a.lockedShown, 'the draft goes on while the other team decides');
  t.ok(a.started, 'the game starts when every team has agreed'); t.ok(a.ownTeamHas && a.foeTeamHas, 'each team gets its own card on both seats'); t.ok(a.sentTraits, 'every guest receives all four seats\' team traits in the settings');
  t.ok(a.chat, 'the player is told their team trait in chat'); t.ok(a.bar, 'and it sits in the team trait panel');
  const rec = await pg.evaluate(() => { const r = buildRecord(), g2 = buildGameFromRecord(r); return { tteam: r.gs.tteam, same: JSON.stringify(r.gs.tteam) === JSON.stringify(gs.tteam), turn: g2.turn === game.turn }; });
  t.ok(rec.same && rec.turn, 'the saved record carries the team traits and rebuilds the game'); t.eq(p.errs, [], 'no errors (1)'); await p.close();

  // ---- 2. time runs out: most votes wins, a lone vote counts, nobody voting is random ----
  ({ pg, p } = await room());
  const b = await pg.evaluate(async () => {
    const o = {}, cs = __cs, mate = cs.find(c => game.teams[c.seat] === game.teams[mySeat]), foes = cs.filter(c => game.teams[c.seat] !== game.teams[mySeat]);
    const A = draft.mine[2]; teamVote(A);                                           // only the host votes; their partner stays silent
    clearTimeout(draft.timer); teamCheck(true); await __wait(50);
    o.lone = !draft && gs.tteam[mySeat] === A && gs.tteam[mate.seat] === A;          // (both foes did not vote: random card, still one per team)
    o.foesSame = foes.length === 2 && gs.tteam[foes[0].seat] === gs.tteam[foes[1].seat] && Engine.TRAITS[gs.tteam[foes[0].seat]].team;
    return o;
  });
  t.ok(b.lone, 'when time is up a lone vote decides'); t.ok(b.foesSame, 'a team that never votes gets one random card for both partners'); t.eq(p.errs, [], 'no errors (2)'); await p.close();

  // ---- 3. the real timer ----
  ({ pg, p } = await room({ }));  await p.close();
  p = await t.open(); pg = p.pg;
  await pg.evaluate(() => { TEAM_PICK_MS = 250; $('modeSel').value = 'fourcrazy'; $('modeSel').dispatchEvent(new Event('change')); $('teamsChk').checked = true; $('teamsChk').dispatchEvent(new Event('change')); $('teamTraitChk').checked = true; $('hostBtn').click(); });
  await pg.waitForSelector('#addBotBtn:visible');
  const c = await pg.evaluate(async ([MK]) => { eval(MK + ';window.__wait = wait; window.__mk = mk;'); const g = __mk(); acceptConn(g); g.emit('data', { type: 'hello', token: 'X', name: 'P' }); await __wait(250); lobbyBots.length = 0; renderRoster(); startMulti(); await __wait(20);
    const before = !!draft && draft.kind === 'team'; await __wait(500); return { before, after: !draft, done: !!gs.tteam && Object.keys(gs.tteam).length >= 2 }; }, [MK]);
  t.ok(c.before && c.after && c.done, 'the timer ends the pick by itself'); t.eq(p.errs, [], 'no errors (3)'); await p.close();

  // ---- 4. a team of two bots is settled at once; the human team still picks ----
  ({ pg, p } = await room({ bots: 2 }));
  const d = await pg.evaluate(async () => {
    const o = {}, bt = [...new Set(game.seats.filter(s => bots[s]).map(s => game.teams[s]))]; o.botsTeam = bt.length === 1 && !!draft.tres[bt[0]]; o.humansOpen = !draft.tres[game.teams[mySeat]];
    const A = draft.mine[0]; teamVote(A); const mate = __cs.find(c => game.teams[c.seat] === game.teams[mySeat]); mate.emit('data', { type: 'tvote', id: A }); await __wait(60); o.started = !draft && Object.keys(gs.tteam).length === 4; return o; });
  t.ok(d.botsTeam && d.humansOpen, 'a bots-only team is settled immediately'); t.ok(d.started, 'the human team agreeing starts the game'); t.eq(p.errs, [], 'no errors (4)'); await p.close();

  // ---- 5. reconnect: the draft state comes back with your vote, your partner\'s and the time left ----
  ({ pg, p } = await room());
  const e = await pg.evaluate(async () => {
    const o = {}, mate = __cs.find(c => game.teams[c.seat] === game.teams[mySeat]), A = draft.mine[0];
    teamVote(A); mate.emit('data', { type: 'tvote', id: draft.offers[mate.seat][1] }); await __wait(30);
    const f = draftFor(mate.seat); o.f = f && { kind: f.kind, vote: f.vote, mates: f.mates, left: f.left > 0, offers: f.offers.length, picked: f.picked };
    o.hostId = mySeat; o.mateVote = draft.offers[mate.seat][1]; return o; });
  t.eq(e.f.kind, 'team', 'the resume data says it is the team draft'); t.eq(e.f.vote, e.mateVote, 'it carries the player\'s own vote'); t.eq(Object.keys(e.f.mates), [e.hostId], 'and their partner\'s vote (only that)');
  t.ok(e.f.left && e.f.offers === 3 && e.f.picked === null, 'with the time left and the 3 cards'); t.eq(p.errs, [], 'no errors (5)'); await p.close();

  // ---- 6. a guest's screen ----
  p = await t.open(); pg = p.pg;
  const g = await pg.evaluate(async ([MK]) => {
    eval(MK + ';window.__wait = wait;'); const o = {}, sent = []; window.send = m => sent.push(m); isHost = false;
    const base = { teams: true, teamTrait: true, board: 'cross', height: 10 };
    handleMessage({ type: 'minit', mode: 'fourcrazy', seat: 'y', seats: ['r', 'b', 'y', 'g'], gs: base, info: {} }); await __wait(30);
    o.waiting = !!draft && draft.kind === 'team' && !draft.mine && /Waiting for the host/.test($('draftBox').textContent);
    handleMessage({ type: 'draft', kind: 'team', offers: ['avengerPact', 'relayPawns', 'openRanks'], ms: 30000 }); await __wait(30);
    o.cards = $('draftBox').querySelectorAll('.dcard').length; o.timer = /s left/.test($('draftBox').textContent);
    $('draftBox').querySelectorAll('.dcard')[1].click(); o.sentVote = sent.some(m => m.type === 'tvote' && m.id === 'relayPawns'); o.mine = draft.vote === 'relayPawns';
    handleMessage({ type: 'tvoted', seat: 'r', id: 'openRanks' }); o.mateShown = draft.mates.r === 'openRanks' && /Red/.test($('draftBox').textContent);
    handleMessage({ type: 'tvoted', seat: 'b', id: 'openRanks' }); o.foeVoteIgnored = draft.mates.b === undefined;            // an opponent's seat is never accepted
    handleMessage({ type: 'tdone', id: 'relayPawns' }); o.locked = draft.final === 'relayPawns' && /Your team chose Relay Pawns/.test($('draftBox').textContent);
    const gs2 = Object.assign({}, base, { tteam: { r: 'relayPawns', y: 'relayPawns', b: 'avengerPact', g: 'avengerPact' } });
    handleMessage({ type: 'traits', mode: 'fourcrazy', seats: ['r', 'b', 'y', 'g'], gs: gs2, traits: null, classes: null }); await __wait(30);
    o.over = !draft && gs.tteam && gs.tteam.y === 'relayPawns'; o.bar = !$('teamTraitBar').classList.contains('hidden') && /Relay Pawns/.test($('teamTraitBar').textContent) && !/Avenger/.test($('teamTraitBar').textContent);
    return o; }, [MK]);
  t.ok(g.waiting, 'a guest waits for the host to deal'); t.eq(g.cards, 3, 'then sees three cards'); t.ok(g.timer, 'with a countdown'); t.ok(g.sentVote && g.mine, 'clicking a card sends the vote');
  t.ok(g.mateShown, 'the partner\'s vote shows by name'); t.ok(g.foeVoteIgnored, 'a vote from an opponent\'s seat is ignored'); t.ok(g.locked, 'the host\'s verdict locks the card'); t.ok(g.over && g.bar, 'the game starts and only their own team\'s trait is shown');
  t.eq(p.errs, [], 'no errors (6)'); await p.close();
};
