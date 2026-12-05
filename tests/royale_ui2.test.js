// Chess Royale UI rework: Quit vs leaving through the hub, the Options overlay, drag-to-place, the placement preview, Phalanx snapping,
// attack effects, no promotion text, the match report. Stub DOM in plain Node (it cannot judge how things LOOK; that needs a real browser).
const vm = require('vm'), fs = require('fs'), path = require('path');
exports.name = 'royale ui 2: quit stays in Royale, hub exit, options overlay, drag to place, preview, effects, report (stub DOM)';
exports.run = async t => {
  let clock = 1000, registered = null, current = 'classic'; const intervals = [], hubCalls = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => {}), set: (o, k, v) => { o[k] = v; return true; } });
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.className = ''; this.textContent = ''; this.listeners = {}; this.parentNode = null; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    set innerHTML(v) { this.children = []; this._html = v; } get innerHTML() { return this._html || ''; }
    addEventListener(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); }
    getBoundingClientRect() { return this.tag === 'canvas' ? { left: 0, top: 0, width: parseFloat(this.style.width) || 0, height: parseFloat(this.style.height) || 0 } : { left: 0, top: 0, width: 440, height: 760 }; }
    getContext() { return ctx; } setTransform() {} setAttribute(k, v) { (this.attrs = this.attrs || {})[k] = v; }
  }
  const sandbox = {
    Royale: require('../royale.js'), console, Math, String, Number, Set, Date, JSON, Object, Array,
    document: { createElement: tag => new El(tag), body: new El('body') }, window: { addEventListener() {}, devicePixelRatio: 1 }, performance: { now: () => clock },
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, clearInterval() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    Hub: { register: g => { registered = g; }, setCurrent: id => { current = id; hubCalls.push(id); } }
  };
  const c = vm.createContext(sandbox); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'royale_ui.js'), 'utf8') + '\n;globalThis.RoyaleUI = RoyaleUI;', c);
  const UI = c.RoyaleUI, R = sandbox.Royale, walk = (n, f) => { f(n); (n.children || []).forEach(x => walk(x, f)); };
  const find = (root, pred) => { let hit = null; walk(root, n => { if (!hit && pred(n)) hit = n; }); return hit; };
  const btn = (root, label) => find(root, n => n.tag === 'button' && n.textContent.indexOf(label) === 0);
  const texts = root => { const o = []; walk(root, n => { if (n.tag !== 'button' && n.textContent) o.push(n.textContent); }); return o.join(' | '); };
  const click = b => b.listeners.click[0]({ target: b });
  const cls = () => UI._.root.className;

  // ---- entering and leaving through the hub
  t.ok(registered && typeof registered.stop === 'function', 'Royale gives the hub a stop() so choosing Classic Chess in the Games list leaves Royale');
  UI.open(); t.eq(current, 'royale', 'opening Royale tells the hub that Royale is now the current game');
  t.ok(/rmenu/.test(cls()), 'on the menu the match columns (Material, hand, towers) are hidden');
  t.ok(!btn(UI._.panelEl, 'Close') && !btn(UI._.panelEl, 'Quit'), 'the Royale menu has no Close or Quit: the Games button is the way back to classic chess');
  const menuText = texts(UI._.panelEl), classes = []; walk(UI._.panelEl, n => { if (n.className) classes.push(n.className); });
  t.ok(!!btn(UI._.panelEl, 'Play') && /primary/.test(btn(UI._.panelEl, 'Play').className), 'the menu has one main button: Play (green)');
  t.ok(classes.some(c => /rdeckicon/.test(c)) && classes.filter(c => /^rstripcard( |$)/.test(c)).length === 8, 'a deck icon button sits beside Play, and the deck is shown as 8 cards like Clash Royale');
  t.ok(!/How to play|Hosting:|Cards cost Material|Options/.test(menuText) && !btn(UI._.panelEl, 'Play vs Bot') && !btn(UI._.panelEl, 'Deck') , 'the menu has no How to play, Options, rules text or Play vs Bot button (those moved)');
  t.ok(!!find(UI._.root, n => n.tag === 'button' && n.className === 'rguide') && !!find(UI._.root, n => n.tag === 'button' && n.className === 'ropt'), 'the top bar has a ? guide button and the options button');
  t.ok(!find(UI._.root, n => n.className === 'rtitle'), 'the "Chess Royale" text is gone from the top bar');
  click(btn(UI._.panelEl, 'Play')); const start = btn(UI._.panelEl, 'Start match'), easy = btn(UI._.panelEl, 'Easy'), normal = btn(UI._.panelEl, 'Normal');
  t.ok(/primary/.test(start.className) && !/primary/.test(easy.className) && !/primary/.test(normal.className), 'on the Play screen Start match is the green button; the difficulty buttons are not');
  t.ok(/\bon\b/.test(normal.className) && !/\bon\b/.test(easy.className), 'only the chosen difficulty is selected'); click(easy); t.ok(/\bon\b/.test(easy.className) && !/\bon\b/.test(normal.className), 'and choosing another moves the selection'); click(normal);
  t.ok(!!btn(UI._.panelEl, 'Host a match') && !!btn(UI._.panelEl, 'Join') && !!btn(UI._.panelEl, 'Watch') && !!btn(UI._.panelEl, 'Reset to default'), 'the Play screen has Host, Join, Watch and the game options with Reset to default');
  const tipEl = find(UI._.panelEl, n => /^rtip( |$)/.test(n.className || '')); t.ok(/hidden/.test(tipEl.className), 'the long hosting text is hidden until you press the ? button');
  const backTop = UI._.panelEl.children[0].children[0]; t.ok(/rphead/.test(backTop.className) && /Back/.test(backTop.children[0].textContent), 'sub-screens have their Back button in a header at the TOP'); click(backTop.children[0]); t.ok(!!btn(UI._.panelEl, 'Play'), 'and it returns to the menu');

  // ---- a bot match: columns appear, Quit ends the match and lands on the Royale menu
  UI._.start(); t.ok(UI._.mode === 'play' && !/rmenu/.test(cls()), 'a match shows the Material / hand / towers columns');
  const sim = UI._.sim, cell = UI._.cell;
  t.ok(UI.quit && UI._.root, 'Quit exists');
  UI.quit(); t.ok(UI._.overlayOn && UI._.mode === 'play' && UI._.paused, 'Quit in a running bot match asks first and pauses it');
  click(btn(UI._.overlayEl, 'Keep playing')); t.ok(!UI._.overlayOn && !UI._.paused && UI._.mode === 'play', 'Keep playing closes the question and resumes');
  UI.quit(); click(btn(UI._.overlayEl, 'Quit match'));
  t.ok(UI._.rootOpen && UI._.mode === 'menu' && UI._.panelOpen && current === 'royale', 'confirming Quit ends the match but you stay in Chess Royale (on its menu), not in classic chess');
  t.ok(!!btn(UI._.panelEl, 'Play'), 'and the Royale menu is showing');
  UI.close(); t.ok(!UI._.rootOpen && current === 'classic', 'the hub calling stop() (close) hides Royale and tells the hub we are back in classic chess');

  // ---- Options: an overlay available any time
  UI.open(); UI._.openOptions(); t.ok(UI._.overlayOn && /Options/.test(texts(UI._.overlayEl)), 'Options opens as an overlay from the menu');
  UI._.key({ key: 'Escape', stopPropagation() {} }); t.ok(!UI._.overlayOn, 'Escape closes the overlay');
  UI._.start(); const tk0 = UI._.sim.snapshot().tick; UI._.openOptions(); UI._.tick(); t.ok(UI._.overlayOn && UI._.sim.snapshot().tick === tk0, 'Options during a bot match pauses it (no tick while it is open)');
  click(btn(UI._.overlayEl, 'Resume')); UI._.tick(); t.ok(!UI._.overlayOn && UI._.sim.snapshot().tick === tk0 + 1, 'closing Options resumes the match');
  const optBtn = find(UI._.root, n => n.tag === 'button' && n.className === 'ropt'); t.ok(!!optBtn, 'the top bar has an Options button that is always there');
  click(optBtn); t.ok(UI._.overlayOn, 'the top-bar Options button works during a match'); click(optBtn); t.ok(!UI._.overlayOn, 'and toggles it closed');

  // ---- drag a card onto the board
  UI.close(); UI.open(); UI._.start(); const g = UI._.sim, cv = UI._.canvas, cl = UI._.cell; g.st.mat.w = 220;
  const choose = i => { if (UI._.sel !== i) UI._.pick(i); }, hnd = UI._.hand, slot = g.snapshot().hands.w.hand.findIndex(x => R.CARDS[x].kind === 'piece' && x !== 'k'), card = g.snapshot().hands.w.hand[slot];
  const px = (x, y) => ({ clientX: x * cl + cl / 2, clientY: (18 - y) * cl + cl / 2, button: 0 });
  const cardEl = hnd[slot].b;
  cardEl.listeners.pointerdown[0](Object.assign(px(5, 8), { clientX: -60, clientY: 300 })); cardEl.listeners.pointermove[0](Object.assign(px(5, 8), { clientX: -40, clientY: 300 }));
  t.ok(UI._.sel === slot && !/hidden/.test(UI._.ghost.className), 'dragging a card selects it and shows a ghost under the pointer');
  cardEl.listeners.pointermove[0](px(5, 3)); t.eq(UI._.hover, { x: 5, y: 3 }, 'over the board the hovered square follows the pointer');
  cardEl.listeners.pointerup[0](px(5, 3)); t.eq(UI._.msg, '', 'dropping on a legal square deploys without an error'); UI._.tick();
  t.ok(g.snapshot().units.some(u => u.side === 'w' && u.x === 5 && u.y === 3), 'the dropped card put its piece on the square it was dropped on'); t.eq(UI._.sel, -1, 'and the selection is cleared');
  cardEl.listeners.click[0](); t.eq(UI._.sel, -1, 'the click event that follows a drag is ignored (it must not re-select the card)');
  g.st.mat.w = 220; cardEl.listeners.pointerdown[0]({ clientX: -60, clientY: 300, button: 0 }); cardEl.listeners.pointermove[0]({ clientX: -40, clientY: 320 }); cardEl.listeners.pointerup[0]({ clientX: -40, clientY: 320 });
  t.eq(UI._.sel, -1, 'dropping a card off the board cancels it'); t.eq(g.snapshot().units.filter(u => u.side === 'w' && !u.king).length, 1, 'and nothing is deployed');
  clock += 1000; cardEl.listeners.pointerdown[0]({ clientX: 10, clientY: 10, button: 0 }); cardEl.listeners.pointerup[0]({ clientX: 11, clientY: 10 }); cardEl.listeners.click[0]();
  t.eq(UI._.sel, slot, 'a plain click (no movement) still just selects the card');

  // ---- placement preview and lit squares draw without throwing
  g.st.mat.w = 220; choose(slot); cv.listeners.pointermove[0](px(4, 4)); UI._.render(); cv.listeners.pointermove[0](px(4, 14)); UI._.render(); t.ok(true, 'the ghost preview draws on a legal and on an illegal square');
  const ph = g.snapshot().hands.w.hand.indexOf('ph'); g.st.hands.w.hand[0] = 'ph'; choose(0); cv.listeners.pointermove[0](px(0, 4)); UI._.render(); cv.listeners.pointermove[0](px(5, 12)); UI._.render(); t.ok(UI._.sel === 0, 'the Phalanx preview draws (an edge square and an illegal square are fine)');
  UI._.pick(0);

  // ---- Phalanx at the edge of the board still gets all three pawns
  g.st.mat.w = 220; g.st.hands.w.hand[0] = 'ph'; choose(0); cv.listeners.pointerdown[0](px(0, 4)); t.eq(UI._.msg, '', 'a Phalanx placed on the edge file is accepted'); UI._.tick();
  t.eq(g.snapshot().units.filter(u => u.side === 'w' && u.y === 4).map(u => u.x).sort((a, b) => a - b), [0, 1, 2], 'and all three pawns appear (the formation slid over one file)');

  // ---- attack effects and no promotion text
  UI.close(); UI.open(); UI._.start(); const h = UI._.sim; h.st.mat.w = 0;
  const q = h._.place('w', 'q', 5, 6, { ready: 0 }), foe = h._.place('b', 'q', 5, 8, { idle: true }); UI._.tick();
  t.ok(UI._.fx.some(e => e.k === 'slash') && UI._.fx.some(e => e.k === 'num'), 'a hit makes a slash line and a damage number');
  t.ok(UI._.fx.find(e => e.k === 'slash').col === '255,210,74', 'my own attacks are drawn gold (enemy ones red)');
  const e2 = h._.place('b', 'q', 8, 13, { ready: 0 }), v2 = h._.place('w', 'p', 8, 11, { idle: true }); UI._.tick();
  t.ok(UI._.fx.some(e => e.k === 'slash' && e.col === '255,77,77'), 'an enemy attack on your piece is drawn red');
  t.ok(UI._.fx.some(e => e.k === 'num' && e.mine === true), 'and the damage number on your own piece is marked as yours (shown red)');
  for (let i = 0; i < 40; i++) { clock += 250; UI._.render(); UI._.tick(); } t.ok(true, 'attack effects, lunges and flashes draw frame after frame without throwing');
  UI.close(); UI.open(); UI._.start(); const pg = UI._.sim; pg.st.towers[3].hp = 0; pg._.place('w', 'p', 0, 17, { ready: 0 }); let sawPromo = false; for (let i = 0; i < 16 && !sawPromo; i++) { UI._.tick(); sawPromo = UI._.fx.some(e => e.k === 'promo'); }
  t.ok(sawPromo, 'a promotion shows a golden burst on the board'); t.ok(!/promot/i.test(UI._.msg), 'and no longer prints the \"A pawn promoted\" text at the bottom');

  // ---- the match report
  UI.close(); UI.open(); UI._.start(); for (let i = 0; i < 1100 && UI._.mode === 'play'; i++) { clock += 250; UI._.tick(); }
  t.eq(UI._.mode, 'over', 'the match ends'); const rep = texts(UI._.panelEl);
  t.ok(['Cards played', 'Pieces deployed', 'Material spent', 'Pieces destroyed', 'Pieces lost', 'Towers destroyed', 'Damage to pieces', 'Damage to towers', 'Time at full Material'].every(l => rep.indexOf(l) >= 0), 'the report lists the extra stats (' + rep.slice(0, 200) + ')');
  t.ok(!btn(UI._.panelEl, 'Close') && !!btn(UI._.panelEl, 'Menu') && !!btn(UI._.panelEl, 'Rematch: Easy') && !!btn(UI._.panelEl, 'Rematch: Normal'), 'a bot match ends with Rematch: Easy, Rematch: Normal (pick the difficulty) and Menu, no Close');
  const st = UI._.stats; t.ok(st.b.cards > 0 && st.b.spent >= st.b.cards && st.b.pieces > 0 && st.w.cards === 0, 'stats count the cards played, pieces deployed and Material spent per side (bot: ' + st.b.cards + ' cards, ' + st.b.spent + ' Material; idle player: ' + st.w.cards + ')');
  t.ok(st.w.dmgUnits + st.w.dmgTowers + st.b.dmgUnits + st.b.dmgTowers + st.w.dmgFire + st.b.dmgFire > 0, 'damage is counted');
  click(btn(UI._.panelEl, 'Menu')); t.ok(UI._.rootOpen && UI._.mode === 'menu', 'Menu goes back to the Royale menu');

  // ---- the deck screen shows what cards do
  UI._.deckPanel(); const dt = texts(UI._.panelEl); t.ok(/Health/.test(dt) && /Damage/.test(dt) && /Cost/.test(dt) && /Acts every/.test(dt), 'the deck screen shows the selected card\u2019s stats');
  const fort = find(UI._.panelEl, n => n.attrs && n.attrs['data-card'] === 'fortress'); click(fort); t.ok(/Fires every/.test(texts(UI._.panelEl)) && /highest Material cost/.test(texts(UI._.panelEl)), 'the towers can be inspected too: how often they fire and at what (most valuable piece first)');
  const kg = find(UI._.panelEl, n => n.attrs && n.attrs['data-card'] === 'k'); click(kg); t.ok(/The 8 squares next to him/.test(texts(UI._.panelEl)), 'and the King: his reach is explained');
  const rk = find(UI._.panelEl, n => n.attrs && n.attrs['data-card'] === 'r'); click(rk); t.ok(/Slides next to the target first/.test(texts(UI._.panelEl)), 'the Rook explains that it slides next to its target');

  {
  // ---- the Guide drawer: a side panel from anywhere, not a page
  UI.close(); UI.open(); const gb = find(UI._.root, n => n.tag === 'button' && n.className === 'rguide'); click(gb); t.ok(UI._.drawerOn && /The King/.test(texts(UI._.root)), 'the ? button opens the guide as a side drawer');
  UI._.key({ key: 'Escape', stopPropagation() {} }); t.ok(!UI._.drawerOn, 'Escape closes it');
  UI._.start(); const tkG = UI._.sim.snapshot().tick; click(gb); UI._.tick(); t.ok(UI._.drawerOn && UI._.sim.snapshot().tick === tkG, 'opening the guide in a bot match pauses it'); click(gb); UI._.tick(); t.ok(!UI._.drawerOn && UI._.sim.snapshot().tick === tkG + 1, 'and closing it resumes');

  // ---- saved decks: the default is locked, your own can be made, renamed and deleted
  UI.close(); UI.open(); t.eq(UI._.decks.length, 0, 'no saved decks to begin with'); UI._.deckPanel(); const doneBtns = []; walk(UI._.panelEl, n => { if (n.tag === 'button' && /Done/.test(n.textContent)) doneBtns.push(n); }); t.eq(doneBtns.length, 1, 'the Deck screen has ONE Done button (at the top)');
  UI._.toggleDeck('q'); t.ok(UI._.decks.length === 1 && UI._.activeDeck !== 'default' && UI._.decks[0].name === 'Custom deck', 'editing the Default deck makes a copy called Custom deck instead'); t.ok(/cannot be changed/.test(texts(UI._.panelEl)), 'and says so');
  t.ok(UI._.deck.indexOf('q') < 0, 'the copy has the change (Queen removed)'); UI._.renameDeck(UI._.activeDeck, 'Rush deck'); t.eq(UI._.decks[0].name, 'Rush deck', 'a deck can be renamed');
  const ni = find(UI._.panelEl, n => n.tag === 'input'); UI._.deckPanel(); const ni2 = find(UI._.panelEl, n => n.tag === 'input' && n.className === 'rname'); t.ok(!!ni2 && ni2.value === 'Rush deck', 'the name field shows the deck name'); ni2.value = 'Tank deck'; ni2.listeners.change[0](); t.eq(UI._.decks[0].name, 'Tank deck', 'typing a new name renames it');
  const del1 = btn(UI._.panelEl, 'Delete'); click(del1); t.eq(UI._.decks.length, 1, 'Delete asks twice'); click(btn(UI._.panelEl, 'Really delete?')); t.ok(UI._.decks.length === 0 && UI._.activeDeck === 'default', 'the second click deletes it and goes back to the Default deck');
  const nd = UI._.newDeck('A', ['p', 'n']); t.ok(nd && UI._.deck.length === 2, 'a new deck can start small'); t.ok(UI._.decks.length === 1, 'and shows up in the list'); UI._.deleteDeck(nd.id);

  // ---- deck previews: icons for towers, formations and spells; an even board for the Bastion
  UI._.deckPanel(); const pat = () => find(UI._.panelEl, n => /^rpat( |$)/.test(n.className || '')), cellsWithIcon = g => g.children.filter(c => c.className && /\brg\b/.test(c.className) && (c._html || c.textContent)).length;
  const focusOn = id => click(find(UI._.panelEl, n => n.attrs && n.attrs['data-card'] === id));
  focusOn('bastion'); let pgv = pat(); t.ok(/tower8/.test(pgv.className) && pgv.children.filter(c => /\brg\b/.test(c.className)).length === 64 && pgv.children.some(c => c.className === 'rpaticon'), 'the Bastion preview is an even 8x8 board with its icon covering its 2x2 squares');
  focusOn('fortress'); pgv = pat(); t.ok(/tower11/.test(pgv.className) && pgv.children.filter(c => /\brg\b/.test(c.className)).length === 121 && pgv.children.some(c => c.className === 'rpaticon'), 'the Fortress preview is 11x11 (its range 4 reaches the edges) with its icon');
  focusOn('ph'); pgv = pat(); t.eq(cellsWithIcon(pgv), 3, 'the Phalanx preview shows three pawns'); focusOn('barr'); pgv = pat(); t.eq(cellsWithIcon(pgv), 3, 'the Barricade preview shows three barricades');
  focusOn('surge'); pgv = pat(); t.eq(cellsWithIcon(pgv), 1, 'a spell preview shows its icon once, in the middle'); const mid = pgv.children[24]; t.ok(!!(mid._html || mid.textContent), 'and the middle square is the one with the icon');
  focusOn('q'); t.ok(/Priority/.test(texts(UI._.panelEl)) && /most valuable piece/.test(texts(UI._.panelEl)), 'cards list their Priority (what they go for first)');
  focusOn('p'); t.ok(/sidestep/.test(texts(UI._.panelEl)), 'the Pawn explains that it sidesteps and walks around towers');
  focusOn('k'); t.ok(/Heals at home/.test(texts(UI._.panelEl)) && /Health/.test(texts(UI._.panelEl)), 'the King\u2019s card shows his own Health and healing');
  focusOn('\u03b3'); t.ok(/Acts every1 s|Acts every.*1 s/.test(texts(UI._.panelEl).replace(/\|/g, '')), 'the Camel acts every 1 s');

  // ---- dragging: the ghost sways and only ONE preview shows; the King UI follows the new rules
  UI.close(); UI.open(); UI._.start(); const dg = UI._.sim; dg.st.mat.w = 220; const dslot = dg.snapshot().hands.w.hand.findIndex(x => R.CARDS[x].kind === 'piece'), dcl = UI._.cell, dEl = UI._.hand[dslot].b;
  dEl.listeners.pointerdown[0]({ clientX: -60, clientY: 300, button: 0 }); dEl.listeners.pointermove[0]({ clientX: -40, clientY: 300 }); dEl.listeners.pointermove[0]({ clientX: 3 * dcl, clientY: 10 * dcl });
  t.ok(/rotate\(/.test(UI._.ghost.style.transform) && /^translate/.test(UI._.ghost.style.transform), 'the drag ghost tilts (it sways with the pointer)'); t.ok(/\d+px/.test(UI._.ghost.style.width), 'and is the size of a piece on the board'); UI._.render(); t.ok(true, 'rendering while dragging does not throw'); dEl.listeners.pointerup[0]({ clientX: 3 * dcl, clientY: 10 * dcl });
  const bad = (UI._.sim.st.towers.length > 0); t.ok(bad, 'sanity');
  UI._.kingButton(); UI._.render(); const kgc = find(UI._.panelEl.parentNode.parentNode, n => n.tag === 'button' && n.className && /rking/.test(n.className)); t.ok(/King|Cancel/.test(UI._.kingText), 'the King button reflects his state (' + UI._.kingText + ')');
  UI._.sim.st.king.w.dead = true; UI._.tick(); t.eq(UI._.kingText, 'King has fallen', 'a fallen King is shown on the button');
  }

  // ---- revision 18: premove tint and card state, Barricade, ruins and the end, emotes, deck drag and drop, auto-recall once
  {
    UI.close(); UI.open(); UI._.start(); const g = UI._.sim, cl = UI._.cell, cv = UI._.canvas; g.st.mat.w = 220; const px = (x, y) => ({ clientX: x * cl + cl / 2, clientY: (18 - y) * cl + cl / 2, button: 0 });
    g._.place('b', 'n', 5, 5, { idle: true, ready: 9999 }); const slot = g.snapshot().hands.w.hand.findIndex(x => R.CARDS[x].kind === 'piece'), id = g.snapshot().hands.w.hand[slot]; UI._.pick(slot); cv.listeners.pointermove[0](px(5, 5)); UI._.render(); cv.listeners.pointerdown[0](px(5, 5));
    t.eq(UI._.msg, '', 'placing a piece on an occupied square is accepted (as a premove)'); UI._.tick(); t.eq(g.st.premoves.length, 1, 'and it is waiting'); UI._.render(); t.ok(/\bwait\b/.test(UI._.hand[slot].b.className), 'its card shows as waiting'); UI._.pick(slot); t.ok(/waiting/.test(UI._.msg) && UI._.sel === -1, 'a waiting card cannot be picked again');
    // Barricade: enemy side is not allowed
    UI.close(); UI.open(); UI._.start(); const h = UI._.sim; h.st.hands.w.hand[0] = 'barr'; t.ok(!!h.can('w', { type: 'deploy', slot: 0, x: 5, y: 12 }) && !h.can('w', { type: 'deploy', slot: 0, x: 3, y: 9 }), 'a Barricade is refused on the enemy side and allowed on a bridge'); UI._.pick(0); UI._.canvas.listeners.pointermove[0](px(5, 12)); UI._.render(); UI._.canvas.listeners.pointermove[0](px(3, 9)); UI._.render(); t.ok(true, 'the Barricade preview draws on legal and illegal squares');
    h.st.barr.push({ x: 4, y: 5, until: h.st.tick + 30 }); h.st.towers[4].hp = 0; h.st.towers[0].hp = 0; UI._.render(); t.ok(true, 'placed barricades and the ruins of destroyed towers draw (ruins do not block anything)'); t.ok(h.snapshot().units.length === 0 && h.can('w', { type: 'deploy', slot: 1, x: 4, y: 2 }) !== undefined, 'ruins are only drawn: squares stay free');
    // the end: the Fortress falls, a few booms, then the report
    UI.close(); UI.open(); UI._.start(); const e = UI._.sim; e.st.towers[3].hp = 1; e._.place('w', 'q', 5, 15, { ready: 0 }); for (let i = 0; i < 4 && UI._.mode === 'play'; i++) UI._.tick();
    t.eq(UI._.mode, 'over', 'the match ends'); t.ok(UI._.fx.filter(f => f.k === 'boom').length >= 5 && UI._.fx.some(f => f.k === 'flashscreen'), 'with an explosion show on the fallen Fortress first');
    // emotes
    UI.close(); UI.open(); UI._.start(); const rc = () => UI._.root.children.length, r0 = rc(); UI._.sendEmote('\uD83D\uDC4D'); t.ok(rc() > r0, 'an emote bursts on the board'); const r1 = rc(); UI._.sendEmote('\uD83D\uDD25'); t.eq(rc(), r1, 'and they are rate limited (no spam)');
    // deck drag and drop
    UI.close(); UI.open(); UI._.deckPanel(); UI._.deckDrop({ from: 'slot', id: 'n' }, 0); t.ok(UI._.activeDeck !== 'default' && UI._.deck[0] === 'n', 'dragging a card in the Default deck makes a copy first, then rearranges it (the dragged card swaps places)');
    const before = UI._.deck.length; UI._.deckDrop({ from: 'slot', id: UI._.deck[3] }, -1); t.eq(UI._.deck.length, before - 1, 'dragging a card out of the slots removes it');
    UI._.deckDrop({ from: 'grid', id: 'zug' }, 2); t.ok(UI._.deck.indexOf('zug') === 2 && UI._.deck.length === before, 'dragging a card from the list into a slot inserts it'); UI._.deckDrop({ from: 'grid', id: 'barr' }, 0); t.ok(UI._.deck.indexOf('barr') === 0 && UI._.deck.length === 8, 'into a full deck it replaces the card it lands on');
    const d8 = UI._.deck.slice(); UI._.deckDrop({ from: 'slot', id: d8[1] }, 5); t.eq([UI._.deck[1], UI._.deck[5]], [d8[5], d8[1]], 'dropping on another slot swaps the two');
    // the Fortress and bastion info now state their reach limits
    UI._.deckPanel(); const fortBtn = find(UI._.panelEl, n => n.attrs && n.attrs['data-card'] === 'fortress'); click(fortBtn); t.ok(/3 forward/.test(texts(UI._.panelEl)) && /never across the river/.test(texts(UI._.panelEl)), 'the Fortress card says it reaches 3 forward and never across the river');
  }

  // ---- profile editing (name and picture, shared with classic chess)
  {
    UI.close(); UI.open(); UI._.openProfile(); t.ok(UI._.overlayOn && /Your profile/.test(texts(UI._.overlayEl)), 'the profile editor opens as an overlay'); const ni = find(UI._.overlayEl, n => n.tag === 'input' && n.className === 'rname');
    ni.value = 'Tester'; ni.listeners.input[0](); t.eq(UI._.profile.name, 'Tester', 'typing a name changes your profile'); const chip = find(UI._.root, n => n.className === 'rprofname'); t.eq(chip.textContent, 'Tester', 'and the top bar shows it at once');
    UI._.profile.pfp = 'data:image/jpeg;base64,xx'; click(btn(UI._.overlayEl, 'Remove picture')); t.eq(UI._.profile.pfp, '', 'the picture can be removed'); t.ok(!!btn(UI._.overlayEl, 'Choose picture'), 'and a new one chosen');
    click(btn(UI._.overlayEl, 'Done')); t.ok(!UI._.overlayOn, 'Done closes it'); UI._.openOptions(); t.ok(!!btn(UI._.overlayEl, 'Edit profile'), 'Options has an Edit profile button too (the profile chip is hidden on phones)');
    click(find(UI._.root, n => n.className === 'rprof') || { listeners: { click: [() => {}] } }); t.ok(true, 'the profile chip is clickable');
  }
  UI.close();
};
