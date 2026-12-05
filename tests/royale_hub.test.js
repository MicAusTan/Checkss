// Chess Royale in a real browser: you enter through the Games hub, Quit only ends the match (you stay in Royale), and you leave through the hub.
// Also: the whole board fits on screen with no page scrolling, and the match columns only exist during a match.
exports.name = 'royale in a browser: enter and leave through the hub, Quit stays in Royale, board fits, columns only in a match';
exports.run = async t => {
  const { pg, errs, close } = await t.open();
  const state = () => pg.evaluate(() => { const r = document.getElementById('royaleUI'); return { exists: !!r, hidden: !r || r.classList.contains('hidden'), cls: r ? r.className : '', hub: Hub.current }; });
  const visible = sel => pg.evaluate(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, sel);
  t.ok(!(await state()).exists || (await state()).hidden, 'classic chess is showing at the start');
  await pg.click('#hubBtn'); await pg.click('[data-game=royale]'); await pg.waitForSelector('#royaleUI:not(.hidden)');
  t.eq((await state()).hub, 'royale', 'the hub knows Royale is now the current game');
  t.ok(!(await visible('#royaleUI .rleft')) && !(await visible('#royaleUI .rright')), 'on the Royale menu the Material / hand and tower columns are not shown');
  const onTop = await pg.evaluate(() => { const r = document.getElementById('hubBtn').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.id; });
  t.eq(onTop, 'hubBtn', 'the Games button stays on top of Royale (it is the way back to classic chess)');
  t.ok(!(await pg.$('#royaleUI .rpanel button:text-is("Close")')), 'the Royale menu has no Close button');
  // the look matches classic chess: same page background, same green, Games button centred in the bar
  const look = await pg.evaluate(() => { const r = document.getElementById('royaleUI'), cs = getComputedStyle, pb = r.querySelector('.rpanel button.primary'), hb = document.getElementById('hubBtn').getBoundingClientRect(), bar = r.querySelector('.rbar').getBoundingClientRect(); return { bg: cs(r).backgroundColor, bodyBg: cs(document.body).backgroundColor, green: cs(pb).backgroundColor, hubMid: hb.top + hb.height / 2, barMid: bar.top + bar.height / 2 }; });
  t.eq(look.bg, look.bodyBg, 'Royale has the same background colour as classic chess'); t.eq(look.green, 'rgb(119, 149, 86)', 'its green buttons are classic chess\u2019s green');
  t.ok(Math.abs(look.hubMid - look.barMid) <= 1.5, 'the Games button is centred in the Royale top bar (' + look.hubMid.toFixed(1) + ' vs ' + look.barMid.toFixed(1) + ')');
  t.ok(!(await pg.$('#royaleUI .rtitle')), 'there is no second "Chess Royale" title in the top bar');
  // your profile name and picture are used
  await pg.evaluate(() => { profile.name = 'Tester'; profile.pfp = ''; RoyaleUI.open(); });
  t.eq(await pg.locator('#royaleUI .rprofname').textContent(), 'Tester', 'the top bar shows your classic-chess profile name');
  // the guide is a drawer, not a page
  await pg.click('#royaleUI .rguide'); await pg.waitForTimeout(250); t.ok(await pg.locator('#royaleUI .rdrawer').isVisible() && await pg.locator('#royaleUI .rpanel button.primary').first().isVisible(), 'the ? button opens the guide as a side drawer over the menu'); await pg.keyboard.press('Escape'); t.ok(!(await pg.locator('#royaleUI .rdrawer').isVisible()), 'Escape closes it');
  await pg.click('#royaleUI .rpanel button.primary:has-text("Play")'); await pg.click('#royaleUI .rpanel button:has-text("Start match")'); await pg.waitForTimeout(400);
  t.ok((await pg.locator('#royaleUI .rtowlab').nth(1).textContent()) === 'Tester', 'in the match your name appears on your player card');
  t.ok((await visible('#royaleUI .rleft')) && (await visible('#royaleUI .rright')), 'a match shows the Material / hand column and the towers column');
  const fit = await pg.evaluate(() => { const c = document.querySelector('#royaleUI canvas').getBoundingClientRect(); return { top: c.top, bottom: c.bottom, vh: innerHeight, scrolls: document.scrollingElement.scrollHeight > innerHeight + 1 }; });
  t.ok(fit.top >= 0 && fit.bottom <= fit.vh && !fit.scrolls, 'the whole board (top and bottom rows) is inside the window with no page scrolling (' + Math.round(fit.top) + ' to ' + Math.round(fit.bottom) + ' of ' + fit.vh + ')');
  const mat = await pg.evaluate(() => { const e = document.querySelector('#royaleUI .rmatnum'); return e && getComputedStyle(e).fontSize; }); t.ok(parseFloat(mat) >= 36, 'the Material number is big (' + mat + ')');
  const col = await pg.evaluate(() => getComputedStyle(document.querySelector('#royaleUI .rpipfill.on, #royaleUI .rpipfill')).backgroundImage); t.ok(!/(139, ?79|138, ?79|179, ?107|208, ?139)/.test(col), 'the Material bar is not purple');
  // Options is reachable mid-match as an overlay
  await pg.click('#royaleUI .ropt'); t.ok(await visible('#royaleUI .rover .roverbox'), 'the top-bar Options button opens an overlay during a match'); await pg.keyboard.press('Escape'); t.ok(!(await visible('#royaleUI .rover .roverbox')), 'and Escape closes it');
  // Quit: ends the match, stays in Royale
  await pg.click('#royaleUI .rquit'); await pg.click('#royaleUI .roverbox button:has-text("Quit match")'); await pg.waitForTimeout(250);
  const afterQuit = await state(); t.ok(!afterQuit.hidden && /rmenu/.test(afterQuit.cls) && afterQuit.hub === 'royale', 'Quit ends the match and lands on the Royale menu, still inside Chess Royale');
  t.ok(await pg.locator('#royaleUI .rpanel button.primary:has-text("Play")').isVisible(), 'the Royale menu is showing again');
  // leave through the hub
  await pg.click('#hubBtn'); await pg.click('[data-game=classic]'); await pg.waitForTimeout(250);
  const out = await state(); t.ok(out.hidden && out.hub === 'classic', 'choosing Classic Chess in the Games hub leaves Royale');
  await pg.click('#hubBtn'); const tags = await pg.evaluate(() => Array.from(document.querySelectorAll('.hubgame')).map(b => b.dataset.game + ':' + b.querySelector('.hubtag').textContent)); t.ok(tags.some(x => x === 'classic:You are here'), 'and the hub marks classic chess as where you are (' + tags.join(', ') + ')');
  t.eq(errs, [], 'no console errors during the whole trip');
  await close();
};
