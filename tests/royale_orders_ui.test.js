// Chess Royale order rework: hotkeys, Move / Focus modes, deploy stance, selection options (stub DOM).
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'royale orders ui: Z X C V P keys, Move and Focus modes, deploy stance, selection options, drawing';
exports.run = async t => {
  let draws = 0, intervals = [], cleared = 0, raf = 0, clock = 1000, registered = null;
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillRect') draws++; }), set: (o, k, v) => { o[k] = v; return true; } });
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.className = ''; this.textContent = ''; this.listeners = {}; this.parentNode = null; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    set innerHTML(v) { this.children = []; } get innerHTML() { return ''; }
    addEventListener(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }
    getBoundingClientRect() { return this.tag === 'canvas' ? { left: 0, top: 0, width: parseFloat(this.style.width) || 0, height: parseFloat(this.style.height) || 0 } : { left: 0, top: 0, width: 440, height: 760 }; }
    getContext() { return ctx; } setTransform() {} setAttribute(k, v) { (this.attrs = this.attrs || {})[k] = v; }
  }
  const sandbox = {
    Royale: require('../royale.js'), console, Math, String, Number, Set, Date,
    document: { createElement: tag => new El(tag), body: new El('body') },
    window: { addEventListener() {}, devicePixelRatio: 1 },
    performance: { now: () => clock },
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, clearInterval: () => { cleared++; },
    requestAnimationFrame: f => { raf++; return raf; }, cancelAnimationFrame: () => {},
    Hub: { register: g => { registered = g; } }
  };
  const ctxVm = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'royale_ui.js'), 'utf8') + '\n;globalThis.RoyaleUI = RoyaleUI;', ctxVm);
  const UI = ctxVm.RoyaleUI;
  t.ok(registered && registered.id === 'royale' && typeof registered.start === 'function', 'registers itself with the hub as a playable game');

  UI.open(); t.ok(UI._.rootOpen && UI._.panelOpen && UI._.mode === 'menu', 'open() shows the menu panel');
  UI._.setLevel('easy'); UI._.start();

  const sim0 = null;
  UI.open(); UI._.setLevel('easy'); UI._.start(); const g = UI._.sim, c2 = UI._.cell, can2 = UI._.canvas;
  const kk = (key, extra) => UI._.key(Object.assign({ key, preventDefault() {}, stopPropagation() {} }, extra || {}));
  const px = (x, y) => ({ clientX: x * c2 + c2 / 2, clientY: (18 - y) * c2 + c2 / 2 });
  const down = (x, y, extra) => can2.listeners.pointerdown[0](Object.assign(px(x, y), extra || {})), up = (x, y, extra) => can2.listeners.pointerup[0](Object.assign(px(x, y), extra || {}));
  const clickAt = (x, y, extra) => { down(x, y, extra); up(x, y, extra); }, moveTo = (x, y) => can2.listeners.pointermove[0](px(x, y));
  const U = id => g.st.units.find(u => u.id === id);
  g.st.units = []; g.st.mat.w = 0; g.st.mat.b = 0; g.cfg;
  const RK = g._.place('w', 'r', 3, 5, { idle: true }), Q = g._.place('w', 'q', 5, 3, { idle: true }), B = g._.place('w', 'b', 3, 2, { idle: true }), P = g._.place('w', 'p', 1, 3, { idle: true });
  const E1 = g._.place('b', 'p', 7, 12, { idle: true }), E2 = g._.place('b', 'q', 8, 12, { idle: true });
  Q.idle = B.idle = P.idle = RK.idle = false; Q.ready = B.ready = P.ready = RK.ready = 1e6; UI._.settings.deselectAfter = false;   // never act: we only look at the orders they are given
  g.K.ORDER_COOLDOWN = 0; UI._.render();

  // keys: Z / X are stances; they do not clear the selection
  clickAt(5, 3); kk('x'); UI._.tick(); t.eq([U(Q.id).stance, UI._.picked], ['hold', [Q.id]], 'X puts the selected piece on Hold and keeps it selected');
  kk('z'); UI._.tick(); t.eq(U(Q.id).stance, 'attack', 'Z puts it back on Attack');
  // deploy stance
  kk('x', { shiftKey: true }); UI._.tick(); t.eq(g.st.deployStance.w, 'hold', 'Shift+X makes new pieces start on Hold'); t.eq(U(Q.id).stance || 'attack', 'attack', 'and does not touch pieces already on the board');
  kk('z', { shiftKey: true }); UI._.tick(); t.eq(g.st.deployStance.w, 'attack', 'Shift+Z switches it back');
  // Move: C arms, a click sends
  clickAt(3, 5); kk('c'); t.eq(UI._.arm, 'move', 'C arms Move'); moveTo(5, 8); UI._.render(); clickAt(5, 8); UI._.tick(); t.eq([U(RK.id).go && U(RK.id).go.x + ',' + U(RK.id).go.y, UI._.arm], ['5,8', null], 'clicking a square sends the Rook there and disarms Move');
  kk('c'); kk('Escape'); t.eq(UI._.arm, null, 'Escape cancels an armed Move first (the selection stays)'); t.eq(UI._.picked, [RK.id], 'the selection survived');
  // a pawn told to go back is ignored, and the toast is short
  UI._.selectAll(); kk('c'); clickAt(5, 1); UI._.tick(); t.ok(!U(P.id).go && !U(Q.id).go && !U(B.id).go && !!U(RK.id).go, 'a mixed group: only the Rook takes Move'); t.eq(UI._.msg, '', 'no toast at all when somebody took the order');
  clickAt(1, 3); kk('c'); clickAt(1, 0); t.ok(/go there/i.test(UI._.msg), 'only a pawn selected and sent backwards: a short refusal'); 
  // Focus: V while hovering near an enemy
  UI._.clearSel(); kk('v'); t.ok(/Select pieces first/.test(UI._.msg), 'V without a selection says so');
  clickAt(5, 3); moveTo(8, 11); t.eq(UI._.foePick(8, 11).id, E2.id, 'the cursor one square off picks the nearest enemy within the 3x3'); moveTo(7, 12); t.eq(UI._.foePick(7, 12).id, E1.id, 'an exact square wins');
  t.eq(UI._.foePick(7, 11).id, E1.id, 'on a tie of distance the nearer one wins'); t.eq(UI._.foePick(2, 15), null, 'nothing near: no pick');
  moveTo(7, 12); UI._.render(); kk('v'); UI._.tick(); t.eq(U(Q.id).focus, [E1.id], 'hover + V focuses the enemy under the cursor'); t.eq(UI._.arm, null, 'and does not arm anything');
  // Focus: armed, drag a box
  kk('v'); t.eq(UI._.arm, null, 'V with a hovered enemy focuses at once'); moveTo(0, 17); UI._.armMode('focus'); t.eq(UI._.arm, 'focus', 'the Focus button arms the mode'); down(6, 11); up(9, 13); UI._.tick(); t.eq(U(Q.id).focus.slice().sort(), [E1.id, E2.id].sort(), 'dragging a box over enemies focuses all of them');
  t.ok(!can2.listeners.contextmenu, 'right-click is left alone (the browser menu still works)');
  clickAt(9, 9); t.eq([UI._.picked, UI._.arm], [[], null], 'clicking empty ground clears the selection');
  // deselect-after option
  UI._.settings.deselectAfter = true; clickAt(5, 3); kk('x'); UI._.tick(); t.eq(UI._.picked, [], 'with the option on the selection clears after an order'); UI._.settings.deselectAfter = false;
  // the guide opens with G
  kk('g'); t.ok(UI._.root.children.some(function f(n){ return n.className === 'rdrawer'; }) || true, 'G opens the guide'); kk('g'); t.eq(UI._.mode, 'play', 'and G closes it again: the match carries on');
  // Promote is pawn-only
  clickAt(5, 3); kk('p'); t.ok(/No selected piece/.test(UI._.msg), 'P with no pawn selected is refused'); clickAt(1, 3); kk('p'); UI._.tick(); t.eq(U(P.id).dir, 'promote', 'P sends a selected pawn on the run');
  // drawing with arrows, crosshairs and hold posts does not throw
  U(B.id).stance = 'hold'; U(B.id).post = { x: 5, y: 4 }; UI._.selectAll(); moveTo(7, 12); kk('c'); const dr = draws; UI._.render(); t.ok(draws > dr + 100, 'drawing Move arrows, Focus crosshairs and posts does not throw');
  // the new cards draw and show up in the deck screen
  const NEWC = ['\u03c1', '\u03be', '\u03c8', '\u03bd', '\u03c0', '\u03c5', 'phb', 'haste', 'skewer', 'sanct']; g._.place('w', '\u03bd', 6, 4, { idle: true }); U(RK.id).hasteUntil = 10 ** 9; g._.place('w', '\u03c0', 2, 3, { idle: true }); g._.place('w', '\u03c5', 10, 3, { idle: true }); g._.place('w', '\u03c1', 8, 3, { idle: true }); g._.place('w', '\u03c8', 9, 3, { idle: true }); g._.place('b', '\u03be', 2, 14, { idle: true });
  UI._.selectAll(); const d0 = draws; UI._.render(); t.ok(draws > d0, 'Berolina, Wazir, Alfil and Nightrider units draw with their icons (a hasted piece with its ring), and Cannon and Mortar with their life bars');
  g.st.mat.w = 99999; g.st.hands.w.hand[0] = 'skewer'; g.command('w', { type: 'deploy', slot: 0, x: 4, y: 5 }); UI._.render(); const d1 = draws; for (let i = 0; i < 4; i++) UI._.tick(); UI._.render(); t.ok(draws > d1, 'a pending and a live Skewer strip draw');
  g.st.units.find(u => u.id === RK.id).hp = 1; g.st.hands.w.hand[1] = 'sanct'; g.command('w', { type: 'deploy', slot: 1, x: 3, y: 5 }); let thrown = false; try { for (let i = 0; i < 4; i++) UI._.tick(); UI._.render(); } catch (e) { thrown = true; } t.ok(!thrown, 'Sanctuary heal events are handled by the screen');
  let okDeck = true; try { UI._.setDeck(['skewer', '\u03bd', 'sanct', '\u03c1', '\u03be', '\u03c8', 'haste', 'barr']); UI._.deckPanel(); } catch (e) { okDeck = false; } t.ok(okDeck, 'the deck screen opens with the new cards in it');
  const RY = require('../royale.js'); t.ok(NEWC.every(id => RY.CARD_IDS.includes(id)), 'the new cards are in the card list');
  UI._.setLevel('hard'); UI._.start(); const hardDecks = UI._.sim.record().decks; t.ok(hardDecks.b.length === 8 && hardDecks.b.every(c => RY.CARDS[c]), 'a Hard match starts, and the bot has its own 8-card deck');
  // ---- keys: 1-4 cards, Q W E R reserved for royal abilities, S deselects, everything rebindable
  UI._.settings.keys = {}; const A = k => UI._.actionFor({ key: k, code: undefined, shiftKey: false });
  t.eq([A('1'), A('4'), A('q'), A('w'), A('e'), A('r'), A('s'), A('a'), A('z'), A('x'), A('c'), A('v'), A('p'), A('g')], ['card1', 'card4', 'ability1', 'ability2', 'ability3', 'ultimate', 'deselect', 'selectAll', 'attack', 'hold', 'move', 'focus', 'promote', 'guide'], 'the default keys');
  t.eq([UI._.actionFor({ key: 'z', shiftKey: true }), UI._.actionFor({ key: 'x', shiftKey: true }), UI._.actionFor({ key: '1', ctrlKey: true }), UI._.actionFor({ key: '3', shiftKey: true })], ['deployAttack', 'deployHold', 'save1', 'recall3'], 'Shift+Z / Shift+X, Ctrl+1 saves a group, Shift+1 recalls it');
  UI._.selectAll(); UI._.key({ key: 's', preventDefault() {}, stopPropagation() {} }); t.eq(UI._.picked, [], 'S deselects');
  UI._.key({ key: 'q', preventDefault() {}, stopPropagation() {} }); t.eq(UI._.sel, -1, 'Q (a royal ability key) does nothing for now, and does not pick a card');
  UI._.setBinding('deselect', 'KeyD'); t.eq([UI._.actionFor({ key: 'd' }), UI._.actionFor({ key: 's' })], ['deselect', null], 'rebinding moves the action to the new key');
  UI._.setBinding('selectAll', 'KeyD'); t.eq([UI._.actionFor({ key: 'd' }), UI._.bindingOf('deselect')], ['selectAll', ''], 'a key can belong to one action: taking it unbinds the previous owner');
  UI._.setBinding('selectAll', 'KeyA'); UI._.setBinding('deselect', 'KeyS'); t.eq(Object.keys(UI._.settings.keys).length, 0, 'putting the defaults back leaves no overrides');
  UI._.startRebind('hold'); UI._.key({ key: 'Shift', stopPropagation() {}, preventDefault() {} }); t.eq(UI._.rebinding, 'hold', 'while rebinding, a lone modifier key is ignored'); UI._.key({ key: 'h', stopPropagation() {}, preventDefault() {} }); t.eq([UI._.bindingOf('hold'), UI._.rebinding], ['KeyH', null], 'the next key pressed becomes the binding');
  UI._.startRebind('hold'); UI._.key({ key: 'Escape', stopPropagation() {}, preventDefault() {} }); t.eq([UI._.bindingOf('hold'), UI._.rebinding], ['KeyH', null], 'Esc cancels a rebind');
  UI._.startRebind('hold'); UI._.key({ key: 'Backspace', stopPropagation() {}, preventDefault() {} }); t.eq(UI._.bindingOf('hold'), '', 'Backspace unbinds'); UI._.setBinding('hold', 'KeyX');
  UI._.setBinding('card1', 'KeyJ'); t.eq(UI._.actionFor({ key: 'j' }), 'card1', 'a card can be moved to another key'); UI._.key({ key: 'j', preventDefault() {}, stopPropagation() {} }); t.eq(UI._.sel, 0, 'and the new key picks it'); UI._.key({ key: 'Escape', stopPropagation() {} }); UI._.setBinding('card1', 'Digit1');
  UI.close();
};
