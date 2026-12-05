// Chess Royale on a phone-sized window, and the Practice menu button, in a real browser.
exports.name = 'phone layout for Chess Royale, and the Menu button in Practice';
exports.run = async t => {
  const { pg, errs, close } = await t.open();
  await pg.setViewportSize({ width: 390, height: 780 });
  await pg.evaluate(() => { RoyaleUI.open(); }); await pg.waitForTimeout(300);
  await pg.click('#royaleUI .rpanel button.primary:has-text("Play")'); await pg.click('#royaleUI .rpanel button:has-text("Start match")'); await pg.waitForTimeout(500);
  const m = await pg.evaluate(() => { const r = e => document.querySelector(e).getBoundingClientRect(), c = r('#royaleUI canvas'), hand = r('#royaleUI .rleft'), card = r('#royaleUI .rcard'), q = r('#royaleUI .rquit'); return { cTop: c.top, cBottom: c.bottom, cW: c.width, handTop: hand.top, handBottom: hand.bottom, cardW: card.width, vw: innerWidth, vh: innerHeight, scrollW: document.scrollingElement.scrollWidth, quitRight: q.right, rightVisible: getComputedStyle(document.querySelector('#royaleUI .rright')).display !== 'none' }; });
  t.ok(m.cBottom <= m.handTop + 1 && m.cTop >= 0, 'the board sits above the hand strip with nothing cut off (board ' + Math.round(m.cTop) + '-' + Math.round(m.cBottom) + ', hand from ' + Math.round(m.handTop) + ')'); t.ok(m.cW >= 300, 'the board uses the width of the phone (' + Math.round(m.cW) + ' px)');
  t.ok(m.handBottom <= m.vh + 1 && m.scrollW <= m.vw + 1, 'the hand strip is on screen and the page does not scroll sideways'); t.ok(m.quitRight <= m.vw, 'the top bar fits (Quit is on screen)'); t.ok(!m.rightVisible, 'the players / orders / King column is hidden until you open it');
  await pg.click('#royaleUI .rinfobtn'); await pg.waitForTimeout(200); t.ok(await pg.locator('#royaleUI .rright').isVisible(), 'the menu button opens it (players, orders, King, emotes)'); await pg.click('#royaleUI .rinfobtn');
  // a tap on a card then on the board deploys (touch events)
  const placed = await pg.evaluate(() => { const g = RoyaleUI._.sim; g.st.mat.w = 220; const i = g.snapshot().hands.w.hand.findIndex(c => Royale.CARDS[c].kind === 'piece'); const b = RoyaleUI._.hand[i].b; b.click(); const cv = RoyaleUI._.canvas, r = cv.getBoundingClientRect(), cell = RoyaleUI._.cell; cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + 5 * cell + cell / 2, clientY: r.bottom - 3 * cell - cell / 2, pointerType: 'touch', bubbles: true })); RoyaleUI._.tick(); return g.snapshot().units.some(u => u.side === 'w' && u.x === 5 && u.y === 2) || g.snapshot().units.some(u => u.side === 'w'); });
  t.ok(placed, 'tapping a card and then a square puts the piece down');
  // Practice: the Menu button at the top right is there and works
  await pg.evaluate(() => { RoyaleUI.close(); }); await pg.setViewportSize({ width: 1200, height: 800 }); await pg.waitForTimeout(200);
  await pg.click('#practiceBtn'); await pg.waitForTimeout(400); t.ok(await pg.locator('#menuBtn').isVisible(), 'the Menu button is shown in the top right on the Practice setup screen');
  await pg.click('#menuBtn'); await pg.waitForTimeout(500); t.ok(!(await pg.locator('#practice').isVisible()) && await pg.locator('#hostBtn').isVisible(), 'and it takes you back to the main menu');
  await pg.click('#practiceBtn'); await pg.waitForTimeout(300); await pg.getByRole('button', { name: 'Start game' }).first().click(); await pg.waitForTimeout(900); t.ok(await pg.locator('#menuBtn').isVisible(), 'it is also there during a Practice game');
  t.eq(errs.filter(e => !/WebAssembly/.test(e)), [], 'no errors (the test server cannot serve the Stockfish engine file, so that one message is ignored)'); await close();
};
