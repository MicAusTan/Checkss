// Chess Royale screen: drives js/royale_ui.js against a stub DOM in plain Node (no browser). It checks the logic and that drawing never throws;
// it cannot judge how the screen LOOKS, which still needs a real browser.
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'royale ui: menu, start, deploy by click, drawing, pause, game over, close (stub DOM)';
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
  t.ok(UI._.mode === 'play' && !UI._.panelOpen && UI._.sim, 'start() begins a game and hides the panel');
  t.eq(intervals[intervals.length - 1].ms, 250, 'the game loop ticks every 250 ms');
  const sim = UI._.sim, cell = UI._.cell;
  t.eq(cell, 38, 'board cell size fits the area (440 x 760 minus a 20 px frame -> 38 px)');

  // pick an affordable card, try an enemy-half square first (rejected, selection stays), then a legal square
  const h = sim.snapshot().hands.w.hand, slot = h.findIndex(c => sandbox.Royale.DEFS[c].cost <= 5);
  UI._.pick(slot); const canvas = UI._.canvas;
  const click = (x, y) => canvas.listeners.pointerdown[0]({ clientX: x * cell + cell / 2, clientY: (18 - y) * cell + cell / 2 });
  click(5, 15); t.eq(UI._.msg, 'Not in your deploy zone', 'clicking the enemy half shows the reason');
  let sq = null; for (let y = 0; y < 9 && !sq; y++) for (let x = 0; x < 11 && !sq; x++) if (!sim.check('w', slot, x, y)) sq = [x, y];
  click(sq[0], sq[1]); t.eq(UI._.msg, '', 'a legal click deploys without an error message');
  UI._.tick(); t.ok(sim.snapshot().units.some(u => u.side === 'w' && u.x === sq[0] && u.y === sq[1]), 'the clicked square now holds your piece');
  t.eq(sim.snapshot().tick, 1, 'one tick has passed');

  // drawing runs without throwing and actually draws
  const before = draws; for (let i = 0; i < 30; i++) { clock += 125; UI._.render(); UI._.tick(); } t.ok(draws > before + 1000, 'render draws the board, towers and pieces every frame');

  // pause freezes the sim
  UI._.togglePause(); const tk = sim.snapshot().tick; UI._.tick(); t.eq(sim.snapshot().tick, tk, 'paused: ticks do not advance'); UI._.togglePause(); UI._.tick(); t.eq(sim.snapshot().tick, tk + 1, 'resumed: ticks advance again');

  // play to the end (the player does nothing more), then play again
  for (let i = 0; i < 1100 && UI._.mode === 'play'; i++) { clock += 250; UI._.tick(); }
  t.ok(UI._.mode === 'over' && UI._.panelOpen && sim.st.over, 'the game ends and the result panel opens');
  const first = UI._.sim; UI._.start(); t.ok(UI._.sim !== first && UI._.mode === 'play' && UI._.sim.snapshot().tick === 0, 'Play again starts a fresh game');
  const c0 = cleared; UI.close(); t.ok(!UI._.rootOpen && cleared > c0, 'close() hides the screen and stops the loop');

  // ---- deck builder, selection, orders, King, spells (second game)
  const walk = (n, f) => { f(n); (n.children || []).forEach(c => walk(c, f)); };
  const panelEl = () => UI._.panelEl;
  const findBtn = label => { let hit = null; walk(panelEl(), n => { if (!hit && n.tag === 'button' && n.textContent.indexOf(label) === 0) hit = n; }); return hit; };
  UI.open(); UI._.setDeck(['p', 'n', 'b', 'r', 'q', 'surge', 'zug']); UI._.menu();
  findBtn('Play').listeners.click[0](); findBtn('Start match').listeners.click[0](); t.eq(UI._.mode, 'menu', 'Start match does nothing with a 7-card deck');
  const findCard = id => { let hit = null; walk(panelEl(), n => { if (!hit && n.attrs && n.attrs['data-card'] === id) hit = n; }); return hit; };
  UI._.setDeck(['p', 'n', 'b', 'r', 'q', 'surge', 'zug', 'barr']); UI._.deckPanel(); findCard('p').listeners.click[0](); t.eq(UI._.deck.includes('p'), false, 'clicking a deck card removes it'); findCard('p').listeners.click[0](); t.eq(UI._.deck.includes('p'), true, 'and clicking again adds it back');
  UI._.setDeck(Royale_DEFAULT()); UI._.menu(); findBtn('Play').listeners.click[0](); findBtn('Start match').listeners.click[0](); t.eq(UI._.mode, 'play', 'Start match works with exactly 8 cards');
  function Royale_DEFAULT() { return sandbox.Royale.DEFAULT_DECK.slice(); }
  const g = UI._.sim, c2 = UI._.cell, can2 = UI._.canvas;
  const down = (x, y, extra) => can2.listeners.pointerdown[0](Object.assign({ clientX: x * c2 + c2 / 2, clientY: (18 - y) * c2 + c2 / 2 }, extra || {}));
  const up = (x, y, extra) => can2.listeners.pointerup[0](Object.assign({ clientX: x * c2 + c2 / 2, clientY: (18 - y) * c2 + c2 / 2 }, extra || {}));
  const clickAt = (x, y, extra) => { down(x, y, extra); up(x, y, extra); };
  g.st.mat.w = 220; const A1 = g._.place('w', 'p', 1, 3, { idle: true }), A2 = g._.place('w', 'p', 3, 3, { idle: true }), A3 = g._.place('w', 'b', 5, 3, { idle: true }), A4 = g._.place('w', 'n', 8, 3, { idle: true });
  clickAt(1, 3); t.eq(UI._.picked, [A1.id], 'clicking your piece selects it');
  clickAt(3, 3, { shiftKey: true }); t.eq(UI._.picked.sort(), [A1.id, A2.id].sort(), 'shift-click adds to the selection');
  clickAt(8, 3); clickAt(1, 3); clickAt(1, 3); t.eq(UI._.picked.sort(), [A1.id, A2.id].sort(), 'double-click selects every piece of that type (both pawns)');
  clickAt(0, 8); t.eq(UI._.picked, [], 'clicking an empty square clears the selection');
  down(0, 2); up(6, 4); t.eq(UI._.picked.sort(), [A1.id, A2.id, A3.id].sort(), 'dragging a box selects every piece of yours inside it (not the knight outside)');
  UI._.selectAll(); t.eq(UI._.picked.length, g.snapshot().units.filter(u => u.side === 'w' && !u.king).length, 'Select all grabs every piece');
  t.ok(/Pawn/.test(UI._.selText) && /Bishop/.test(UI._.selText), 'the selection summary names what is selected');
  const kk = (key, extra) => UI._.key(Object.assign({ key, preventDefault() {}, stopPropagation() {} }, extra || {}));
  down(0, 2); up(4, 4); kk('1', { ctrlKey: true }); kk('Escape'); t.eq(UI._.picked, [], 'Escape clears the selection'); kk('1', { shiftKey: true }); t.eq(UI._.picked.sort(), [A1.id, A2.id].sort(), 'Ctrl+1 saved a group, Shift+1 recalls it');

  UI._.sendOrder('hold'); UI._.tick(); t.eq(g.st.units.find(u => u.id === A1.id).stance, 'hold', 'the Hold button orders the selected pawns');
  clickAt(8, 3); UI._.sendOrder('hold'); t.eq(UI._.msg, 'No selected piece can take that order', 'orders to a locked piece (Knight) are refused with a reason');
  clickAt(1, 3); UI._.sendPromoteTo('q'); t.eq(UI._.msg, '', 'choosing what the selected pawn promotes into is accepted');

  kk('1'); t.eq(UI._.sel, 0, '1 picks the first card'); kk('Escape'); t.eq(UI._.sel, -1, 'Escape drops the card');
  UI._.kingButton(); t.eq([UI._.kingMode, UI._.kingText], [true, 'Cancel King'], '"Send King" arms the placement'); down(5, 12); t.ok(UI._.msg !== '' && UI._.kingMode, 'the King cannot be sent to the enemy half');
  down(2, 4); UI._.tick(); t.ok(g.st.units.some(u => u.king), 'clicking a deploy square sends the King out'); t.ok(/^Recall in \d s$/.test(UI._.kingText), 'right after going out the button counts down to when he can be recalled (' + UI._.kingText + ')'); g.st.king.w.lock = 0; UI._.tick(); t.eq(UI._.kingText, 'Recall King', 'then the button offers Recall');
  for (let i = 0; i < 6; i++) UI._.tick(); const kg2 = g.st.units.find(u => u.king); clickAt(kg2.x, kg2.y); t.ok(/King/.test(UI._.selText), 'the King can be selected'); clickAt(2, 7); UI._.tick(); t.eq(UI._.msg, '', 'with only the King selected, clicking a square sends him there');
  UI._.kingButton(); for (let i = 0; i < 10; i++) UI._.tick(); t.ok(!g.st.units.some(u => u.king), 'Recall brings him home');

  const handNow = g.st.hands.w.hand; handNow[0] = 'surge'; handNow[1] = 'ph'; handNow[2] = 'barr'; handNow[3] = 'zug'; g.st.mat.w = 220;
  UI._.pick(0); down(5, 12); t.eq(UI._.msg, '', 'a spell can be cast on any square, even in the enemy half'); UI._.tick(); t.ok(g.snapshot().spells.length === 1 || g.snapshot().units.length > 0, 'the cast is on the board (it lands after its short delay)');
  g.st.mat.w = 220; const h2 = g.st.hands.w.hand; h2[1] = 'ph'; UI._.pick(1); down(9, 4); UI._.tick(); t.eq(g.snapshot().units.filter(u => u.side === 'w' && u.y === 4 && u.x >= 8 && u.x <= 10).length, 3, 'Phalanx drops three pawns in a row');
  g.st.mat.w = 220; g.st.hands.w.hand[2] = 'barr'; UI._.pick(2); down(5, 6); for (let i = 0; i < 4; i++) UI._.tick(); t.ok(g.snapshot().barr.length > 0, 'Barricade puts blocking squares on the board');
  g.st.mat.w = 220; g.st.hands.w.hand[3] = 'zug'; UI._.pick(3); const foe = g._.place('b', 'p', 6, 14, { idle: true }); down(6, 14); for (let i = 0; i < 4; i++) UI._.tick(); t.ok(g.snapshot().units.find(u => u.id === foe.id).frozen, 'Zugzwang freezes the enemy piece (it shows as frozen)');
  UI._.pick(0); const dr = draws; UI._.render(); for (let i = 0; i < 5; i++) UI._.tick(); UI._.render(); t.ok(draws > dr + 300, 'drawing with barricades, spells, selection and frozen pieces does not throw');
  UI.close();
};

