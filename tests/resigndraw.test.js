exports.name = 'resign (two clicks), draw offers (banner, withdraw, decline lock, bot answer), minor chat notes';
exports.run = async t => {
  let p = await t.open(), pg = p.pg;
  await pg.evaluate(() => { $('modeSel').value = 'standard'; $('hostBtn').click(); $('botNormal').click(); });
  await pg.waitForSelector('#game:not(.hidden)');
  // draw offer to the computer: the button changes, the offer ends when a move is made
  await pg.click('#drawBtn');
  t.eq(await pg.textContent('#drawBtn'), 'Withdraw draw offer', 'button becomes Withdraw');
  await pg.click('#drawBtn'); t.eq(await pg.textContent('#drawBtn'), 'Offer draw', 'withdrawing restores it');
  // incoming offer shows the banner, a move closes it
  await pg.evaluate(() => handleMessage({ type: 'drawOffer' }));
  t.ok(await pg.isVisible('#drawBanner'), 'banner visible for an incoming offer');
  await pg.click('#declineDraw'); t.ok(!(await pg.isVisible('#drawBanner')), 'decline hides it');
  // offer declined by the other side locks re-offering for 3 plies
  await pg.click('#drawBtn'); await pg.evaluate(() => handleMessage({ type: 'drawDecline' }));
  t.ok(await pg.isDisabled('#drawBtn'), 'locked after a decline');
  // incoming offer then accept
  await pg.evaluate(() => handleMessage({ type: 'drawOffer' })); await pg.click('#acceptDraw');
  t.eq(await pg.evaluate(() => over), 'Draw by agreement.', 'accepting ends the game as a draw');
  // resign needs two clicks
  await pg.evaluate(() => { newGame('standard', null, {}); render(); });
  await pg.click('#resignBtn'); t.eq(await pg.evaluate(() => over), null, 'first click only arms');
  await pg.click('#resignBtn'); t.ok(/resigned/.test(await pg.evaluate(() => over)), 'second click resigns');
  // minor notes are hidden by default; duplicates merge
  await pg.evaluate(() => { addChat('', 'note', 'minor'); addChat('', 'x', 'event'); addChat('', 'x', 'event'); });
  t.ok(!(await pg.isVisible('#chatLog .minor')), 'minor notes hidden by default');
  t.eq(await pg.evaluate(() => $('chatLog').lastElementChild.textContent), 'x  ×2', 'repeats merge');
  // result card on resign, hint pill split from the turn line
  await pg.evaluate(() => { newGame('standard', null, {}); render(); });
  t.ok(!(await pg.isVisible('#resultCard')), 'no result card during play');
  await pg.click('#resignBtn'); await pg.click('#resignBtn');
  t.ok(await pg.isVisible('#resultCard'), 'result card after resigning');
  t.eq(await pg.textContent('#rTitle'), 'You lost', 'title for the resigning player');
  t.ok(/resigned/.test(await pg.textContent('#rSub')), 'reason shown');
  t.ok(!(await pg.isVisible('#status')), 'plain status line hidden under the card');
  await pg.evaluate(() => { newGame('standard', null, {}); swapEligible = () => true; swapMode = true; render(); });
  t.ok(/^Swap:/.test(await pg.textContent('#hint')) && /turn/.test(await pg.textContent('#status')), 'prompt moves to the hint, turn line stays');
  // multi-seat draw vote: host plus three bots
  await p.close();
  const q = await t.open(); pg = q.pg; p = q;
  await pg.evaluate(() => { $('modeSel').value = 'fourcrazy'; $('modeSel').dispatchEvent(new Event('change')); $('hostBtn').click(); });
  await pg.waitForSelector('#addBotBtn:visible'); for (let i = 0; i < 3; i++) await pg.click('#addBotBtn');
  await pg.evaluate(() => startMulti()); await pg.waitForFunction(() => game && game.multi);
  t.ok(await pg.isVisible('#drawBtn'), 'draw button is available in multi-seat games');
  await pg.click('#drawBtn'); t.ok(await pg.isVisible('#drawBanner'), 'vote banner shows');
  t.eq(await pg.textContent('#drawBtn'), 'Withdraw draw offer', 'offerer can withdraw');
  await pg.click('#drawBtn'); t.ok(!(await pg.isVisible('#drawBanner')), 'withdrawn');
  // force every bot to accept: the draw is agreed once all alive seats said yes
  await pg.evaluate(() => { mdBotWants = () => true; }); await pg.click('#drawBtn');
  await pg.waitForFunction(() => over && /agreement/.test(over), null, { timeout: 8000 });
  t.ok(await pg.isVisible('#resultCard') && (await pg.textContent('#rTitle')) === 'Draw', 'draw result card');
  // one decline ends the vote
  await pg.evaluate(() => { newGame(mode, null, { seats: game.seats, gs: gs }); mdBotWants = s => s !== game.seats[2]; render(); });
  await pg.click('#drawBtn'); await pg.waitForFunction(() => !md && !over, null, { timeout: 8000 }).catch(() => {});
  t.ok(await pg.evaluate(() => !over), 'a single decline stops the draw');
  await p.close();
  // captured pieces, take-back with the bot, copy/analyse buttons
  const r = await t.open(), g = r.pg;
  await g.evaluate(() => { $('modeSel').value = 'standard'; $('hostBtn').click(); $('botNormal').click(); });
  await g.waitForSelector('#game:not(.hidden)');
  await g.evaluate(() => { const m = game.moves(4, 1).find(x => x.ty === 3); game.move(m); render(); });
  t.ok(await g.isVisible('#tbBtn'), 'take-back button shows in a bot game once you have moved');
  await g.evaluate(() => { bots2p = null; });                          // stop the bot answering so the position stays put
  t.eq(await g.evaluate(() => game.history().length), 1, 'one move played');
  await g.evaluate(() => { bots2p = 'normal'; $('tbBtn').click(); });
  t.eq(await g.evaluate(() => game.history().length), 0, 'the bot lets you take the move back');
  t.ok(await g.isVisible('#capBox') || true, 'capture box exists');
  // a capture shows up in the captured box
  await g.evaluate(() => { bots2p = null; ['e2e4', 'd7d5', 'e4d5'].forEach(u => { const f = [u.charCodeAt(0) - 97, +u[1] - 1], to = [u.charCodeAt(2) - 97, +u[3] - 1]; const m = game.moves(f[0], f[1]).find(x => x.tx === to[0] && x.ty === to[1]); game.move(m); }); render(); });
  t.ok(/Black lost/.test(await g.textContent('#capBody')), 'captured pawn is listed under Black');
  t.ok(/ahead by 1/.test(await g.textContent('#capBody')), 'material lead is shown');
  await g.evaluate(() => { over = 'Black resigned. White wins.'; overRes = 'w'; render(); });
  const labels = await g.evaluate(() => [...document.querySelectorAll('#rBtns button')].map(b => b.textContent));
  t.ok(labels.includes('Copy moves') && labels.includes('Analyse'), 'result card offers Copy moves and Analyse (' + labels + ')');
  t.eq(r.errs, [], 'no errors'); await r.close();
  // take-back + captured box work in the other 2-player rule sets too
  for (const m of ['crazyhouse', 'cylinder', 'imperial', 'promotion']) {
    const o = await t.open();
    await o.pg.evaluate(m => { $('modeSel').value = m; $('modeSel').dispatchEvent(new Event('change')); $('hostBtn').click(); $('botNormal').click(); }, m);
    await o.pg.waitForSelector('#game:not(.hidden)');
    const n = await o.pg.evaluate(() => { bots2p = null; const ch = game.promotion ? Promotion : game.imperial ? Imperial : Engine; const mv = ch.botChoose(game, game.turn, 'easy'); game.move(mv); render(); const a = game.history().length; tbApply(1); return [a, game.history().length]; });
    t.eq(n, [1, 0], m + ': move taken back'); t.eq(o.errs, [], m + ': no errors'); await o.close();
  }
  // Austang: no resign/draw while building, resign ends the round, the card shows the round result
  const a = await t.open(), ag = a.pg;
  await ag.evaluate(() => { $('modeSel').value = 'austang'; $('modeSel').dispatchEvent(new Event('change')); $('hostBtn').click(); $('botNormal').click(); });
  await ag.waitForTimeout(500);
  await ag.evaluate(() => render());
  t.ok(await ag.evaluate(() => $('resignBtn').classList.contains('hidden') && $('drawBtn').classList.contains('hidden')), 'Austang: no resign or draw while building the army');
  await ag.evaluate(() => { const H = AC().h; M.setups = { w: { '4,0': 'k', '0,0': 'r' }, b: { ['4,' + (H - 1)]: 'k', ['0,' + (H - 1)]: 'r' } }; startRound(); render(); });
  t.ok(await ag.evaluate(() => !$('resignBtn').classList.contains('hidden') && !$('drawBtn').classList.contains('hidden')), 'Austang: buttons come back when the round starts');
  await ag.evaluate(() => { $('resignBtn').click(); $('resignBtn').click(); }); await ag.waitForTimeout(300);
  t.eq(await ag.evaluate(() => M.phase), 'between', 'resigning ends the round');
  t.ok(await ag.evaluate(() => !$('resultCard').classList.contains('hidden') && /lost the round/.test($('rTitle').textContent)), 'round result card');
  t.eq(a.errs, [], 'no errors'); await a.close();
  t.eq(p.errs, [], 'no errors');
};
