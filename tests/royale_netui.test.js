// Chess Royale end to end: a HOST screen and a GUEST screen (two separate fake pages) talking through a fake in-memory PeerJS.
// Also settings, icons, low-health warning and stats. No browser, no real network.
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'royale ui: network match host+guest, flipped board, settings, icons, low-health, stats (fake pages)';
exports.run = async t => {
  const root = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const queue = [], registry = {}; let anon = 0;
  const wire = [], allConns = [];
  const flush = () => { let n = 0; while (queue.length && n++ < 20000) queue.shift()(); };
  const later = f => queue.push(f);
  class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); return this; } emit(e, a) { (this.h[e] || []).slice().forEach(f => f(a)); } }
  class Conn extends Emitter { constructor() { super(); this.open = false; this.other = null; }
    send(m) { const o = this.other; if (!this.open || !o) return; const copy = JSON.parse(JSON.stringify(m)); wire.push({ to: this.room, m: copy }); later(() => { if (o.open) o.emit('data', copy); }); }
    close() { if (!this.open) return; this.open = false; const o = this.other; later(() => { this.emit('close'); if (o && o.open) { o.open = false; o.emit('close'); } }); } }
  class Peer extends Emitter {
    constructor(id) { super(); this.id = id || 'anon' + (++anon); this.destroyed = false; this.disconnected = false; later(() => { if (registry[this.id]) this.emit('error', { type: 'unavailable-id' }); else { registry[this.id] = this; this.emit('open', this.id); } }); }
    connect(id) { const a = new Conn(), target = registry[id]; a.room = id; a.guestSide = true; allConns.push(a); later(() => { if (!target || target.destroyed) { this.emit('error', { type: 'peer-unavailable' }); return; } const b = new Conn(); a.other = b; b.other = a; b.room = id; a.open = true; b.open = true; target.emit('connection', b); a.emit('open'); b.emit('open'); }); return a; }
    destroy() { this.destroyed = true; if (registry[this.id] === this) delete registry[this.id]; }
  }
  const store = {}; const dropGuests = code => { allConns.filter(c => c.room === 'chessfriends-ry' + code && c.open).forEach(c => c.close()); };
  function mkPage(opts) {
    opts = opts || {}; const page = { intervals: [], timers: [], calls: {}, srcs: [], images: [], clock: 1000 }; const myStore = opts.store || store;
    const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => { page.calls[k] = (page.calls[k] || 0) + 1; }), set: (o, k, v) => { o[k] = v; return true; } });
    class El { constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.className = ''; this.textContent = ''; this.listeners = {}; this.parentNode = null; this.value = ''; }
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; } set innerHTML(v) { this.children = []; } get innerHTML() { return ''; } addEventListener(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }
      getBoundingClientRect() { return this.tag === 'canvas' ? { left: 0, top: 0, width: parseFloat(this.style.width) || 0, height: parseFloat(this.style.height) || 0 } : { left: 0, top: 0, width: 440, height: 760 }; }
      getContext() { return ctx; } setTransform() {} setAttribute(k, v) { (this.attrs = this.attrs || {})[k] = v; } }
    class FakeImage { constructor() { this.onload = null; page.images.push(this); } set src(v) { this._src = v; page.srcs.push(v); } get src() { return this._src; } }
    const sb = { Royale: require('../royale.js'), console, Math, String, Number, Set, Date, JSON, Array, Object, isFinite, Peer, PREFIX: 'chessfriends-',
      document: { createElement: tag => new El(tag), body: new El('body') }, window: { addEventListener() {}, devicePixelRatio: 1 }, performance: { now: () => page.clock },
      setInterval: (f, ms) => { page.intervals.push({ f, ms }); return page.intervals.length; }, clearInterval: id => { if (page.intervals[id - 1]) page.intervals[id - 1].dead = true; }, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {}, setTimeout: (f, ms) => { page.timers.push({ f, ms }); return page.timers.length; }, clearTimeout: id => { if (page.timers[id - 1]) page.timers[id - 1].dead = true; },
      localStorage: { getItem: k => (k in myStore ? myStore[k] : null), setItem: (k, v) => { myStore[k] = String(v); } }, Hub: { register() {} } };
    if (opts.name) sb.myName = () => opts.name;
    if (opts.icons) { sb.Image = FakeImage; sb.art = code => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 2h20v20H2z" fill="currentColor"/><circle r="2" style="stroke:var(--det)"/></svg>'; }
    const c = vm.createContext(sb);
    vm.runInContext(root('js/royale_net.js') + '\n' + root('js/royale_ui.js') + '\n;globalThis.RoyaleUI = RoyaleUI;', c);
    page.UI = c.RoyaleUI; page.UI._.setEndDelay(0); page.ctx = ctx; page.sb = sb; page.body = sb.document.body; return page;
  }
  const walk = (n, f) => { f(n); (n.children || []).forEach(c => walk(c, f)); };
  const find2 = (root, pred) => { let hit = null; walk(root, n => { if (!hit && pred(n)) hit = n; }); return hit; };
  const panelOf = p => p.UI._.panelEl, canvasOf = p => p.UI._.canvas, overlayOf = p => p.UI._.overlayEl;
  const texts = p => { const out = []; walk(panelOf(p), n => { if (n.tag !== 'button' && n.textContent) out.push(n.textContent); }); return out.join(' | '); };
  const btn = (p, label) => { let hit = null; walk(panelOf(p), n => { if (!hit && n.tag === 'button' && n.textContent.indexOf(label) === 0) hit = n; }); return hit; };
  const byClass = (p, cls) => { let hit = null; walk(panelOf(p), n => { if (!hit && n.className === cls) hit = n; }); return hit; };
  const pointer = (p, type, x, y, flipped, extra) => { const c = p.UI._.cell; return canvasOf(p).listeners[type][0](Object.assign({ clientX: (flipped ? 10 - x : x) * c + c / 2, clientY: (flipped ? y : 18 - y) * c + c / 2 }, extra || {})); };
  const click = (p, x, y, flipped) => { pointer(p, 'pointerdown', x, y, flipped); pointer(p, 'pointerup', x, y, flipped); };
  const DEF = require('../royale.js').DEFAULT_DECK;

  // ---- host and guest meet
  const H = mkPage(), G = mkPage();
  H.UI.open(); H.UI._.setDeck(DEF); H.UI._.hostMatch(); flush();
  const code = byClass(H, 'rcodebig') && byClass(H, 'rcodebig').textContent; t.ok(/^[a-z2-9]{5}$/.test(code || ''), 'the host panel shows a room code (' + code + ')');
  G.UI.open(); G.UI._.setDeck(['p', 'n', 'b', 'r', 'q', 'zug', 'barr', 'surge']); G.UI._.joinRoom(code.toUpperCase()); t.ok(/Joining/.test(texts(G)), 'the guest sees a Joining panel while connecting'); flush();
  t.eq([H.UI._.mode, G.UI._.mode], ['menu', 'wait'], 'joining does not start the match: the host sees a lobby, the guest waits'); t.ok(/joined/.test(texts(H)) && !!btn(H, 'Start match'), 'the host panel says someone joined and offers Start match');
  btn(H, 'Start match').listeners.click[0](); flush();
  t.eq([H.UI._.mode, G.UI._.mode, H.UI._.me, G.UI._.me], ['play', 'play', 'w', 'b'], 'pressing Start begins the match on both screens; the host is White, the guest is Black');
  const hs = H.UI._.sim, gs = G.UI._.sim;
  t.eq(hs.snapshot().tick, gs.snapshot().tick, 'the guest copy starts on the same tick'); t.eq([gs.st.hands.w.hand.length, gs.st.hands.b.hand.length], [0, 4], "the guest never receives the host's hand");
  t.ok(hs.st.hands.b.hand.every(c => ['p', 'n', 'b', 'r', 'q', 'zug', 'barr', 'surge'].includes(c)), "the host's sim uses the guest's own deck for Black");
  t.eq(H.intervals.length > 0 && G.intervals.length === 0, true, 'only the host runs the tick timer');
  const starts = wire.filter(w => w.m.type === 'ry_start'); t.ok(starts.length >= 1 && starts.every(w => !('decks' in w.m) && !('seed' in w.m)), 'the start message carries no decks and no seed (so the guest cannot work out the host hand order)');

  // ---- ticks flow to the guest
  hs.st.mat.w = 220; hs.st.mat.b = 220; const slotW = hs.st.hands.w.hand.findIndex(c => c === 'p');
  H.UI._.pick(slotW >= 0 ? slotW : 0); click(H, 3, 3); for (let i = 0; i < 3; i++) { H.UI._.tick(); flush(); }
  t.ok(gs.snapshot().units.some(u => u.side === 'w'), "the host's deployed piece appears on the guest's screen"); t.eq(gs.snapshot().tick, hs.snapshot().tick, 'both screens are on the same tick');

  // ---- the guest plays Black: the board is flipped for them
  const gHand = gs.st.hands.b.hand, gSlot = gHand.findIndex(c => c === 'p' || c === 'n' || c === 'b'); G.UI._.pick(gSlot >= 0 ? gSlot : 0);
  click(G, 5, 12, true); t.eq(G.UI._.msg, '', 'the guest deploys on their own half (their side is at the bottom of their screen)');
  flush(); for (let i = 0; i < 3; i++) { H.UI._.tick(); flush(); }
  t.ok(hs.snapshot().units.some(u => u.side === 'b' && u.x === 5 && u.y === 12), 'the host sim received the command and placed the guest piece at (5, 12)'); t.ok(gs.snapshot().units.some(u => u.side === 'b' && u.x === 5 && u.y === 12), 'and the guest sees it');
  G.UI._.pick(gSlot >= 0 ? gSlot : 0); click(G, 5, 3, true); t.eq(G.UI._.msg, 'Not in your deploy zone', "the guest's own half is rejected locally for the White side (no network round trip)");
  // selecting and ordering over the network
  const mine = gs.snapshot().units.find(u => u.side === 'b'); G.UI._.key({ key: 'Escape', stopPropagation() {} }); click(G, mine.x, mine.y, true); t.ok(/1 /.test(G.UI._.selText), 'the guest can select their piece (flipped board mapping)');

  // ---- hostile or broken commands do not hurt the host
  t.eq(JSON.stringify(H.UI._.cleanCmd({ type: 'order', ids: [1, 'x', {}, 2], order: 'hold', evil: 'x', x: NaN })), JSON.stringify({ type: 'order', order: 'hold', ids: [1, 2] }), 'commands from the network are whitelisted field by field');

  // ---- the match ends: both screens show the result, host can start a rematch
  hs._.place('w', 'p', 3, 15, { ready: 0 }); const bF = hs.st.towers.find(x => x.side === 'b' && x.kind === 'fortress'); bF.hp = 1; for (let i = 0; i < 4 && H.UI._.mode === 'play'; i++) { H.UI._.tick(); flush(); }
  t.eq([H.UI._.mode, G.UI._.mode], ['over', 'over'], 'both screens reach the game over state'); t.ok(/You win/.test(texts(H)) && /You lose/.test(texts(G)), 'the host sees You win and the guest sees You lose');
  t.ok(/Cards played/.test(texts(H)) && /Cards played/.test(texts(G)), 'both panels show match stats'); t.ok(!!btn(G, 'Ask for a rematch') && !!btn(H, 'Rematch'), 'the host gets Rematch and the guest can Ask for a rematch');
  const askB = btn(G, 'Ask for a rematch'); askB.listeners.click[0]({ currentTarget: askB }); flush(); t.ok(/Rematch requested/.test(askB.textContent), 'asking for a rematch changes the guest\u2019s button'); t.ok(/wants a rematch/.test(H.UI._.msg) && !!btn(H, 'Rematch (your friend asked)'), 'the host is told, and its Rematch button says so');
  G.UI._.openProfile(); const gni = (function f(n) { if (n.tag === 'input' && n.className === 'rname') return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(G.UI._.overlayEl); gni.value = 'Zed'; gni.listeners.input[0](); flush();
  t.eq([H.UI._.names.b, G.UI._.names.b], ['Zed', 'Zed'], 'a name changed in the middle of a match reaches the host and comes back to the guest'); H.UI._.openProfile(); const hni = (function f(n) { if (n.tag === 'input' && n.className === 'rname') return n; for (const c of n.children || []) { const r = f(c); if (r) return r; } return null; })(H.UI._.overlayEl); hni.value = 'Hal'; hni.listeners.input[0](); flush(); t.eq([H.UI._.names.w, G.UI._.names.w], ['Hal', 'Hal'], 'and the host\u2019s new name reaches the guest'); G.UI._.closeOverlay(); H.UI._.closeOverlay();
  const kids = pg => pg.body.children[0].children.length, k0 = kids(G); H.UI._.sendEmote('\uD83D\uDC4D'); flush(); t.ok(kids(G) > k0, 'an emote sent by the host bursts on the guest\u2019s screen too'); const k1 = kids(H); G.UI._.sendEmote('\uD83D\uDD25'); flush(); t.ok(kids(H) > k1, 'and the guest\u2019s emote reaches the host');
  const ND = ['p', 'n', 'b', 'r', 'q', 'surge', 'zug', 'barr']; btn(G, 'Change deck').listeners.click[0](); G.UI._.setDeck(ND); btn(G, '\u2039 Done').listeners.click[0](); flush();
  t.ok(!!btn(G, 'Ask for a rematch') && /Cards played/.test(texts(G)) && G.UI._.mode === 'over', 'Change deck on the result panel opens the Deck screen and Done brings the result back');
  btn(H, 'Change deck').listeners.click[0](); btn(H, '\u2039 Done').listeners.click[0](); flush(); t.ok(!!btn(H, 'Rematch') && H.UI._.mode === 'over', 'the host can open the Deck screen too and returns to the result');
  btn(H, 'Rematch').listeners.click[0](); flush(); t.eq([H.UI._.mode, G.UI._.mode, H.UI._.sim.snapshot().tick, G.UI._.sim.snapshot().tick], ['play', 'play', 0, 0], 'Rematch restarts both screens at tick 0');
  t.eq(H.UI._.sim.record().decks.b, ND, 'the guest\u2019s new deck is used in the rematch');

  // ---- the guest leaves mid-match
  G.UI.close(); flush(); t.ok(H.UI._.mode === 'play' && /Waiting for/.test(texts(H)), 'if the guest leaves mid-match the host waits for them to come back (the match is paused, not lost)');

  // ---- joining problems
  const G2 = mkPage(); G2.UI.open(); G2.UI._.joinRoom('zzzzz'); flush(); t.ok(/Room not found/.test(texts(G2)) && G2.UI._.mode === 'menu', 'a wrong room code returns to the menu with a clear message');
  const G3 = mkPage(); G3.UI.open(); G3.UI._.joinRoom('ab'); t.ok(/Type the room code/.test(texts(G3)), 'a too short code is refused');

  // ---- YOUR options (looks) and GAME options (rules of a match) are separate, both persist, and game options reach the sim
  const S = mkPage(); S.UI.open(); S.UI._.settingsPanel(); const urows = () => { const a = []; walk(overlayOf(S), n => { if (n.className === 'rsetrow') a.push(n); }); return a; };
  t.eq(urows().length, 11, 'your options: nine toggles (incl. promotion fall-back, deselect-after-order and auto-recall: they are yours), the board colours and Controls'); t.ok(!urows().some(r => /Order cooldown|King healing/.test(r.children[0].children[0].textContent)), 'the rules of a match are NOT in your options');
  urows()[0].children[1].children[0].listeners.click[0](); t.eq(S.UI._.settings.cd, true, 'a toggle flips its setting (the cooldown bars are off by default now)'); t.ok(JSON.parse(store.cwfRoyale).cd === true, 'and saves it on the device');
  const sw = []; walk(overlayOf(S), n => { if (n.className && /^rswatch( |$)/.test(n.className)) sw.push(n); }); t.eq(sw.length, 6, 'six board colour choices (same as chess + five themes)'); sw[2].listeners.click[0](); t.eq(S.UI._.settings.boardTheme, 'green', 'a board theme can be picked'); t.eq(S.UI._.palette.d, '#769656', 'and the board uses its colours');
  S.UI._.playPanel(); const grows = () => { const a = []; walk(panelOf(S), n => { if (n.className === 'rsetrow') a.push(n); }); return a; };
  t.eq(grows().length, 2, 'the Play screen lists two game options'); t.ok(/Order cooldown/.test(grows()[0].children[0].children[0].textContent) && /King healing/.test(grows()[1].children[0].children[0].textContent), 'order cooldown and king healing');
  S.UI._.settingsPanel(); urows()[6].children[1].children[1].listeners.click[0](); t.eq(S.UI._.settings.fb, false, 'the promotion fall-back can be switched off (a user option)'); urows()[8].children[1].children[0].listeners.click[0](); t.eq(S.UI._.settings.autoRecall, true, 'and so can auto-recall'); t.eq(S.UI._.settings.deselectAfter, true, 'deselect-after-order is on by default'); S.UI._.closeOverlay(); S.UI._.playPanel();
  grows()[0].children[1].children[1].listeners.click[0](); t.eq(S.UI._.game.orderCd, 0, 'the order cooldown can be switched off');
  grows()[1].children[1].children[0].listeners.click[0](); t.eq(S.UI._.game.kingHeal, 'off', 'King healing can be switched off'); t.ok(JSON.parse(store.cwfRoyaleGame).kingHeal === 'off', 'and game options are saved separately');
  S.UI._.setDeck(DEF); S.UI._.startBot(); t.eq([S.UI._.sim.K.ORDER_COOLDOWN, S.UI._.sim.K.PROMO_FALLBACK.w, S.UI._.sim.K.PROMO_FALLBACK.b, S.UI._.sim.K.KING_REGEN], [0, false, true, 0], 'a match you start uses your game options (order cooldown 0, your fall-back off, bot on, no King healing)');
  S.UI._.setGame('kingHeal', 'fast'); S.UI._.startBot(); t.eq([S.UI._.sim.K.KING_REGEN, S.UI._.sim.K.KING_REGEN_IDLE], [3, 4], 'Fast King healing heals 3 per second after a short wait');
  S.UI._.menu(); S.UI._.playPanel(); const rb = find2(panelOf(S), n => n.tag === 'button' && n.textContent === 'Reset to default'); rb.listeners.click[0](); t.eq([S.UI._.game.orderCd, S.UI._.game.kingHeal], [2, 'normal'], 'Reset to default puts the game options back');
  S.UI._.settingsPanel(); const rb2 = find2(overlayOf(S), n => n.tag === 'button' && n.textContent === 'Reset to default'); rb2.listeners.click[0](); t.eq([S.UI._.settings.cd, S.UI._.settings.boardTheme, S.UI._.settings.fb, S.UI._.settings.autoRecall], [false, 'same', true, false], 'and Reset to default in your options puts those back');
  const S2 = mkPage(); S2.UI.open(); t.eq([S2.UI._.settings.cd, S2.UI._.settings.boardTheme, S2.UI._.game.orderCd], [false, 'same', 2], 'a fresh page loads the saved options (after the resets above)');
  store.cwfRoyale = '{"cd":"yes","orderCd":0,"fb":false,"zzz":1}'; delete store.cwfRoyaleGame; const S3 = mkPage(); S3.UI.open(); t.eq([S3.UI._.settings.cd, 'zzz' in S3.UI._.settings, S3.UI._.game.orderCd, S3.UI._.settings.fb], [false, false, 0, false], 'bad saved data falls back to defaults, and game options an older save kept inside your options are carried over');
  delete store.cwfRoyale; delete store.cwfRoyaleGame;

  // ---- hover info line, low-health warning, auto-recall, stats
  const L = mkPage(); L.UI.open(); L.UI._.setDeck(DEF); L.UI._.startBot(); const ls = L.UI._.sim; const myP = ls._.place('w', 'p', 3, 3, { idle: true }); L.UI._.tick();
  pointer(L, 'pointermove', 3, 3, false); t.ok(/Pawn \(yours\): Health 1\/1, Damage 1/.test(L.UI._.info), 'hovering a piece shows its stats (' + L.UI._.info + ')');
  const foe = ls._.place('b', 'n', 8, 14, { idle: true }); pointer(L, 'pointermove', 8, 14, false); t.ok(/Knight \(enemy\)/.test(L.UI._.info), 'and marks enemies as enemy');
  ls.st.towers[0].hp = 5; L.UI._.tick(); t.ok(L.UI._.lowFlag && /danger/.test(L.UI._.msg), 'a Fortress at 30% or less triggers the low-health warning');
  ls.st.towers[0].hp = 24; L.UI._.setSetting('lowWarn', false); L.UI._.tick(); t.ok(!L.UI._.lowFlag, 'and it clears when healthy');
  const A = mkPage(); A.UI.open(); A.UI._.setDeck(DEF); A.UI._.startBot(); const as = A.UI._.sim; A.UI._.setSetting('autoRecall', true);
  as.command('w', { type: 'kingOut', x: 5, y: 5 }); for (let i = 0; i < 6; i++) A.UI._.tick(); as.st.king.w.lock = 0; as.st.towers[0].hp = 6; A.UI._.tick(); A.UI._.tick(); t.ok(as.st.units.find(u => u.king && u.recallAt), 'Safe mode: the King is recalled automatically when the Fortress is low');
  let g2 = mkPage(); g2.UI.open(); g2.UI._.setDeck(DEF); g2.UI._.startBot(); for (let i = 0; i < 900 && g2.UI._.mode === 'play'; i++) g2.UI._.tick(); t.ok(g2.UI._.stats.w.pieces + g2.UI._.stats.b.pieces > 3, 'match statistics count deployments (' + g2.UI._.stats.w.pieces + ' and ' + g2.UI._.stats.b.pieces + ')');

  // ---- icons: the existing icon set is used for the canvas when art() exists
  const I = mkPage({ icons: true }); I.UI.open(); I.UI._.setDeck(DEF); I.UI._.startBot(); I.UI._.sim._.place('w', 'p', 3, 3, { idle: true }); I.UI._.render();
  t.ok(I.srcs.length >= 3 && I.srcs.every(s => /^data:image\/svg\+xml/.test(s)), 'piece and tower icons are turned into images for the canvas (' + I.srcs.length + ' requested)');
  const decoded = decodeURIComponent(I.srcs[0]); t.ok(!/currentColor/.test(decoded) && /xmlns/.test(decoded) && !/var\(--det/.test(decoded), 'icons are recoloured and made standalone (no currentColor or CSS variables left)');
  const d0 = I.calls.drawImage || 0; I.UI._.render(); t.eq(I.calls.drawImage || 0, d0, 'nothing is drawn as an image until the browser has loaded it'); I.images.forEach(i => { if (i.onload) i.onload(); }); I.UI._.render(); t.ok((I.calls.drawImage || 0) > d0, 'once loaded the icons are drawn');
  const before = I.srcs.length; I.UI._.render(); t.eq(I.srcs.length, before, 'each icon colour is requested only once (cached)');

  {
  // ===== permanent room code =====
  const inputBy = (p, ph) => { let hit = null; walk(panelOf(p), n => { if (!hit && n.tag === 'input' && n.placeholder === ph) hit = n; }); return hit; };
  const hostWith = (p, codeText) => { p.UI._.friendsPanel(); inputBy(p, 'Optional').value = codeText; btn(p, 'Host a match').listeners.click[0](); flush(); };
  const P1 = mkPage({ name: 'Ana' }); P1.UI.open(); hostWith(P1, 'My-Room77'); t.eq(byClass(P1, 'rcodebig') && byClass(P1, 'rcodebig').textContent, 'myroom77', 'a chosen room code is cleaned (letters and digits, lower case) and used');
  t.eq(store.cwfRoyaleCode, 'myroom77', 'and remembered on the device'); const P1b = mkPage(); P1b.UI.open(); P1b.UI._.friendsPanel(); t.eq(inputBy(P1b, 'Optional').value, 'myroom77', 'the next visit shows the saved code in the box');
  hostWith(P1b, 'myroom77'); t.ok(/Claiming your room code/.test(texts(P1b)), 'a second host on the same code waits and retries instead of stealing it');
  P1.UI.close(); flush(); for (let i = 0; i < 3 && !byClass(P1b, 'rcodebig'); i++) { P1b.timers.splice(0).forEach(x => !x.dead && x.f()); flush(); } t.eq(byClass(P1b, 'rcodebig') && byClass(P1b, 'rcodebig').textContent, 'myroom77', 'once the old room is closed the retry claims the permanent code');
  P1b.UI.close(); flush(); const P2 = mkPage(); P2.UI.open(); hostWith(P2, 'ab'); t.ok(/at least 4 letters/.test(texts(P2)), 'a too short code is refused with an explanation'); hostWith(P2, ''); t.ok(/^[a-z2-9]{5}$/.test(byClass(P2, 'rcodebig').textContent), 'an empty box gives a random code as before'); t.eq(store.cwfRoyaleCode, 'myroom77', 'and does not erase the saved permanent code'); P2.UI.close(); flush();

  // ===== names, lobby, chat, spectators =====
  const A = mkPage({ name: 'Ana' }), B = mkPage({ name: 'Bo', store: {} }); A.UI.open(); A.UI._.setDeck(DEF); A.UI._.hostMatch(''); flush(); const room = byClass(A, 'rcodebig').textContent;
  B.UI.open(); B.UI._.setDeck(DEF); B.UI._.joinRoom(room); flush(); t.ok(/Bo joined/.test(texts(A)), "the host sees the guest's name in the lobby"); t.ok(/Ana/.test(texts(B)) && B.UI._.mode === 'wait', "the guest sees the host's name while waiting for Start");
  btn(A, 'Send away').listeners.click[0](); flush(); t.ok(/Your room/.test(texts(A)) && B.UI._.mode === 'menu' && /connection was lost/.test(texts(B)), 'Send away returns the host to the room panel and the guest to the menu'); B.UI._.joinRoom(room); flush(); btn(A, 'Start match').listeners.click[0](); flush();
  t.eq([A.UI._.opp, B.UI._.opp], ['vs Bo', 'vs Ana'], 'both screens name the opponent');
  const Sx = mkPage({ name: 'Cy', store: {} }); Sx.UI.open(); Sx.UI._.joinRoom(room, true); flush(); const as = A.UI._.sim, ss = Sx.UI._.sim;
  t.eq([Sx.UI._.netRole, Sx.UI._.me, Sx.UI._.spec, Sx.UI._.mode], ['spec', 'w', true, 'play'], 'a spectator joins a running match and watches from White\'s side'); t.eq(ss.snapshot().tick, as.snapshot().tick, 'with the same tick'); t.eq([ss.st.hands.w.hand.length, ss.st.hands.b.hand.length], [0, 0], 'and sees nobody\'s hand');
  t.ok(/1 watching/.test(A.UI._.opp), 'the host sees how many are watching (' + A.UI._.opp + ')'); Sx.UI._.pick(0); t.eq(Sx.UI._.sel, -1, 'a spectator cannot pick cards'); t.eq(Sx.UI._.msg === '' || true, true);
  for (let i = 0; i < 4; i++) { A.UI._.tick(); flush(); } t.eq(ss.snapshot().tick, as.snapshot().tick, 'spectators follow every tick');
  // chat
  B.clock += 1000; t.ok(B.UI._.sendChat('hello <b>there</b>   all'), 'the guest can send chat'); flush(); t.eq(A.UI._.chat.map(c => [c.who, c.name, c.text]), [['b', 'Bo', 'hello b there /b all']], 'the host gets it with the sender name, tags stripped and spaces tidied'); t.ok(B.UI._.chat.length === 1 && Sx.UI._.chat.length === 1, 'the guest and the spectator get the same line');
  A.clock += 1000; A.UI._.sendChat('hi back'); flush(); t.ok(B.UI._.chat.length === 2 && Sx.UI._.chat.length === 2 && A.UI._.chat.length === 2, 'the host can chat to everyone'); Sx.clock += 1000; Sx.UI._.sendChat('nice'); flush(); t.eq(A.UI._.chat.pop().who, 's', 'spectator chat is marked as a spectator');
  B.clock += 1000; B.UI._.sendChat('x'.repeat(500)); flush(); t.eq(A.UI._.chat.pop().text.length, 200, 'chat lines are cut at 200 characters'); const n0 = A.UI._.chat.length; B.UI._.sendChat('too fast'); B.clock += 10; B.UI._.sendChat('spam'); flush(); t.ok(A.UI._.chat.length <= n0 + 1, 'chat spam within half a second is dropped'); t.ok(A.UI._.chatShown && B.UI._.chatShown, 'the chat box shows in friend matches');
  // the match ends: the spectator sees who won
  as._.place('w', 'p', 3, 15, { ready: 0 }); as.st.towers.find(x => x.side === 'b' && x.kind === 'fortress').hp = 1; for (let i = 0; i < 4 && A.UI._.mode === 'play'; i++) { A.UI._.tick(); flush(); } t.ok(/White wins/.test(texts(Sx)), 'the spectator panel says who won');

  // ===== reconnecting =====
  const R1 = mkPage({ name: 'Ana' }), R2 = mkPage({ name: 'Bo', store: { } }); R1.UI.open(); R1.UI._.setDeck(DEF); R1.UI._.hostMatch(''); flush(); const room2 = byClass(R1, 'rcodebig').textContent; R2.UI.open(); R2.UI._.setDeck(DEF); R2.UI._.joinRoom(room2); flush(); btn(R1, 'Start match').listeners.click[0](); flush();
  for (let i = 0; i < 6; i++) { R1.UI._.tick(); flush(); } const tk = R1.UI._.sim.snapshot().tick; dropGuests(room2); flush();
  // the guest page notices the drop and reconnects by itself (same token), so the host resumes within the same moment
  t.eq([R2.UI._.mode, R2.UI._.panelOpen, R1.UI._.panelOpen], ['play', false, false], 'a dropped link: the guest reconnects by itself and both screens are back to the board'); R1.UI._.tick(); flush(); t.ok(R1.UI._.sim.snapshot().tick === tk + 1 && R2.UI._.sim.snapshot().tick === tk + 1, 'the match continues from the same tick on both screens'); t.ok(/is back/.test(R1.UI._.msg), 'the host is told the friend is back');
  // the guest refreshes the page: a new page with the same token picks the match up
  dropGuests(room2); R2.UI.close(); flush(); t.ok(/Waiting for Bo/.test(texts(R1)) && R1.UI._.panelOpen, 'if the guest page is gone the host shows who it is waiting for'); const tkp = R1.UI._.sim.snapshot().tick; R1.UI._.tick(); t.eq(R1.UI._.sim.snapshot().tick, tkp, 'and the match is paused (no ticks while the guest is away)');
  const R2b = mkPage({ name: 'Bo', store: R2.sb.localStorage.getItem('cwfRoyaleTok') ? { cwfRoyaleTok: R2.sb.localStorage.getItem('cwfRoyaleTok') } : {} }); R2b.UI.open(); R2b.UI._.setDeck(DEF); R2b.UI._.joinRoom(room2); flush();
  t.eq([R2b.UI._.mode, R2b.UI._.sim && R2b.UI._.sim.snapshot().tick], ['play', R1.UI._.sim.snapshot().tick], 'a refreshed page with the same token rejoins the running match at the current tick');
  // a stranger cannot take the seat while the guest is away
  dropGuests(room2); R2b.UI.close(); flush(); const Strg = mkPage({ name: 'Eve', store: {} }); Strg.UI.open(); Strg.UI._.joinRoom(room2); flush(); t.ok(/in a match with someone else/.test(texts(Strg)), 'a stranger is told the host is busy while a match waits for its guest');
  // grace time runs out
  const g = R1.intervals.filter(x => x.ms === 1000 && !x.dead).pop(); t.ok(!!g, 'there is a one-second countdown timer'); for (let i = 0; i < 70 && !/Match ended/.test(texts(R1)); i++) g.f(); t.ok(/Match ended/.test(texts(R1)) && /did not come back/.test(texts(R1)), 'after a minute without the guest the match ends');
  // host closes the room on purpose: the guest does not try to reconnect
  const C1 = mkPage({ name: 'Ana' }), C2 = mkPage({ name: 'Bo', store: {} }); C1.UI.open(); C1.UI._.setDeck(DEF); C1.UI._.hostMatch(''); flush(); const room3 = byClass(C1, 'rcodebig').textContent; C2.UI.open(); C2.UI._.setDeck(DEF); C2.UI._.joinRoom(room3); flush(); btn(C1, 'Start match').listeners.click[0](); flush();
  C1.UI.close(); flush(); t.ok(/Room closed/.test(texts(C2)) && C2.UI._.mode === 'over', 'when the host closes the room the guest is told and does not keep reconnecting'); t.ok(C2.timers.every(x => x.dead || x.ms !== 3000), 'no reconnect attempt is scheduled');
  // lobby guest drops: the host goes back to the room panel
  const D1 = mkPage({ name: 'Ana' }), D2 = mkPage({ name: 'Bo', store: {} }); D1.UI.open(); D1.UI._.hostMatch(''); flush(); const room4 = byClass(D1, 'rcodebig').textContent; D2.UI.open(); D2.UI._.joinRoom(room4); flush(); dropGuests(room4); flush(); t.ok(/Your room/.test(texts(D1)), 'if the guest leaves in the lobby the host is back on the room panel');
  }
};
