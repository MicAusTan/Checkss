exports.name = 'room codes: your own permanent code (checked, remembered, retried when busy), random otherwise';
exports.run = async t => {
  const p = await t.open(), pg = p.pg;
  const run = (code, fails) => pg.evaluate(async ([code, fails]) => {
    const wait = ms => new Promise(r => setTimeout(r, ms)); HOST_RETRY_MS = 40;
    window.__ids = []; window.Peer = function (id) { const h = {}, n = window.__ids.push(id); this.id = id; this.on = (e, f) => { h[e] = f; return this; }; this.destroy = () => {}; this.connect = () => ({ on() {}, send() {} }); setTimeout(() => (n <= fails ? h.error && h.error({ type: 'unavailable-id' }) : h.open && h.open('x')), 15); };
    roomCode = ''; $('fixedCodeIn').value = code; host(); await wait(700);
    return { ids: window.__ids, room: roomCode, msg: $('lobbyMsg').textContent, saved: localStorage.getItem('chessFixedCode') };
  }, [code, fails]);
  let r = await run('abc', 0);                                   // too short: refused before anything starts
  t.eq(r.ids, [], 'a 3-letter code starts nothing'); t.ok(/at least 4/.test(r.msg), 'and says why');
  r = await run('MyRoom-77!', 0);                                // cleaned to letters and digits
  t.eq(r.ids, ['chessfriends-myroom77'], 'the room opens under the cleaned code'); t.eq(r.room, 'myroom77', 'roomCode is the cleaned code'); t.eq(r.saved, 'myroom77', 'and it is remembered on this device');
  r = await run('myroom77', 2);                                  // the old id is still held twice, then free
  t.eq(r.ids.length, 3, 'a busy code is retried'); t.eq(r.room, 'myroom77', 'and the room opens once it is free');
  r = await run('myroom77', 99);                                 // never free: gives up with a clear message
  t.eq(r.ids.length, 9, 'it tries 1 + 8 times, then stops'); t.ok(/taken by another room/.test(r.msg), 'and says the code is taken'); t.eq(r.room, '', 'no room is opened');
  r = await run('', 1);                                          // random code: an id clash is NOT retried with the same id
  t.eq(r.ids.length, 1, 'a random code is not retried'); t.ok(/Error: unavailable-id/.test(r.msg), 'it reports the error');
  await pg.reload(); await pg.waitForFunction(() => typeof connUI !== 'undefined');
  t.eq(await pg.evaluate(() => $('fixedCodeIn').value), 'myroom77', 'the saved code is back in the box after a reload');
  await pg.evaluate(() => { const i = $('fixedCodeIn'); i.value = 'A_b-C 9'; i.oninput(); }); t.eq(await pg.evaluate(() => $('fixedCodeIn').value), 'abc9', 'typing is cleaned as you go');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
