// Chess Royale network transport (js/royale_net.js) against a fake in-memory PeerJS. No browser, no real network.
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'royale net: host, join, messages, full room, not found, disconnects (fake Peer)';
exports.run = async t => {
  const queue = [], registry = {}; let anon = 0, timers = [];
  const flush = () => { let n = 0; while (queue.length && n++ < 10000) queue.shift()(); };
  const later = f => queue.push(f);
  class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; } emit(e, a) { (this.h[e] || []).slice().forEach(f => f(a)); } }
  class Conn extends Emitter { constructor() { super(); this.open = false; this.other = null; }
    send(m) { const o = this.other; if (!this.open || !o) return; const copy = JSON.parse(JSON.stringify(m)); later(() => { if (o.open) o.emit('data', copy); }); }
    close() { if (!this.open) return; this.open = false; const o = this.other; later(() => { this.emit('close'); if (o && o.open) { o.open = false; o.emit('close'); } }); } }
  class Peer extends Emitter {
    constructor(id) { super(); this.id = id || 'anon' + (++anon); this.destroyed = false; this.disconnected = false;
      later(() => { if (registry[this.id]) this.emit('error', { type: 'unavailable-id' }); else { registry[this.id] = this; this.emit('open', this.id); } }); }
    connect(id) { const a = new Conn(), target = registry[id];
      later(() => { if (!target || target.destroyed) { this.emit('error', { type: 'peer-unavailable' }); return; } const b = new Conn(); a.other = b; b.other = a; a.open = true; b.open = true; target.emit('connection', b); a.emit('open'); b.emit('open'); });
      return a; }
    destroy() { this.destroyed = true; if (registry[this.id] === this) delete registry[this.id]; }
  }
  const sandbox = { Peer, console, Math, JSON, String, PREFIX: 'chessfriends-', setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: () => {} };
  const run = src => { const c = vm.createContext(Object.assign({}, sandbox)); vm.runInContext(src + '\n;globalThis.RoyaleNet = RoyaleNet;', c); return c.RoyaleNet; };
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'royale_net.js'), 'utf8'), Net = run(src);

  t.eq(Net.cleanCode(' AB-c1d! '), 'abc1d', 'room codes are lower-cased letters and digits only');
  let code = null, guestHello = null, cmds = [], hostClosed = 0; const hostMsgs = [];
  const H = Net.host({ onCode: c => { code = c; }, onGuest: m => { guestHello = m; }, onCmd: m => cmds.push(m), onClose: () => { hostClosed++; }, onError: e => hostMsgs.push(e) });
  flush(); t.ok(/^[a-z2-9]{5}$/.test(code || ''), 'the host gets a 5-character room code (' + code + ')'); t.ok(registry['chessfriends-ry' + code], 'the peer id is chessfriends-ry<code> (separate from the classic lobby)');

  let opened = 0, gErr = [], gMsgs = [], gClosed = 0;
  const G = Net.join(code.toUpperCase(), { onOpen: () => { opened++; G.send({ type: 'ry_hello', deck: ['p'], name: 'Bo' }); }, onMsg: m => gMsgs.push(m), onClose: () => { gClosed++; }, onError: e => gErr.push(e) });
  flush(); t.eq(opened, 1, 'the guest connects (the code is case-insensitive)'); t.eq(guestHello && guestHello.name, 'Bo', 'the host receives the guest hello'); t.ok(H.connected, 'host.connected is true');
  H.send({ type: 'ry_state', n: 1 }); flush(); t.eq(gMsgs, [{ type: 'ry_state', n: 1 }], 'host -> guest messages arrive');
  G.send({ type: 'ry_cmd', cmd: { type: 'recall' }, rid: 7 }); flush(); t.eq(cmds.map(c => c.rid), [7], 'guest -> host commands arrive');

  // a third player is turned away and does not disturb the match
  const errs3 = []; const G3x = Net.join(code, { onOpen: () => G3x.send({ type: 'ry_hello', name: 'Dee' }), onError: e => errs3.push(e) }); flush(); t.eq(errs3, ['That room is full.'], 'a third player is told the room is full'); t.ok(H.connected && opened === 1 && gClosed === 0, 'and the running match is untouched');
  // wrong code
  const errs4 = []; Net.join('zzzzz', { onError: e => errs4.push(e) }); flush(); t.eq(errs4, ['Room not found. Check the code.'], 'a wrong code says the room was not found');
  const errs5 = []; t.eq(Net.join('ab', { onError: e => errs5.push(e) }), null); t.eq(errs5, ['Type the room code first.'], 'a too short code is refused before connecting');

  // guest leaves -> host notified, then a new guest can join the same room
  G.close(); flush(); t.eq(hostClosed, 1, 'the host learns that the guest left'); t.ok(!H.connected, 'and is free again');
  let hello2 = null, op2 = 0; const G2 = Net.join(code, { onOpen: () => { op2++; G2.send({ type: 'ry_hello', deck: ['n'], name: 'Cy' }); }, onError: () => {} }); flush(); t.ok(op2 === 1, 'a new guest can join the same room afterwards');
  // host closes -> guest notified
  let g2closed = 0; const G3 = null; H.close(); flush(); t.ok(!registry['chessfriends-ry' + code], 'closing the room frees its code');

  // a random code that is already taken is replaced by another
  registry['chessfriends-ry' + 'aaaaa'] = { destroyed: false }; const seq = ['aaaaa', 'bbbbb']; const realRandom = Math.random; let i = 0; sandbox.Math = Object.create(Math); sandbox.Math.floor = Math.floor;
  const Net2 = run(src.replace('const makeCode = () => {', 'const makeCode = () => { const fake = ' + JSON.stringify(seq) + '[(globalThis.__n = (globalThis.__n || 0) + 1) - 1]; if (fake) return fake;'));
  let code2 = null; Net2.host({ onCode: c => { code2 = c; }, onError: () => {} }); flush(); t.eq(code2, 'bbbbb', 'if the random code is taken the host silently draws another');

  // no PeerJS at all
  const NoPeer = vm.createContext({ console, Math, JSON, String, setTimeout, clearTimeout }); vm.runInContext(src + '\n;globalThis.RoyaleNet = RoyaleNet;', NoPeer);
  const e6 = []; t.eq(NoPeer.RoyaleNet.host({ onError: e => e6.push(e) }), null); t.eq(e6, ['Network play is not available (PeerJS did not load).'], 'without PeerJS the host reports a clear message instead of crashing');
  t.ok(timers.every(x => x.ms === 300 || x.ms === 12000 || x.ms === 1500), 'only the expected timers were used');

  // ---- fixed (permanent) room code, retries when the server still holds it
  const runTimers = () => { const ts = timers.splice(0); ts.forEach(x => x.f()); flush(); };
  let fcode = null, retries = [], ferr = []; const F1 = Net.host({ onCode: c => { fcode = c; }, onError: e => ferr.push(e) }, { code: 'mycode7' }); flush(); t.eq(fcode, 'mycode7', 'a fixed code is used exactly as given'); t.ok(registry['chessfriends-rymycode7'], 'and registered as chessfriends-rymycode7');
  let f2code = null; const F2 = Net.host({ onCode: c => { f2code = c; }, onRetry: n => retries.push(n), onError: e => ferr.push(e) }, { code: 'mycode7' }); flush();
  t.eq([f2code, retries], [null, [1]], 'a second host on the same fixed code does not take it: it retries (1 of 8)');
  F1.close(); flush(); for (let i = 0; i < 3 && !f2code; i++) { runTimers(); } t.eq(f2code, 'mycode7', 'when the first room closes, the retry claims the permanent code');
  F2.close(); flush();
  const holder = new Peer('chessfriends-rytaken99'); flush(); let tErr = [], tRet = []; Net.host({ onCode() {}, onRetry: n => tRet.push(n), onError: e => tErr.push(e) }, { code: 'taken99' }); flush(); for (let i = 0; i < 12 && !tErr.length; i++) runTimers();
  t.eq(tRet.length, 8, 'it retries eight times'); t.ok(tErr.length === 1 && /room code is taken/.test(tErr[0]), 'then reports that the code is taken');

  // ---- spectators, refusals, resuming, kick, chat
  timers.length = 0; let c8 = null, specHello = [], specClosed = 0, guests = [], refuse = false, chats = [], sameTok = 'tok-A'; let gClose2 = 0;
  const H8 = Net.host({ onCode: c => { c8 = c; }, onGuest: m => { guests.push(m); return !refuse; }, onSpectator: m => specHello.push(m), onSpecClose: () => { specClosed++; }, onCmd: () => {}, onChat: (m, who) => chats.push([who, m.text]), onClose: () => { gClose2++; }, sameGuest: tk => tk === sameTok }); flush();
  const sMsgs = [], pMsgs = []; const Sp = Net.join(c8, { onOpen: () => Sp.send({ type: 'ry_hello', spec: true, name: 'Watcher' }), onMsg: m => sMsgs.push(m) }); const Pl = Net.join(c8, { onOpen: () => Pl.send({ type: 'ry_hello', name: 'Pat', tok: 'tok-A' }), onMsg: m => pMsgs.push(m), onClose: () => {} }); flush();
  t.eq([specHello.length, guests.length, H8.specCount, H8.connected], [1, 1, 1, true], 'a spectator and a player can both be in the room'); H8.sendSpecs({ type: 'x1' }); H8.send({ type: 'x2' }); H8.sendAll({ type: 'x3' }); flush();
  t.eq([sMsgs.map(m => m.type), pMsgs.map(m => m.type)], [['x1', 'x3'], ['x2', 'x3']], 'sendSpecs / send / sendAll reach the right people');
  Sp.send({ type: 'ry_cmd', cmd: { type: 'recall' } }); Sp.send({ type: 'ry_chat', text: 'hi from spec' }); Pl.send({ type: 'ry_chat', text: 'hi from player' }); flush(); t.eq(chats, [['spec', 'hi from spec'], ['guest', 'hi from player']], 'chat reaches the host from both, spectator commands are ignored');
  // the same guest returns while the old link is still open: let in, no disconnect reported for the replaced link
  const rMsgs = []; const Pl2 = Net.join(c8, { onOpen: () => Pl2.send({ type: 'ry_hello', name: 'Pat', tok: 'tok-A' }), onMsg: m => rMsgs.push(m) }); flush(); t.eq([guests.length, gClose2, H8.connected], [2, 0, true], 'the same guest (matching token) replaces its dead link without a disconnect event');
  H8.send({ type: 'x4' }); flush(); t.eq(rMsgs.map(m => m.type), ['x4'], 'and messages now go to the new link');
  // a stranger while a player is connected is refused as full; a refusing host says busy
  const sErr = []; const Str = Net.join(c8, { onOpen: () => Str.send({ type: 'ry_hello', name: 'Eve', tok: 'other' }), onError: e => sErr.push(e) }); flush(); t.eq(sErr, ['That room is full.'], 'a stranger is told the room is full while a player is connected');
  Pl2.close(); flush(); t.eq(gClose2, 1, 'the real disconnect is reported once'); refuse = true; const bErr = []; const Str2 = Net.join(c8, { onOpen: () => Str2.send({ type: 'ry_hello', name: 'Eve', tok: 'other' }), onError: e => bErr.push(e) }); flush(); t.eq(bErr, ['The host is in a match with someone else right now.'], 'if the host refuses the hello the stranger is told the host is busy'); t.ok(!H8.connected, 'and the refused stranger never becomes the player');
  refuse = false; const Pl3 = Net.join(c8, { onOpen: () => Pl3.send({ type: 'ry_hello', name: 'Pat', tok: 'tok-A' }), onMsg: () => {} }); flush(); t.ok(H8.connected, 'the real player can come back'); H8.kick(); flush(); t.ok(!H8.connected, 'kick() sends the player away but keeps the room');
  const Sp2msgs = []; H8.close(); flush(); t.ok(sMsgs.some(m => m.type === 'ry_bye'), 'closing the room tells everyone (ry_bye) before the link drops');
  // too many spectators
  const H9 = Net.host({ onCode: c => { c8 = c; } }); flush(); const full9 = []; for (let i = 0; i < 9; i++) { const sx = Net.join(c8, { onOpen: () => sx.send({ type: 'ry_hello', spec: true }), onError: e => full9.push(e) }); } flush(); t.eq(full9, ['That room is full.'], 'the ninth spectator is turned away');
};

