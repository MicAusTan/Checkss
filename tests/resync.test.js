// Two-player games re-check themselves: the guest reports its move count every few seconds, and the host re-sends the whole game when the counts differ (or a move does not fit).
exports.name = 'normal chess: the guest\u2019s move count is rechecked and a drifted game is refreshed from the host';
exports.run = async t => {
  const p = await t.open(), pg = p.pg;
  await pg.evaluate(() => { $('modeSel').value = 'standard'; $('modeSel').dispatchEvent(new Event('change')); $('hostBtn').click(); }); await pg.waitForTimeout(500);
  await pg.evaluate(() => { const b = $('botNormal'); if (b) b.click(); }); await pg.waitForTimeout(700);
  const r = await pg.evaluate(() => {
    const out = {}; const sent = []; const fake = { open: true, send: m => sent.push(m) };
    const savedConn = conn, savedHost = isHost; conn = fake;
    isHost = false; sendMoveCount(); out.guestReports = sent.filter(m => m.type === 'mcount').map(m => m.n); out.moves = moveCount();
    sent.length = 0; isHost = true; handleMessage({ type: 'mcount', n: moveCount() }); out.sameCount = sent.length;
    handleMessage({ type: 'mcount', n: moveCount() + 3 }); out.differentCount = sent.filter(m => m.type === 'resume' && m.resync && m.rec).length;
    sent.length = 0; handleMessage({ type: 'move', m: { from: [0, 0], to: [7, 7], bogus: true } }); out.badMoveToHost = sent.filter(m => m.type === 'resume').length;
    sent.length = 0; isHost = false; handleMessage({ type: 'move', m: { from: [0, 0], to: [7, 7], bogus: true } }); out.badMoveToGuest = sent.filter(m => m.type === 'resync').length;
    sent.length = 0; isHost = true; handleMessage({ type: 'resync' }); out.resyncAsked = sent.filter(m => m.type === 'resume').length;
    conn = savedConn; isHost = savedHost; return out;
  });
  t.eq(r.guestReports, [r.moves], 'a guest sends how many moves it has'); t.eq(r.sameCount, 0, 'the host stays quiet when the counts agree'); t.eq(r.differentCount, 1, 'and re-sends the whole game when they differ');
  t.eq(r.badMoveToHost, 1, 'a move that does not fit makes the host refresh the guest'); t.eq(r.badMoveToGuest, 1, 'and makes a guest ask the host for the game'); t.eq(r.resyncAsked, 1, 'a resync request is answered');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
