/* Chess Royale screen. All rules live in royale.js; this file draws, reads input and runs the 0.25 s tick. Network play: the host runs the sim and sends the
   guest a state every tick (js/royale_net.js); the guest's copy only loads those states and sends commands. Your own side is always drawn at the bottom.
   Layout: top bar (Options and Quit are always there), then three columns: LEFT = Material + your hand, CENTRE = the board, RIGHT = towers, inspector, orders, King, chat.
   The side columns only exist during a match; the menus use the whole screen. Quit ends the MATCH and returns to the Chess Royale menu; going back to classic chess
   is done through the Games button (js/hub.js), the same way you came in.
   Cards: Q/W/E/R, click, or DRAG a card onto the board. Pieces: click, shift-click, drag a box, double-click (same type), Select all (A),
   Ctrl+1..5 saves a group, 1..5 recalls it. King: Send / Recall. Built so a stub DOM can drive it (tests/royale_ui.test.js): elements come from createElement
   and are kept in variables, no innerHTML templates (innerHTML is only used to drop an icon SVG into a span). */
const RoyaleUI = (() => {
  const GLYPH = { p: '\u265F', n: '\u265E', b: '\u265D', r: '\u265C', q: '\u265B', k: '\u265A', '\u03b3': '\u03b3', '\u03c1': '\u03c1', '\u03c8': '\u03c8', '\u03be': '\u03be', 'k:warlord': '\u2694', 'k:warden': '\u26E8', 'k:cleric': '\u271A', 'k:mage': '\u2726', '\u03bd': '\u03bd', '\u03c0': '\u03c0', '\u03c5': '\u03c5', haste: '\u00BB', skewer: '\u2195', sanct: '\u271A', ph: '\u265F\u265F\u265F', phb: '\u03c1\u03c1\u03c1', surge: '\u26A1', stampede: '\u2733', zug: '\u2744', barr: '\u25A6', fortress: '\u265A', bastion: '\u2656' };
  // ---- keys: every action has a binding like 'KeyZ', 'Shift+KeyZ' or 'Ctrl+Digit1' (physical keys, so other keyboard layouts keep the same positions). Players can rebind them in Options > Controls.
  const KEY_ACTIONS = [['card1', 'Play card 1', 'Digit1'], ['card2', 'Play card 2', 'Digit2'], ['card3', 'Play card 3', 'Digit3'], ['card4', 'Play card 4', 'Digit4'],
    ['ability1', 'Royal ability 1', 'KeyQ'], ['ability2', 'Royal ability 2', 'KeyW'], ['ability3', 'Royal ability 3', 'KeyE'], ['ultimate', 'Royal ultimate', 'KeyR'],
    ['selectAll', 'Select all your pieces', 'KeyA'], ['deselect', 'Deselect', 'KeyS'],
    ['attack', 'Attack order', 'KeyZ'], ['hold', 'Hold order', 'KeyX'], ['move', 'Move order (then click a square)', 'KeyC'], ['focus', 'Focus order (hover an enemy, or then click / drag)', 'KeyV'], ['promote', 'Promote order (pawns)', 'KeyP'],
    ['deployAttack', 'New pieces start in Attack', 'Shift+KeyZ'], ['deployHold', 'New pieces start in Hold', 'Shift+KeyX'], ['guide', 'Open or close the guide', 'KeyG']];
  [1, 2, 3, 4, 5].forEach(n => { KEY_ACTIONS.push(['save' + n, 'Save selection as group ' + n, 'Ctrl+Digit' + n]); KEY_ACTIONS.push(['recall' + n, 'Recall group ' + n, 'Shift+Digit' + n]); });
  const MODKEYS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'];
  const bindingOf = id => { const o = settings && settings.keys; if (o && typeof o[id] === 'string') return o[id]; const a = KEY_ACTIONS.find(x => x[0] === id); return a ? a[2] : ''; };
  const actionFor = e => { const b = bindingOfEvent(e); const a = KEY_ACTIONS.find(x => bindingOf(x[0]) === b); return a ? a[0] : null; };
  const keyLabel = b => (!b ? 'none' : b.replace(/Key([A-Z])$/, '$1').replace(/Digit(\d)$/, '$1').replace(/^Ctrl\+/, 'Ctrl+'));
  const lab = id => keyLabel(bindingOf(id));
  function codeOfEvent(e) { if (e.code) return e.code; const k = e.key || ''; if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase(); if (/^[0-9]$/.test(k)) return 'Digit' + k; if (k === ' ') return 'Space'; return k.length === 1 ? k : k.charAt(0).toUpperCase() + k.slice(1); }
  const bindingOfEvent = e => ((e.ctrlKey || e.metaKey) ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + codeOfEvent(e);
  const SPELL_COL = { skewer: '255,90,90', sanct: '250,245,160', haste: '120,230,120', surge: '255,210,60', stampede: '255,140,40', zug: '90,200,255', barr: '150,100,50' };
  const CAMEL = '\u03b3', LIGHT = '#f4f1e6', DARK = '#222';
  // Icons for the cards and towers that no other mode has (24x24, currentColor, same style as the existing set). Pieces use the existing icons through art() in js/skins.js.
  const NEW_ICONS = {
    ph: '<svg viewBox="0 0 24 24" aria-hidden="true">' + [5, 12, 19].map(x => '<circle cx="' + x + '" cy="7" r="2.3" fill="currentColor"/><path d="M' + (x - 3) + ' 18c.2-3.4 1.1-4.6 3-5.8 1.9 1.2 2.8 2.4 3 5.8z" fill="currentColor"/><rect x="' + (x - 3.4) + '" y="18" width="6.8" height="2.4" rx="1" fill="currentColor"/>').join('') + '</svg>',
    surge: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 1.8L5 13.4h5.6L9.4 22.2 19 9.6h-5.8z" fill="currentColor"/></svg>',
    stampede: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l2.5 6.4 6.8-.5-5.2 4.5 3.2 6-6.4-2.3L12 22.5l-.9-6.9-6.4 2.3 3.2-6L2.700 7.400l6.800.5z" fill="currentColor"/></svg>',
    zug: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M3.4 7l17.200 10M3.400 17L20.600 7M9 3.800l3 2.600 3-2.600M9 20.200l3-2.600 3 2.600" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    barr: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 21V8.500L6 6l2.500 2.500V21zM10.800 21V8.500L13.300 6l2.500 2.500V21zM18 21V8.500L20.500 6 23 8.500V21z" fill="currentColor" transform="translate(-1.5 0)"/><path d="M1.500 12.500h21M1.500 17h21" stroke="#000a" stroke-width="1.400"/></svg>',
    fortress: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 21.500V7h3.600v3h2V4h2.800v3h2.200V4h2.800v6h2V7h3.600v14.500z" fill="currentColor"/><path d="M9.800 21.500v-5.200a2.200 2.200 0 0 1 4.400 0v5.200z" fill="#000a"/></svg>',
    bastion: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 21.500V8.500H8V5.500h2.500v3h3v-3H16v3h2.500v13z" fill="currentColor"/><path d="M10.200 21.500v-4a1.800 1.800 0 0 1 3.600 0v4z" fill="#000a"/></svg>'
  };
  NEW_ICONS.haste = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5l8 7-8 7z" fill="currentColor"/><path d="M12 5l8 7-8 7z" fill="currentColor"/></svg>';
  NEW_ICONS.skewer = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l5 6h-3.500v9H17l-5 6-5-6h3.500v-9H7z" fill="currentColor"/></svg>';   // up and down: the strip runs both ways from the square you pick
  NEW_ICONS.sanct = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z" fill="currentColor"/></svg>';
  NEW_ICONS['k:warlord'] = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.500 2.500l3.300 3.200L12 1.500l5.200 4.200 3.300-3.200L19 10H5z" fill="currentColor"/><rect x="6.500" y="11.400" width="11" height="2.200" rx="1" fill="currentColor"/><path d="M10.300 14.600h3.400L12 23z" fill="currentColor"/></svg>';   // a crown over a blade: the warlord
  NEW_ICONS['k:warden'] = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500l9 3.200v6.800c0 5.500-3.700 9.800-9 12-5.300-2.200-9-6.500-9-12V4.700z" fill="currentColor"/><path d="M8 17.500v-7.600h1.800v1.700h1.300V9.900h1.800v1.700h1.300V9.900H16v7.600z" fill="var(--det)"/></svg>';   // a shield with a tower on it: the warden
  NEW_ICONS['k:cleric'] = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.500c2.600 2.400 4.300 5.200 4.800 8.500H7.200C7.700 6.700 9.400 3.900 12 1.500z" fill="currentColor"/><rect x="6" y="10.500" width="12" height="2.600" rx="1" fill="currentColor"/><path d="M10.700 13.600h2.600v3h3.400v2.600h-3.400v3.300h-2.600v-3.300H7.300v-2.600h3.400z" fill="currentColor"/><path d="M12 4.200v4.200M10 6.300h4" stroke="var(--det)" stroke-width="1.200" stroke-linecap="round"/></svg>';   // a mitre over a cross
  NEW_ICONS['k:mage'] = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.800 1.500c.3 5 3.200 9.800 6 15H5.200c2.700-2.200 6.800-8.400 7.600-15z" fill="currentColor"/><ellipse cx="12" cy="18.200" rx="10" ry="3" fill="currentColor"/><path d="M12 8.200l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z" fill="var(--det)"/></svg>';   // a wizard hat with a star
  NEW_ICONS.phb = '<svg viewBox="0 0 24 24" aria-hidden="true">' + [5, 12, 19].map(x => '<circle cx="' + (x + 1.6) + '" cy="7" r="2.3" fill="currentColor"/><g transform="translate(' + x + ' 20) skewX(-16) translate(' + (-x) + ' -20)"><path d="M' + (x - 3) + ' 18c.2-3.4 1.1-4.6 3-5.8 1.9 1.2 2.8 2.4 3 5.8z" fill="currentColor"/><rect x="' + (x - 3.4) + '" y="18" width="6.8" height="2.4" rx="1" fill="currentColor"/></g>').join('') + '</svg>';   // three pawns leaning diagonally
  const CARD_TEXT = {
    p: 'Cheap swarm piece. Marches forward and hits diagonally forward. It cannot attack an enemy standing right in front of it.',
    n: 'Charges for the Fortress, leaping over everything. Strikes from where it stands. Takes no orders.',
    b: 'Zig-zags up the board along diagonals. To attack it slides next to its target (up to 3 squares away) and hits it; a kill puts it on the target\u2019s square.',
    r: 'Goes straight for the towers along files and ranks. It slides next to its target and hits it; a kill puts it on the target\u2019s square. Takes only the Hold order.',
    q: 'The big hunter: goes after the most valuable piece, then the towers. Slides next to its target before it hits.',
    '\u03b3': 'Fast flanker: leaps (3,1) along the edge files, picks off weak pieces, then hits towers. Strikes from where it stands. Takes no orders.',
    '\u03c1': 'The easy pawn variant. Steps diagonally forward and hits straight ahead, so it can kill a pawn standing in front of it. A pawn on its diagonal can hit it, and it cannot answer. Two Berolinas facing each other trade.',
    '\u03be': 'Tower raider. Leaps exactly 2 squares diagonally, over pieces, the river and Barricades, and ignores pieces completely: it only hits towers. Dodges one tower shot every 5 s and leaps away for free. Can never hit an adjacent square, and the square you deploy it on fixes which quarter of the board it can ever stand on.',
    '\u03c8': 'Slow tank. Steps one square in a straight line every 1 s but attacks only every 2 s (the first piece with two intervals). Hits hard for its size, and holds a lane.',
    phb: 'Three Berolina Pawns side by side on one rank. Same formation rules as the Phalanx. Berolinas count as their own pawn type for promotion: a Pawn and a Berolina can each have a promoted Queen alive.',
    ph: 'Three pawns side by side on one rank. If one of the three squares would be out of bounds or blocked, the formation slides one square over so all three fit.',
    skewer: 'A strip 1 square wide and 7 long, centred on the square you pick (3 squares each way along the file). It lands after half a second and stays live for 1 s: every enemy piece standing on it, or stepping onto it, takes 2 damage once. Pieces only (towers are not hit), and your own pieces are safe.',
    sanct: 'Heals every friendly piece in a 3x3 area by 2 Health (up to its maximum). The King and towers are not healed.',
    haste: 'Friendly pieces in a 5x5 area act 1.5x as often for 6 s (their intervals shrink by a third). A hasted pawn no longer trades with an ordinary pawn: speed decides the duel.',
    '\u03c0': 'Building. Never moves. Shoots the nearest enemy piece within 4 squares (any direction, over anything) every 1.5 s. It never shoots towers. Disappears after 30 s. Enemy pieces can attack it like any piece.',
    '\u03c5': 'Siege building. Never moves. Shells enemy towers 2 to 6 squares away every 3 s, or pieces if no tower is in range. Cannot hit anything closer than 2 squares. Outranges every tower, so the answer to it is a fast piece that reaches it. Disappears after 25 s.',
    '\u03bd': 'Tower-shy hunter. Rides the knight jump along a line (up to 2 jumps) and strikes from where it stands. It hunts pieces only, never steps into the fire of an enemy tower, ignores towers, and will not hit a piece that stands under tower fire. A defender and Queen-counter, not a win condition.',
    surge: 'Every friendly piece in a 3x3 area gets one free action right away (its cooldown is not reset).',
    stampede: 'Like Surge, but a 5x5 area.',
    zug: 'Freezes enemy pieces in a 3x3 area for 2.5 s. Frozen pieces can still be hit.',
    barr: 'Blocks 3 squares in a row for 8 s, on your side of the river or on a bridge. A piece standing on a square gets 1 s to leave before it is skipped. It blocks your own pieces too; leapers jump over it.'
  };
  // What each piece goes for, in order, and what it does when stuck. Shown on the card details.
  const PRIORITY = {
    p: 'The weakest (lowest Health) piece in reach, then a tower. If an enemy blocks it head-on it sidesteps to a square nobody can hit; with the river ahead it walks to the nearest bridge; a tower or Barricade in the way is walked around.',
    n: 'Only the enemy Fortress. It ignores pieces and Bastions. With no Fortress left it hunts the enemy King.',
    b: 'The piece with the highest Damage on its diagonals, then a tower; otherwise it zig-zags toward the Fortress.',
    r: 'Towers: the Fortress first, then Bastions. It only hits pieces that block its way. With no towers left it hunts the enemy King.',
    q: 'The most valuable piece (highest Material cost) in reach, then towers; otherwise the nearest enemy, then the Fortress.',
    '\u03b3': 'Weak pieces (Health 1 or 2) first, then towers; otherwise it runs along the edge files to the Fortress.',
    '\u03c1': 'The weakest piece straight ahead, then a tower straight ahead; otherwise it steps diagonally toward the enemy Fortress\u2019s file (and toward a bridge before the river). Promotes on the back rank like a pawn.',
    '\u03be': 'A tower in leap reach; otherwise it leaps toward a square from which it can hit the Fortress, along its own quarter of the board. Pieces are ignored.',
    '\u03c8': 'The weakest adjacent piece, then an adjacent tower; otherwise it plods toward the Fortress.',
    '\u03c0': 'The nearest enemy piece within 4 squares (the weakest on a tie).',
    '\u03c5': 'The Fortress, then the nearest tower in range, then the nearest piece 2 to 6 squares away.',
    '\u03bd': 'The most valuable piece in riding reach that is not under enemy tower fire; otherwise it closes in on the nearest such piece by a path that stays out of tower range. With nothing to hunt it waits.',
    k: 'The weakest piece next to him, then an adjacent tower; otherwise he walks to the square you sent him to.',
    fortress: 'The most valuable piece in range (highest Material cost; the King counts as most valuable). Ties: lowest Health, then nearest.',
    bastion: 'The most valuable piece in range (highest Material cost). Ties: lowest Health, then nearest.'
  };
  // Move / attack pattern of each card for the mini diagram ('mv' = moves and attacks, 'at' = attack only, 'dep' = what the card puts down or covers). dy > 0 is forward.
  const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], KN_ = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], CAM_ = [[1, 3], [3, 1], [-1, 3], [-3, 1], [1, -3], [3, -1], [-1, -3], [-3, -1]];
  const rays = (dirs, n) => { const o = []; dirs.forEach(d => { for (let k = 1; k <= n; k++) o.push([d[0] * k, d[1] * k]); }); return o; };
  const block = r => { const o = []; for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) o.push([x, y]); return o; };
  const PATTERN = {
    p: { mv: [[0, 1]], at: [[1, 1], [-1, 1]] }, n: { mv: KN_ }, b: { mv: rays(DIAG, 3) }, r: { mv: rays(ORTH, 3) }, q: { mv: rays(ORTH.concat(DIAG), 3) }, '\u03b3': { mv: CAM_ },
    '\u03c0': {}, '\u03c5': {},
    skewer: { dep: [[0, -3], [0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [0, 3]] }, sanct: { dep: block(1) },
    '\u03bd': { mv: rays(KN_.map(d => d), 1).concat(KN_.map(d => [d[0] * 2, d[1] * 2])) }, haste: { dep: block(2) },
    '\u03c1': { mv: [[1, 1], [-1, 1]], at: [[0, 1]] }, '\u03be': { mv: [[2, 2], [2, -2], [-2, 2], [-2, -2]] }, '\u03c8': { mv: ORTH }, phb: { dep: [[-1, 0], [0, 0], [1, 0]] },
    k: { mv: ORTH.concat(DIAG) }, ph: { dep: [[-1, 0], [0, 0], [1, 0]] }, surge: { dep: block(1) }, stampede: { dep: block(2) }, zug: { dep: block(1) }, barr: { dep: [[-1, 0], [0, 0], [1, 0]] }
  };
  const DEFAULT_SETTINGS = { cd: false, hp: true, flash: true, nums: true, sound: true, lowWarn: true, fb: true, autoRecall: false, deselectAfter: true, boardTheme: 'same' };      // YOUR options: how the screen looks and sounds on this device
  const DEFAULT_GAME = { orderCd: 2, kingHeal: 'normal', royalPowers: false };                                          // GAME options: rules of the matches you start (set on the Play screen)
  const SETTING_TEXT = {
    cd: ['Cooldown bars under pieces', 'Shows how soon each piece acts again. Off by default.'], hp: ['Health bars', 'Black-and-white health bars on pieces with more than 1 Health.'],
    flash: ['Attack effects', 'Slashes, shots, flashes and rings where things are hit or destroyed.'], nums: ['Damage numbers', 'Small numbers float up when something takes damage.'],
    sound: ['Sounds', 'Uses the game sound setting too.'], lowWarn: ['Low-health warning', 'Flashes the screen when your Fortress drops to 30%.'],
    fb: ['Promotion fall-back', 'ON: a pawn whose chosen piece is already alive takes the best available one. OFF: it waits on the back rank.'],
    deselectAfter: ['Deselect after an order', 'ON (default): your selection clears once you give an order. OFF: the pieces stay selected so you can keep ordering them.'],
    autoRecall: ['Auto-recall the King', 'Recalls the King once each time he or your Fortress drops to 30%. It cannot beat the recall lock.']
  };
  const GAME_TEXT = {
    orderCd: ['Order cooldown', 'How long a piece must wait between orders (2 s or none).'],
    kingHeal: ['King healing', 'A King at home heals once his Fortress has not been hit for a few seconds: Off, Normal (1 Health per second) or Fast (3 per second).'],
    royalPowers: ['Royal powers', 'ON: each deck\u2019s royal (Warlord, Cleric, Mage...) has its passive and four abilities. OFF (default): every royal plays as the normal King with no powers.']
  };
  const BOARD_THEMES = [['same', 'Same as chess'], ['classic', 'Classic', '#f0d9b5', '#b58863'], ['green', 'Green', '#eeeed2', '#769656'], ['blue', 'Blue', '#dee3e6', '#8ca2ad'], ['slate', 'Slate', '#c9c9c9', '#6f6f6f'], ['rose', 'Rose', '#f3dede', '#b86f7a']];
  let root = null, visible = false, low = false, canvas = null, ctx = null, wrapEl = null, panel = null, panelBody = null, timerEl = null, msgEl = null, infoEl = null, hand = [], nextEl = null, pauseBtn = null, quitBtn = null, optBtn = null;
  let selInfo = null, ordBtns = {}, promoRow = null, kingBtn = null, allBtn = null, matNum = null, matPips = [], matRateEl = null, towerRows = null, overlay = null, overlayBody = null, dragGhost = null, toastTimer = null;
  let sim = null, bot = null, timer = null, raf = 0, sel = -1, kingMode = false, arm = null, armSlot = 0, cardHint = null, skillTitle = null, skillBox = null, skillBtns = [], mvBtn = null, fcBtn = null, desBtn = null, depBtn = null, level = 'normal', paused = false, cell = 20, lastTime = 0, before = {}, fx = [], mode = 'menu', optPaused = false, overlayOn = false;
  let deck = null, picked = new Set(), groups = {}, hover = null, drag = null, cardDrag = null, suppressAt = -1e9, lastClick = null, settings = null, me = 'w', net = null, netRole = null, netInfo = '', rid = 0, stats = null, sideOf = {}, unitOf = {}, lowWarned = false, autoRecallAt = -99;
  let spec = false, specN = 0, names = { w: '', b: '' }, chat = [], lastRoom = null, matchTok = '', graceTimer = null, graceLeft = 0, reconTimer = null, reconTries = 0, reconnecting = false, byeSeen = false, roomShown = '', chatWrap = null, chatEl = null, chatIn = null, oppEl = null, lastChatAt = 0, hostChatAt = {}, guestHello = null;
  let infoBtn = null, infoShown = false, ending = false, endDelay = 2400, shakeUntil = 0, deckDrag = null, deckSuppress = -1e9, lastEmoteAt = 0, emoRow = null, emoBtn = null, prevKingLow = false, prevFortLow = false, rematchAsked = false, guestWantsRematch = false, deckSlots = [];
  let focusCard = 'p', tipOpen = false, lastFinal = null, game = null, decks = [], activeDeck = 'default', pfps = { w: '', b: '' }, drawer = null, drawerBody = null, drawerOn = false, profChip = null, guideBtn = null, palette = null, paletteAt = -1e9, towerPlayers = {}, kingBars = {}, ghostTilt = 0, ghostLast = null, deployAt = {}, deckDelConfirm = '';
  const icons = new Map(), hitAt = {}, towerHitAt = {}, shakeAt = {};
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const later = (f, ms) => (typeof setTimeout === 'function' ? setTimeout(f, ms) : 0);
  const TICK = () => Royale.CONSTANTS.TICK_MS;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const secs = ticks => (ticks * TICK() / 1000).toFixed(ticks * TICK() % 1000 ? 2 : 1).replace(/\.?0+$/, '') + ' s';
  const mineUnits = () => sim.st.units.filter(u => u.side === me);
  const other = s => (s === 'w' ? 'b' : 'w');
  const sfxSafe = n => { if (settings && settings.sound && typeof sfx === 'function') { try { sfx(n); } catch (e) { /* no sound */ } } };
  const nameOf = id => (id === 'k' ? 'King' : id === 'fortress' ? 'Fortress' : id === 'bastion' ? 'Bastion' : Royale.CARDS[id] ? Royale.CARDS[id].name : id);
  // The small message at the top of the board (errors and notices only). The element is msgEl so tests and old code can read its text.
  function toast(text, sticky, ms) {
    if (!msgEl) return; msgEl.textContent = text || ''; msgEl.className = 'rmsg' + (text ? ' show' : '');
    if (toastTimer) clearTimeout(toastTimer); toastTimer = null; if (text && !sticky) toastTimer = later(() => { if (msgEl) { msgEl.className = 'rmsg'; } }, ms || 2600);
  }

  // ---- settings (kept on this device). v2: the cooldown bars are off by default, so an older saved "on" is ignored once.
  function loadSettings() {
    const s = Object.assign({}, DEFAULT_SETTINGS); s.keys = {};
    try { const raw = JSON.parse(localStorage.getItem('cwfRoyale') || '{}'); Object.keys(DEFAULT_SETTINGS).forEach(k => { if (typeof raw[k] === typeof DEFAULT_SETTINGS[k] && !(k === 'cd' && raw.v !== 2)) s[k] = raw[k]; }); if (raw.keys && typeof raw.keys === 'object') Object.keys(raw.keys).forEach(id => { if (KEY_ACTIONS.some(a => a[0] === id) && typeof raw.keys[id] === 'string' && raw.keys[id].length <= 30) s.keys[id] = raw.keys[id]; }); if (!BOARD_THEMES.some(t => t[0] === s.boardTheme)) s.boardTheme = 'same'; } catch (e) { /* no storage or bad data: defaults */ }
    return s;
  }
  const saveSettings = () => { try { localStorage.setItem('cwfRoyale', JSON.stringify(Object.assign({ v: 2 }, settings))); } catch (e) { /* private mode: not remembered */ } };
  function loadGame() {                                                  // game options live apart from your options; older saves kept them together, so they are carried over once
    const g = Object.assign({}, DEFAULT_GAME);
    try {
      const raw = JSON.parse(localStorage.getItem('cwfRoyaleGame') || 'null'), old = JSON.parse(localStorage.getItem('cwfRoyale') || '{}'), src = raw || old;
      if (src.orderCd === 0 || src.orderCd === 2) g.orderCd = src.orderCd; if (['off', 'normal', 'fast'].indexOf(src.kingHeal) >= 0) g.kingHeal = src.kingHeal; if (typeof src.royalPowers === 'boolean') g.royalPowers = src.royalPowers;
    } catch (e) { /* defaults */ }
    return g;
  }
  const saveGame = () => { try { localStorage.setItem('cwfRoyaleGame', JSON.stringify(Object.assign({ v: 1 }, game))); } catch (e) { /* not remembered */ } };
  // ---- saved decks: a built-in Default deck (cannot be edited) and your own named decks (kept on this device)
  const DECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="12" height="13" rx="2"/><path d="M8 5h10a2 2 0 0 1 2 2v11"/><path d="M7 15l3-3 3 3"/></svg>';
  const DECK_KEY = 'cwfRoyaleDecks', MAX_DECKS = 12;
  const deckEntries = () => [{ id: 'default', name: 'Default deck', cards: Royale.DEFAULT_DECK.slice(), locked: true }].concat(decks);
  const activeEntry = () => deckEntries().find(d => d.id === activeDeck) || deckEntries()[0];
  function syncDeck() { const e = activeDeck === 'default' ? null : decks.find(d => d.id === activeDeck); if (!e) activeDeck = 'default'; deck = e ? e.cards : Royale.DEFAULT_DECK.slice(); }
  function loadDecks() {
    try {
      const raw = JSON.parse(localStorage.getItem(DECK_KEY) || '{}'); decks = (Array.isArray(raw.list) ? raw.list : []).filter(d => d && typeof d.id === 'string' && Array.isArray(d.cards) && d.id !== 'default').slice(0, MAX_DECKS)
        .map(d => ({ id: String(d.id).slice(0, 24), name: cleanTxt(d.name, 20) || 'My deck', cards: d.cards.filter(c => typeof c === 'string' && Royale.CARDS[c]).slice(0, 8), royal: Royale.ROYALS[d.royal] ? d.royal : 'sovereign' })); activeDeck = typeof raw.active === 'string' ? raw.active : 'default';
    } catch (e) { decks = []; activeDeck = 'default'; }
    syncDeck();
  }
  const saveDecks = () => { try { localStorage.setItem(DECK_KEY, JSON.stringify({ v: 1, active: activeDeck, list: decks.filter(d => d.id !== '_test') })); } catch (e) { /* not remembered */ } };
  const myRoyal = () => { const e = activeEntry(); return e && Royale.ROYALS[e.royal] ? e.royal : 'sovereign'; };
  function newDeck(name, cards, royal) { if (decks.length >= MAX_DECKS) return null; const d = { id: 'd' + Math.floor(now()).toString(36) + Math.floor(Math.random() * 1e6).toString(36), name: cleanTxt(name, 20) || 'My deck', cards: (cards || []).slice(0, 8), royal: Royale.ROYALS[royal] ? royal : 'sovereign' }; decks.push(d); activeDeck = d.id; syncDeck(); saveDecks(); return d; }
  function renameDeck(id, name) { const d = decks.find(x => x.id === id); if (d) { d.name = cleanTxt(name, 20) || d.name; saveDecks(); } }
  function deleteDeck(id) { decks = decks.filter(d => d.id !== id); if (activeDeck === id) activeDeck = 'default'; syncDeck(); saveDecks(); }
  const cleanPfp = v => { try { return typeof safePfp === 'function' ? safePfp(v) : ''; } catch (e) { return ''; } };
  const myPfp = () => { try { return typeof profile !== 'undefined' && profile ? cleanPfp(profile.pfp) : ''; } catch (e) { return ''; } };
  function copyLink(text, btn, label) {                                  // the classic game's copyText when it exists, else the clipboard directly
    const done = () => { const o = label; btn.textContent = 'Copied \u2713'; later(() => { btn.textContent = o; }, 1500); };
    try { if (typeof copyText === 'function') return copyText(text, btn, label); navigator.clipboard.writeText(text).then(done, () => { if (typeof window.prompt === 'function') window.prompt('Copy this:', text); }); } catch (e) { try { window.prompt('Copy this:', text); } catch (e2) { /* no clipboard */ } }
  }

  // ---- icons: the existing piece icons (art() in js/skins.js) plus the new ones above; the unicode glyph is the fallback
  function iconSvg(code) {
    if (NEW_ICONS[code]) return NEW_ICONS[code];
    try { if (typeof art === 'function') { const a = art(code); if (a) return a; } } catch (e) { /* fall back to the glyph */ }
    return null;
  }
  function setIcon(e, code) { const svg = iconSvg(code); if (svg) e.innerHTML = svg; else e.textContent = GLYPH[code] || '?'; }
  function iconImage(code, color) {                           // an <img> of the icon in one colour, for the canvas; null until it has loaded (or if there is no icon)
    if (typeof Image === 'undefined') return null; const key = code + '|' + color; let rec = icons.get(key);
    if (rec) return rec.ok ? rec.img : null;
    const svg0 = iconSvg(code); rec = { ok: false, img: null }; icons.set(key, rec); if (!svg0) return null;
    const det = color === DARK ? LIGHT : DARK, svg = svg0.replace(/currentColor/g, color).replace(/var\(--dets?\)/g, det).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" ');
    try { const img = new Image(); rec.img = img; img.onload = () => { rec.ok = true; }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); } catch (e) { /* no icon */ }
    return null;
  }

  // ---- building the page
  function build() {
    settings = loadSettings(); game = loadGame(); loadDecks(); const K = Royale.CONSTANTS;
    root = el('div'); root.id = 'royaleUI';
    // top bar: Options and Quit are always reachable. The first element leaves room for the hub's "Games" button, which stays on top while this screen is open.
    const bar = el('div', 'rbar'); bar.appendChild(el('span', 'rgap')); bar.appendChild(el('span', 'rspacer')); oppEl = el('span', 'ropp', ''); timerEl = el('span', 'rtimer', '3:00');
    bar.appendChild(oppEl); bar.appendChild(timerEl);
    pauseBtn = el('button', 'rpause', 'Pause'); pauseBtn.addEventListener('click', togglePause); bar.appendChild(pauseBtn);
    profChip = el('div', 'rprof'); profChip.av = el('span', 'rav'); profChip.nm = el('span', 'rprofname'); profChip.appendChild(profChip.av); profChip.appendChild(profChip.nm); profChip.title = 'Your profile (the same as in classic chess): click to edit'; profChip.addEventListener('click', openProfile); bar.appendChild(profChip);
    infoBtn = el('button', 'rinfobtn', '\u2630'); infoBtn.title = 'Players, orders, King and emotes'; infoBtn.addEventListener('click', () => { root.className = root.className.indexOf(' rshowinfo') >= 0 ? root.className.replace(' rshowinfo', '') : root.className + ' rshowinfo'; infoShown = root.className.indexOf(' rshowinfo') >= 0; }); bar.appendChild(infoBtn);
    guideBtn = el('button', 'rguide', '?'); guideBtn.title = 'Guide: how to play'; guideBtn.addEventListener('click', () => (drawerOn ? closeDrawer() : openGuide())); bar.appendChild(guideBtn);
    optBtn = el('button', 'ropt', '\u2699'); optBtn.title = 'Options'; optBtn.addEventListener('click', () => (overlayOn ? closeOverlay() : openOptions())); bar.appendChild(optBtn);
    quitBtn = el('button', 'rquit', 'Quit match'); quitBtn.title = 'End this match and go back to the Chess Royale menu'; quitBtn.addEventListener('click', quit); bar.appendChild(quitBtn); root.appendChild(bar);
    const main = el('div', 'rmain');
    // LEFT: Material and the hand
    const left = el('div', 'rside rleft'), mat = el('div', 'rmat'), mh = el('div', 'rmathead'); mh.appendChild(el('span', 'rmatlabel', 'MATERIAL')); matRateEl = el('span', 'rmatrate', 'x1'); mh.appendChild(matRateEl); mat.appendChild(mh);
    const big = el('div', 'rmatbig'); matNum = el('b', 'rmatnum', '5'); big.appendChild(matNum); big.appendChild(el('small', '', ' / ' + K.MAT_MAX)); mat.appendChild(big);
    const pips = el('div', 'rpips'); matPips = []; for (let i = 0; i < K.MAT_MAX; i++) { const p = el('div', 'rpip'), f = el('div', 'rpipfill'); p.appendChild(f); pips.appendChild(p); matPips.push(f); } mat.appendChild(pips); left.appendChild(mat);
    const row = el('div', 'rhand');
    for (let i = 0; i < 4; i++) {
      const b = el('button', 'rcard'), g = el('span', 'g'), tx = el('span', 'rcardtxt'), n = el('b', 'n'), k = el('small', 'k'), c = el('span', 'c');
      tx.appendChild(n); tx.appendChild(k); b.appendChild(g); b.appendChild(tx); b.appendChild(c);
      b.addEventListener('pointerdown', e => cardDown(i, e)); b.addEventListener('pointermove', cardMove); b.addEventListener('pointerup', cardUp); b.addEventListener('pointercancel', cardCancel);
      b.addEventListener('click', () => { if (now() - suppressAt < 350) { suppressAt = -1e9; return; } pick(i); });          // the click the browser sends right after a drag is ignored
      hand.push({ b, g, n, c, k, card: null }); row.appendChild(b);
    }
    left.appendChild(row); nextEl = el('div', 'rnext'); nextEl.appendChild(el('small', '', 'NEXT')); const ng = el('span', 'g'); nextEl.appendChild(ng); nextEl.g = ng; nextEl.nm = el('span', 'nn'); nextEl.appendChild(nextEl.nm); left.appendChild(nextEl);
    cardHint = el('p', 'rhint', ''); left.appendChild(cardHint); refreshCardHint();
    // CENTRE: the board
    wrapEl = el('div', 'rwrap'); canvas = el('canvas');
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointerleave', () => { hover = null; }); 
    wrapEl.appendChild(canvas); msgEl = el('div', 'rmsg'); wrapEl.appendChild(msgEl);
    panel = el('div', 'rpanel'); panelBody = el('div', 'rpanelbody'); panel.appendChild(panelBody); wrapEl.appendChild(panel);
    // RIGHT: towers, inspector, orders, King, chat
    const right = el('div', 'rside rright'); right.appendChild(el('h4', 'rh', 'Players')); towerRows = {};
    ['top', 'bottom'].forEach(s => {
      const r = el('div', 'rtow'), head = el('div', 'rtowhead'), av = el('span', 'rav'), lab = el('b', 'rtowlab', s === 'top' ? 'Enemy' : 'You'); head.appendChild(av); head.appendChild(lab); r.appendChild(head); const o = { lab, av };
      ['fortress', 'bl', 'br', 'king'].forEach(k => { const bar_ = el('div', 'rtbar' + (k === 'fortress' ? ' big' : '') + (k === 'king' ? ' kingbar' : '')), fl = el('div', 'rtfill'), tx = el('span', 'rtnum'); bar_.appendChild(fl); bar_.appendChild(tx); bar_.title = k === 'fortress' ? 'Fortress' : k === 'king' ? 'King' : 'Bastion'; r.appendChild(bar_); o[k] = { fl, tx }; });
      towerRows[s] = o; right.appendChild(r);
    });
    right.appendChild(el('h4', 'rh', 'Inspector')); infoEl = el('div', 'rinspect', ''); right.appendChild(infoEl);
    right.appendChild(el('h4', 'rh', 'Orders')); selInfo = el('div', 'rinfo', 'Nothing selected'); right.appendChild(selInfo);
    const ords = el('div', 'rords'); allBtn = el('button', 'rbtn', 'Select all'); allBtn.title = 'Select every piece you have (A)'; allBtn.addEventListener('click', selectAll); ords.appendChild(allBtn);
    ['attack', 'hold'].forEach(o => { const b = el('button', 'rbtn off', ''); b.addEventListener('click', () => sendOrder(o)); ordBtns[o] = b; ords.appendChild(b); });
    mvBtn = el('button', 'rbtn off', ''); mvBtn.addEventListener('click', () => armMode('move')); ords.appendChild(mvBtn);
    fcBtn = el('button', 'rbtn off', ''); fcBtn.addEventListener('click', () => armMode('focus')); ords.appendChild(fcBtn);
    { const b = el('button', 'rbtn off hidden', ''); b.addEventListener('click', () => sendOrder('promote')); ordBtns.promote = b; ords.appendChild(b); }
    desBtn = el('button', 'rbtn', ''); desBtn.addEventListener('click', clearSel); ords.appendChild(desBtn);
    depBtn = el('button', 'rbtn rdep', 'New pieces: Attack'); depBtn.addEventListener('click', () => setDeploy(sim && sim.st.deployStance && sim.st.deployStance[me] === 'hold' ? 'attack' : 'hold')); ords.appendChild(depBtn);
    refreshKeyLabels();
    right.appendChild(ords);
    skillBox = el('div', 'rskills hidden'); skillTitle = el('div', 'rskilltitle', ''); skillBox.appendChild(skillTitle); for (let i = 0; i < 4; i++) { const b = el('button', 'rbtn skill', ''); b.addEventListener('click', () => useSkill(i + 1)); skillBtns.push(b); skillBox.appendChild(b); } right.appendChild(skillBox);
    promoRow = el('div', 'rpromo hidden'); promoRow.appendChild(el('span', '', 'Promote to:'));
    [['auto', 'Auto'], ['n', 'n'], ['b', 'b'], ['r', 'r'], ['q', 'q']].forEach(p => { const b = el('button', 'rbtn'); if (p[0] === 'auto') b.textContent = 'Auto'; else { const g = el('span', 'g'); setIcon(g, p[1]); b.appendChild(g); b.title = Royale.DEFS[p[1]].name; } b.addEventListener('click', () => sendPromoteTo(p[0])); promoRow.appendChild(b); });
    right.appendChild(promoRow);
    kingBtn = el('button', 'rbtn rking', 'Send King'); kingBtn.title = 'Send your King out to fight for free (the Fortress goes quiet while he is away)'; kingBtn.addEventListener('click', kingButton); right.appendChild(kingBtn);
    emoBtn = el('button', 'rbtn remo', '\uD83D\uDE00 Emotes'); emoBtn.title = 'Send a reaction'; emoRow = el('div', 'remorow hidden'); emotes().forEach(em => { const b = el('button', '', em); b.addEventListener('click', () => sendEmote(em)); emoRow.appendChild(b); });
    emoBtn.addEventListener('click', () => { emoRow.className = 'remorow' + (emoRow.className.indexOf('hidden') >= 0 ? '' : ' hidden'); }); right.appendChild(emoBtn); right.appendChild(emoRow);
    chatWrap = el('div', 'rchat'); chatEl = el('div', 'rchatlines'); chatIn = el('input', 'rchatin'); chatIn.placeholder = 'Chat (Enter to send)'; chatIn.maxLength = 200;
    chatIn.addEventListener('keydown', e => { if (e.key === 'Enter') { if (sendChat(chatIn.value)) chatIn.value = ''; } e.stopPropagation(); });
    chatWrap.appendChild(chatEl); chatWrap.appendChild(chatIn); chatWrap.style.display = 'none'; right.appendChild(chatWrap);
    main.appendChild(left); main.appendChild(wrapEl); main.appendChild(right); root.appendChild(main);
    overlay = el('div', 'rover hidden'); overlayBody = el('div', 'roverbox'); overlay.appendChild(overlayBody); overlay.addEventListener('click', e => { if (e.target === overlay) closeOverlay(); }); root.appendChild(overlay);
    drawer = el('div', 'rdrawer hidden'); const dh = el('div', 'rdrawerhead'); dh.appendChild(el('b', '', 'Guide')); const dx = el('button', 'rsmall', '\u2715'); dx.title = 'Close'; dx.addEventListener('click', () => closeDrawer()); dh.appendChild(dx); drawer.appendChild(dh); drawerBody = el('div', 'rdrawerbody'); drawer.appendChild(drawerBody); root.appendChild(drawer);
    dragGhost = el('div', 'rdragghost hidden'); const dg = el('span', 'g'); dragGhost.appendChild(dg); dragGhost.g = dg; root.appendChild(dragGhost);
    document.body.appendChild(root); syncRoot();
    if (typeof window !== 'undefined' && window.addEventListener) { window.addEventListener('resize', resize); window.addEventListener('keydown', onKey, true); }
    if (typeof ResizeObserver !== 'undefined') { try { new ResizeObserver(() => resize()).observe(wrapEl); } catch (e) { /* the window resize event still works */ } }
  }
  function syncRoot() {
    const menuish = mode !== 'play' && mode !== 'over';
    root.className = (visible ? '' : 'hidden') + (infoShown ? ' rshowinfo' : '') + (low ? ' rlow' : '') + (spec ? ' rspec' : '') + (menuish ? ' rmenu' : '') + (mode === 'over' ? ' rover_' : '');
    if (quitBtn) quitBtn.textContent = mode === 'over' ? 'Back to menu' : 'Quit match';
  }
  // A panel covers the board area. Buttons: { label, go, on (green = the main action), danger, title }.
  function showPanel(title, text, extras, buttons, opts) {
    opts = opts || {}; panelBody.innerHTML = '';
    if (opts.back) { const h = el('div', 'rphead'), bk = el('button', 'rback', '\u2039 ' + opts.back.label); bk.addEventListener('click', opts.back.go); h.appendChild(bk); if (title) h.appendChild(el('h2', '', title)); panelBody.appendChild(h); }
    else if (title) panelBody.appendChild(el('h2', '', title));
    if (text) panelBody.appendChild(el('p', '', text)); extras.forEach(x => panelBody.appendChild(x));
    if (buttons.length) { const r = el('div', 'rrow'); buttons.forEach(b => { const x = el('button', b.on ? 'primary' : b.danger ? 'danger' : '', b.label); if (b.title) x.title = b.title; x.addEventListener('click', b.go); r.appendChild(x); }); panelBody.appendChild(r); }
    panel.className = 'rpanel' + (mode === 'menu' || mode === 'wait' ? ' solid' : ''); syncRoot();
  }
  const hidePanel = () => { panel.className = 'rpanel hidden'; syncRoot(); };
  const section = t => el('h3', 'rsec', t);
  const backBtn = go => ({ label: 'Back', go: go || menu });

  // ---- the little diagram of what a card does
  function pattern(code, N0) {
    const K = Royale.CONSTANTS, tower = code === 'fortress' || code === 'bastion', N = tower ? (code === 'fortress' ? 11 : 8) : (Royale.DEFS[code] && Royale.DEFS[code].fixed ? 2 * Royale.DEFS[code].range + 1 : code === '\u03bd' ? 9 : (N0 || 7)), c = (N - 1) / 2, FX = Royale.DEFS[code] && Royale.DEFS[code].fixed ? Royale.DEFS[code] : null, ORG = [0, 0], g = el('div', 'rpat'), cells = {}, icons = {};
    g.style.gridTemplateColumns = 'repeat(' + N + ', 1fr)';
    const P = tower ? null : PATTERN[code], put = (dx, dy, cls) => { const i = c + dx, j = c - dy; if (i >= 0 && i < N && j >= 0 && j < N && !(cells[j * N + i] && cls === 'at')) cells[j * N + i] = cls; };
    const at = (dx, dy, ic) => { const i = c + dx, j = c - dy; if (i >= 0 && i < N && j >= 0 && j < N) icons[j * N + i] = ic; };
    let fp = null;
    if (tower) {                                                           // an even board for the Bastion (8 wide), 11 wide for the Fortress; the icon covers the squares the tower covers
      fp = code === 'fortress' ? [4, 6] : [3, 4]; const R = code === 'fortress' ? K.FORTRESS_RANGE : K.TOWER_RANGE;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const gx = Math.max(fp[0] - i, 0, i - fp[1]), gy = Math.max(fp[0] - j, 0, j - fp[1]); if (gx === 0 && gy === 0) cells[j * N + i] = 'ft'; else if (code === 'fortress' ? (gx <= K.FORTRESS_RANGE && gy <= K.FORTRESS_RANGE_Y) : Math.max(gx, gy) <= R) cells[j * N + i] = 'at'; }
    } else if (FX) {                                                       // a building: every square it can hit, in all directions
      for (let dy = -FX.range; dy <= FX.range; dy++) for (let dx = -FX.range; dx <= FX.range; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); if (d >= (FX.minRange || 0) && d <= FX.range && d > 0) put(dx, dy, 'at'); }
      at(0, 0, code);
    } else {
      (P.mv || []).forEach(d => put(d[0], d[1], 'mv')); (P.at || []).forEach(d => put(d[0], d[1], 'at')); (P.dep || []).forEach(d => put(d[0] + ORG[0], d[1] + ORG[1], 'dep'));
      if (!P.dep) at(0, 0, code);
      else if (code === 'ph' || code === 'phb') [-1, 0, 1].forEach(d => at(d, 0, code === 'ph' ? 'p' : '\u03c1'));                      // the three pawns
      else if (code === 'barr') [-1, 0, 1].forEach(d => at(d, 0, 'barr'));                 // the three barricades
      else at(ORG[0], ORG[1], code);                                                        // a spell: its icon in the middle of the area (the Skewer: on the square you pick)
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = cells[j * N + i], d = el('div', 'rg' + ((i + j) % 2 ? ' d' : '') + (k ? ' ' + k : '')); if (icons[j * N + i]) setIcon(d, icons[j * N + i]); g.appendChild(d); }
    if (tower) { const o = el('div', 'rpaticon'); o.style.left = (100 * fp[0] / N) + '%'; o.style.top = (100 * fp[0] / N) + '%'; o.style.width = (100 * (fp[1] - fp[0] + 1) / N) + '%'; o.style.height = (100 * (fp[1] - fp[0] + 1) / N) + '%'; setIcon(o, code); g.appendChild(o); g.className = 'rpat tower' + N; }
    return g;
  }
  const KIND = { piece: 'Piece', phalanx: 'Formation', spell: 'Spell' };
  function cardFacts(id) {                                              // rows for the details panel, built from the real numbers
    const K = Royale.CONSTANTS, C = Royale.CARDS[id], rows = [];
    if (id === 'fortress') return { name: 'Fortress', tag: 'Tower \u00B7 3x3', rows: [['Health', K.FORTRESS_HP], ['Damage', K.FORTRESS_DMG], ['Fires every', secs(K.FORTRESS_CD)], ['Range', K.FORTRESS_RANGE + ' squares sideways (the edge files too), ' + K.FORTRESS_RANGE_Y + ' forward; never across the river'], ['While the King is out', 'It stops firing'], ['If it falls', 'You lose, unless the King is out: then the match goes on until he is defeated']], prio: PRIORITY.fortress, text: 'Your main tower. Destroy the enemy Fortress to win. The King lives inside it and heals there.', pat: 'fortress', legend: 'Red dots: the squares it can hit.' };
    if (id === 'bastion') return { name: 'Bastion', tag: 'Tower \u00B7 2x2', rows: [['Health', K.BASTION_HP], ['Damage', K.BASTION_DMG], ['Fires every', secs(K.BASTION_CD)], ['Range', K.TOWER_RANGE + ' squares from its edge; never across the river']], prio: PRIORITY.bastion, text: 'Each side has two, guarding the bridges. Destroying them wins on towers at time up and opens the way to the Fortress.', pat: 'bastion', legend: 'Red dots: the squares it can hit.' };
    if (id === 'k') return { name: 'King', tag: 'Your King', rows: [['Health', K.KING_HP + ' (his own once he is out; at home he shares the Fortress\u2019s)'], ['Damage', Royale.KING.dmg], ['Acts every', secs(Royale.KING.cd)], ['Reach', 'The 8 squares next to him'], ['Steps', 'One square per action'], ['Goes out after', secs(K.KING_DELAY)], ['Recall', secs(K.KING_RECALL) + ', not in the first ' + secs(K.KING_OUT_LOCK) + ' (unless he is below 30%)'], ['Rests for', secs(K.KING_COOLDOWN) + ' after coming home'], ['Heals at home', '1 Health per second once the Fortress has been left alone for ' + secs(K.KING_REGEN_IDLE) + ' (a game option)']], prio: PRIORITY.k, text: 'Tough and hard-hitting, but he only covers the 3x3 around him. If your Fortress falls while he is out the match goes on until he is dead; he can no longer come home or heal. If he is killed you lose at once.', pat: 'k', legend: 'Green: where he can step and hit.' };
    rows.push(['Cost', C.cost + ' Material']);
    if (C.kind === 'piece') {
      const D = Royale.DEFS[id], ord = Royale.ORDERS[id], reach = { p: 'One step forward, hits diagonally forward', n: 'Leaps (2,1) over anything', b: 'Diagonals, up to ' + K.SLIDE_REACH + ' squares', r: 'Files and ranks, up to ' + K.SLIDE_REACH + ' squares', q: 'Any direction, up to ' + K.SLIDE_REACH + ' squares', '\u03b3': 'Leaps (3,1) over anything', '\u03c0': 'Any square within ' + Royale.DEFS['\u03c0'].range + ' (pieces only)', '\u03c5': 'Any square ' + Royale.DEFS['\u03c5'].minRange + ' to ' + Royale.DEFS['\u03c5'].range + ' away (towers first, then pieces)', '\u03c1': 'Steps diagonally forward, hits straight ahead', '\u03c8': 'One step in a straight line', '\u03be': 'Leaps exactly (2,2) over anything (towers only)', '\u03bd': 'Knight jump repeated along a line, up to 2' }[id];
      rows.push(['Health', D.hp], ['Damage', D.dmg], D.cdMove && D.cdAtk ? ['Intervals', 'Moves every ' + secs(D.cdMove) + ', attacks every ' + secs(D.cdAtk)] : ['Acts every', secs(D.cd)], ['Arrives after', secs(D.delay)], ['Reach', reach], ['Orders', ord ? ord.map(cap).join(', ') : D.fixed ? 'None (it never moves)' : 'None (it follows its own plan)']);
      if (['b', 'r', 'q'].indexOf(id) >= 0) rows.push(['When it hits', 'Slides next to the target first']);
      if (D.fixed) rows.push(['Lasts', secs(D.life)], ['Moves', 'Never']);
    } else if (C.kind === 'phalanx') rows.push(['Makes', '3 ' + Royale.DEFS[C.piece || 'p'].name + 's side by side'], ['Arrives after', secs(C.delay)]);
    else { rows.push(['Area', id === 'skewer' ? '1 x ' + C.len + ' squares, centred on the square you pick' : id === 'barr' ? '3 squares in a row' : (2 * C.r + 1) + 'x' + (2 * C.r + 1) + ' squares'], ['Lands after', secs(C.delay)]); if (C.freeze) rows.push(['Freezes for', secs(C.freeze)]); if (C.dmg) rows.push(['Damage', C.dmg + ' to each enemy piece, once'], ['Stays live', secs(C.linger)]); if (C.heal) rows.push(['Heals', C.heal + ' Health each']); if (C.life) rows.push(['Lasts', secs(C.life)]); }
    return { name: C.name, tag: (C.fixed ? 'Building' : KIND[C.kind]) + ' \u00B7 ' + C.cost + ' Material', rows, prio: PRIORITY[id] || '', text: CARD_TEXT[id] || '', pat: id, legend: id === 'skewer' ? 'Gold: the strip, centred on the square you pick (the arrow): 3 squares each way along the file.' : C.fixed ? 'Red: every square it can shoot at, in all directions and over everything' + (Royale.DEFS[id].minRange ? ' (not the ones closer than ' + Royale.DEFS[id].minRange + ')' : '') + '. It never moves.' : C.kind === 'piece' ? (id === 'p' || id === '\u03c1' ? 'Green: where it steps. Red: where it hits.' : 'Green: squares it can move to and attack.') : 'Gold: the squares it covers.' };
  }
  // ---- the main menu: a few clear choices, nothing else
  function menu() {
    mode = 'menu'; stopLoop(); leaveNet(); me = 'w'; low = false; closeOverlay(true); closeDrawer(true); chatWrap.style.display = 'none'; toast(''); updateOpp(); paused = false; pauseBtn.textContent = 'Pause'; updateProfile();
    const hero = el('div', 'rhero'); hero.appendChild(el('div', 'rlogo', '\u265B')); hero.appendChild(el('h1', '', 'Chess Royale')); hero.appendChild(el('p', 'rsub', 'Real-time chess. Spend Material, deploy pieces, break the Fortress.'));
    // your deck, like Clash Royale: click a card to read it in the Deck screen
    const ds = el('div', 'rdeckstrip'), dh = el('div', 'rdeckhead'); dh.appendChild(el('b', '', activeEntry().name)); dh.appendChild(el('small', deck.length === 8 ? '' : 'bad', deck.length + '/8 cards')); ds.appendChild(dh);
    const cards = el('div', 'rstripcards'); for (let i = 0; i < 8; i++) { const id = deck[i], t = el('button', 'rstripcard' + (id ? '' : ' empty')); if (id) { const g = el('span', 'g'); setIcon(g, id); t.appendChild(g); t.appendChild(el('span', 'cs', String(Royale.CARDS[id].cost))); t.title = Royale.CARDS[id].name + ': click for details'; } t.addEventListener('click', () => { if (id) focusCard = id; deckPanel(); }); cards.appendChild(t); } ds.appendChild(cards);
    const row = el('div', 'rplayrow'), playB = el('button', 'rbig primary', 'Play'); playB.title = 'Play against the bot or a friend'; playB.addEventListener('click', playPanel);
    const deckB = el('button', 'rdeckicon'); deckB.title = 'Deck: choose and edit your cards'; deckB.innerHTML = DECK_ICON; if (deck.length !== 8) deckB.appendChild(el('i', 'bad', '!')); deckB.addEventListener('click', () => deckPanel());
    row.appendChild(playB); row.appendChild(deckB);
    showPanel('', '', [hero, ds, row, el('p', 'rnetmsg', netInfo)], []);
  }
  function optionsBox(kind) {                                            // the list of option rows: kind 'user' (how it looks on this device) or 'game' (rules of the matches you start)
    const isGame = kind === 'game', store = isGame ? game : settings, TEXT = isGame ? GAME_TEXT : SETTING_TEXT, save = isGame ? saveGame : saveSettings, DEF = isGame ? DEFAULT_GAME : DEFAULT_SETTINGS, wrap = el('div', 'roptwrap'), box = el('div', 'rsettings');
    let ctl = false;
    const drawControls = () => {
      box.innerHTML = ''; const head = el('div', 'rsetrow'), back = el('button', 'rsmall', '\u2039 Back to options'); back.addEventListener('click', () => { rebinding = null; ctl = false; draw(); }); head.appendChild(back); box.appendChild(head);
      box.appendChild(el('p', 'rdecknote', 'Click a key, then press the new one (Backspace unbinds it, Esc cancels). Esc always cancels an armed order or clears the selection and cannot be changed.'));
      KEY_ACTIONS.forEach(a => { const row = el('div', 'rsetrow'), tx = el('span', 'rsettext'), seg = el('div', 'rseg2'); tx.appendChild(el('b', '', a[1])); row.appendChild(tx);
        const b = el('button', rebinding === a[0] ? 'on' : '', rebinding === a[0] ? 'Press a key\u2026' : keyLabel(bindingOf(a[0]))); b.addEventListener('click', () => { rebinding = rebinding === a[0] ? null : a[0]; drawControls(); }); seg.appendChild(b); row.appendChild(seg); box.appendChild(row); });
    };
    const draw = () => {
      box.innerHTML = ''; rebindRedraw = () => { if (ctl) drawControls(); };
      if (ctl) { drawControls(); return; }
      Object.keys(TEXT).forEach(k => {
        const row = el('div', 'rsetrow'), tx = el('span', 'rsettext'), seg = el('div', 'rseg2'); tx.appendChild(el('b', '', TEXT[k][0])); tx.appendChild(el('small', '', TEXT[k][1])); row.appendChild(tx);
        const ch = k === 'orderCd' ? [[2, '2 s'], [0, 'None']] : k === 'kingHeal' ? [['off', 'Off'], ['normal', 'Normal'], ['fast', 'Fast']] : [[true, 'On'], [false, 'Off']];
        ch.forEach(c => { const b = el('button', store[k] === c[0] ? 'on' : '', c[1]); b.addEventListener('click', () => { store[k] = c[0]; save(); draw(); }); seg.appendChild(b); }); row.appendChild(seg); box.appendChild(row);
      });
      if (!isGame) {                                                      // board colours, like the themes in classic chess
        const row = el('div', 'rsetrow'), tx = el('span', 'rsettext'), sw = el('div', 'rswatches'); tx.appendChild(el('b', '', 'Board colours')); tx.appendChild(el('small', '', '\u201CSame as chess\u201D follows the board colours chosen in classic chess.')); row.appendChild(tx);
        BOARD_THEMES.forEach(t => { const b = el('button', 'rswatch' + (settings.boardTheme === t[0] ? ' on' : '')); b.title = t[1]; if (t[2]) { const l = el('i'), d = el('i'); l.style.background = t[2]; d.style.background = t[3]; b.appendChild(l); b.appendChild(d); } else b.textContent = 'Auto'; b.addEventListener('click', () => { settings.boardTheme = t[0]; saveSettings(); palette = null; boardColors(); draw(); }); sw.appendChild(b); }); row.appendChild(sw); box.appendChild(row);
        { const row2 = el('div', 'rsetrow'), tx2 = el('span', 'rsettext'), seg2 = el('div', 'rseg2'); tx2.appendChild(el('b', '', 'Controls')); tx2.appendChild(el('small', '', 'Change the keys for cards, orders, selection and (later) royal abilities.')); row2.appendChild(tx2); const cb = el('button', '', 'Change keys\u2026'); cb.addEventListener('click', () => { ctl = true; draw(); }); seg2.appendChild(cb); row2.appendChild(seg2); box.appendChild(row2); }
      }
    };
    draw(); wrap.appendChild(box); const reset = el('button', 'rsmall', 'Reset to default'); reset.title = 'Put every option back to how it started'; reset.addEventListener('click', () => { Object.keys(DEF).forEach(k => { store[k] = DEF[k]; }); save(); palette = null; boardColors(); draw(); }); wrap.appendChild(reset); return wrap;
  }
  let hostDraft = '';
  function playPanel() {                                                 // Play: a bot match or a friend match, and the game options for it
    mode = 'menu'; const cols = el('div', 'rplaycols'), left = el('div', 'rplayleft'), right = el('div', 'rplayright');
    const dk = el('p', 'rdecknote'); dk.appendChild(el('span', '', 'Deck: ' + activeEntry().name + ' (' + deck.length + '/8) ')); const ch = el('button', 'rsmall', 'Change'); ch.addEventListener('click', () => deckPanel()); dk.appendChild(ch);
    const botBox = el('div', 'rcardbox'); botBox.appendChild(el('h3', 'rsec', 'Play vs Bot')); const seg = el('div', 'rseg2'), segB = {};
    ['easy', 'normal', 'hard'].forEach(l => { const b = el('button', level === l ? 'on' : '', cap(l)); b.title = 'Bot difficulty'; b.addEventListener('click', () => { level = l; Object.keys(segB).forEach(k => { segB[k].className = k === level ? 'on' : ''; }); }); segB[l] = b; seg.appendChild(b); });
    const brow = el('div', 'rrow rline'); brow.appendChild(el('span', 'rlabel', 'Difficulty')); brow.appendChild(seg); botBox.appendChild(brow);
    const startB = el('button', 'primary', 'Start match'); startB.addEventListener('click', () => { if (deck.length === 8) startBot(); else toast('Pick exactly 8 cards in your deck first'); }); if (deck.length !== 8) startB.className += ' off'; botBox.appendChild(startB);
    const fixedIn = el('input', 'rcode'); fixedIn.placeholder = 'Optional'; fixedIn.maxLength = 20; fixedIn.value = hostDraft || savedCode(); fixedIn.addEventListener('input', () => { hostDraft = fixedIn.value; });
    const tip = el('button', 'rtipbtn', '?'); tip.title = 'About room codes';
    const tipText = el('p', 'rtip' + (tipOpen ? '' : ' hidden'), 'Hosting: leave the code empty for a random room each time, or type your own (7 or more letters or digits is safer) to keep the SAME room every time, so friends can bookmark one link. It is remembered on this device. Joining: type a friend\u2019s code, or Watch to spectate.');
    tip.addEventListener('click', () => { tipOpen = !tipOpen; tipText.className = 'rtip' + (tipOpen ? '' : ' hidden'); });
    const hostRow = el('div', 'rrow rline'); hostRow.appendChild(el('span', 'rlabel', 'Your room code')); hostRow.appendChild(fixedIn); hostRow.appendChild(tip);
    const hostB = el('button', 'primary', 'Host a match'); hostB.addEventListener('click', () => { if (deck.length === 8) hostMatch(fixedIn.value); else { netInfo = 'Pick exactly 8 cards in your deck first.'; playPanel(); } });
    const joinRow = el('div', 'rrow rline'), codeIn = el('input', 'rcode'); codeIn.placeholder = 'Room code'; codeIn.maxLength = 20; codeIn.value = '';
    const joinBtn = el('button', 'primary', 'Join'), watchBtn = el('button', '', 'Watch'); joinBtn.addEventListener('click', () => joinRoom(codeIn.value, false)); watchBtn.addEventListener('click', () => joinRoom(codeIn.value, true)); watchBtn.title = 'Watch their match without playing';
    joinRow.appendChild(el('span', 'rlabel', 'Friend\u2019s code')); joinRow.appendChild(codeIn); joinRow.appendChild(joinBtn); joinRow.appendChild(watchBtn);
    const friendBox = el('div', 'rcardbox'); friendBox.appendChild(el('h3', 'rsec', 'Play with a friend')); friendBox.appendChild(hostRow); friendBox.appendChild(tipText); friendBox.appendChild(hostB); friendBox.appendChild(el('hr', 'rhr')); friendBox.appendChild(joinRow);
    left.appendChild(dk); left.appendChild(botBox); left.appendChild(friendBox);
    const gbox = el('div', 'rcardbox'); gbox.appendChild(el('h3', 'rsec', 'Game options')); gbox.appendChild(el('p', 'rsmallp', 'The rules for matches you start. When you host, they apply to your friend\u2019s match too.')); gbox.appendChild(optionsBox('game')); right.appendChild(gbox);
    cols.appendChild(left); cols.appendChild(right);
    showPanel('Play', '', [cols, el('p', 'rnetmsg', netInfo)], [], { back: { label: 'Back', go: menu } });
  }
  let deckReturn = null, deckMode = null;
  function editDeck(back) { deckReturn = back; deckMode = mode; deckPanel(); }              // open the Deck screen from the lobby or the result panel; Done returns there
  function pickRoyal(id) { let e = activeEntry(); if (e.locked) e = newDeck(e.name + ' copy', e.cards, id); else e.royal = id; saveDecks(); deckPanel(); }   // choosing a royal for the built-in deck gives you a copy, like editing it does
  function deckPanel(msg) {
    mode = 'menu'; boardColors(); const E = activeEntry(), wrap = el('div', 'rdeckscreen');
    const lib = el('div', 'rdecklib');                                     // your saved decks
    deckEntries().forEach(d => { const b = el('button', 'rdeckchip' + (d.id === activeDeck ? ' on' : ''), (d.locked ? '\u2605 ' : '') + d.name); b.title = d.cards.length + ' cards'; b.addEventListener('click', () => { activeDeck = d.id; syncDeck(); saveDecks(); deckDelConfirm = ''; deckPanel(); }); lib.appendChild(b); });
    const nw = el('button', 'rdeckchip rnew', '+ New deck'); if (decks.length >= MAX_DECKS) { nw.className += ' off'; nw.title = 'You can keep up to ' + MAX_DECKS + ' decks'; } nw.addEventListener('click', () => { if (newDeck('My deck ' + (decks.length + 1), [])) deckPanel(); }); lib.appendChild(nw); wrap.appendChild(lib);
    const nr = el('div', 'rdeckname');
    if (E.locked) nr.appendChild(el('span', 'rdecknamefixed', 'The Default deck is built in and cannot be changed. Duplicate it, or just edit it: you get a copy.'));
    else { const ni = el('input', 'rname'); ni.value = E.name; ni.maxLength = 20; ni.placeholder = 'Deck name'; ni.title = 'Click to rename this deck'; ni.addEventListener('change', () => { renameDeck(E.id, ni.value); deckPanel(); }); ni.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ni.blur) ni.blur(); ev.stopPropagation(); }); nr.appendChild(el('span', 'rlabel', 'Name')); nr.appendChild(ni); }
    const dup = el('button', 'rsmall', 'Duplicate'); dup.addEventListener('click', () => { if (newDeck(E.name + ' copy', E.cards, E.royal)) deckPanel(); else deckPanel('You can keep up to ' + MAX_DECKS + ' decks.'); }); nr.appendChild(dup);
    if (!E.locked) { const del = el('button', 'rsmall danger', deckDelConfirm === E.id ? 'Really delete?' : 'Delete'); del.addEventListener('click', () => { if (deckDelConfirm === E.id) { deckDelConfirm = ''; deleteDeck(E.id); } else deckDelConfirm = E.id; deckPanel(); }); nr.appendChild(del); }
    wrap.appendChild(nr);
    const top = el('div', 'rdecktop'), slots = el('div', 'rslots'); deckSlots = [];
    for (let i = 0; i < 8; i++) { const id = deck[i], sl = el('button', 'rslot' + (id ? ' full' : '')); if (id) { const g = el('span', 'g'); setIcon(g, id); sl.appendChild(g); sl.appendChild(el('small', '', Royale.CARDS[id].cost)); sl.title = Royale.CARDS[id].name + ' (click to remove)'; sl.addEventListener('click', () => { if (now() - deckSuppress < 350) return; focusCard = id; toggleDeck(id); }); sl.addEventListener('pointerdown', ev => deckDown({ from: 'slot', id }, ev)); } else sl.title = 'Empty slot'; sl.setAttribute('data-slot', String(i)); deckSlots.push(sl); slots.appendChild(sl); }
    top.appendChild(el('b', 'rdeckcount' + (deck.length === 8 ? ' ok' : ''), 'Cards ' + deck.length + '/8')); top.appendChild(slots); wrap.appendChild(top);
    const body = el('div', 'rdeckbody'), grid = el('div', 'rdeck');
    const tile = (id, ref) => { const inDeck = deck.indexOf(id) >= 0, b = el('button', 'rdeckcard' + (inDeck ? ' on' : '') + (focusCard === id ? ' focus' : '') + (ref ? ' ref' : '')), g = el('span', 'g'); setIcon(g, id); b.appendChild(g); b.appendChild(el('span', 'nm', nameOf(id))); if (!ref) b.appendChild(el('small', 'cs', String(Royale.CARDS[id].cost))); if (inDeck) b.appendChild(el('i', 'tick', '\u2713'));
      b.setAttribute('data-card', id); if (!ref) b.addEventListener('pointerdown', ev => deckDown({ from: 'grid', id }, ev)); b.addEventListener('click', () => { if (now() - deckSuppress < 350) return; if (focusCard === id && !ref) { toggleDeck(id); return; } focusCard = id; deckPanel(); }); return b; };
    Royale.CARD_IDS.forEach(id => grid.appendChild(tile(id, false)));
    const refRow = el('div', 'rdeck rref'); ['fortress', 'bastion', 'k'].forEach(id => refRow.appendChild(tile(id, true)));
    const left = el('div', 'rdeckleft'); left.appendChild(el('h3', 'rsec', 'Cards')); left.appendChild(grid); left.appendChild(el('h3', 'rsec', 'Always in play')); left.appendChild(refRow);
    left.appendChild(el('h3', 'rsec', 'Royal'));                          // the deck's King: a character with a passive, three abilities and an ultimate (only when the match has Royal powers on)
    { const rr = el('div', 'rroyals'), curId = Royale.ROYALS[E.royal] ? E.royal : 'sovereign', cur = Royale.ROYALS[curId];
      Royale.ROYAL_IDS.forEach(id => { const b = el('button', 'rdeckchip' + (id === curId ? ' on' : '')); { const ic = el('span', 'ric'); setIcon(ic, id === 'sovereign' ? 'k' : 'k:' + id); b.appendChild(ic); b.appendChild(el('span', '', Royale.ROYALS[id].name)); } b.title = Royale.ROYALS[id].passive; b.addEventListener('click', () => pickRoyal(id)); rr.appendChild(b); });
      left.appendChild(rr); const rd = el('div', 'rroyalinfo'); { const hd = el('b', '', ''), ic = el('span', 'ric'); setIcon(ic, curId === 'sovereign' ? 'k' : 'k:' + curId); hd.appendChild(ic); hd.appendChild(el('span', '', cur.name)); rd.appendChild(hd); } rd.appendChild(el('p', '', cur.skills.length ? 'Passive \u00B7 ' + cur.passive : cur.passive));
      cur.skills.forEach(a => rd.appendChild(el('p', '', (a.ult ? 'Ultimate' : 'Ability ' + a.slot) + ' \u00B7 ' + a.name + ' (' + (a.cd / 4) + ' s, ' + (a.where === 'out' ? 'King must be out' : 'home or out') + '): ' + a.text)));
      rd.appendChild(el('small', '', 'Royals only have powers when the \u201CRoyal powers\u201D rule is on for the match (Play screen). With it off every royal plays as the normal King.')); left.appendChild(rd); }
    const f = cardFacts(focusCard), det = el('div', 'rdetail'), hd = el('div', 'rdethead'), hg = el('span', 'g'); setIcon(hg, focusCard); hd.appendChild(hg); const ht = el('div', ''); ht.appendChild(el('b', 'rdetname', f.name)); ht.appendChild(el('small', '', f.tag)); hd.appendChild(ht); det.appendChild(hd);
    if (Royale.CARDS[focusCard]) { const inD = deck.indexOf(focusCard) >= 0, ab = el('button', inD ? 'danger' : 'primary', inD ? 'Remove from deck' : 'Add to deck'); if (!inD && deck.length >= 8) { ab.className += ' off'; ab.title = 'Your deck is full: remove a card first'; } ab.addEventListener('click', () => toggleDeck(focusCard)); det.appendChild(ab); }
    const tbl = el('div', 'rfacts'); f.rows.forEach(r => { const row = el('div', 'rfact'); row.appendChild(el('span', 'rfl', r[0])); row.appendChild(el('span', 'rfv', String(r[1]))); tbl.appendChild(row); }); det.appendChild(tbl);
    if (f.prio) { const pr = el('div', 'rprio'); pr.appendChild(el('b', '', 'Priority')); pr.appendChild(el('span', '', f.prio)); det.appendChild(pr); }
    const pg = el('div', 'rpatwrap'); pg.appendChild(pattern(f.pat)); pg.appendChild(el('small', '', f.legend)); det.appendChild(pg); det.appendChild(el('p', 'rdettext', f.text));
    body.appendChild(left); body.appendChild(det); wrap.appendChild(body);
    if (msg) wrap.appendChild(el('p', 'rnetmsg', msg));
    showPanel('Deck', '', [wrap], [], { back: { label: 'Done', go: () => { if (deckReturn) { const r = deckReturn; deckReturn = null; mode = deckMode || mode; if (netRole === 'guest' && net && deck.length === 8) net.send({ type: 'ry_deck', deck: deck.slice(), royal: myRoyal() }); r(); } else menu(); } } });
  }
  // drag cards: rearrange inside the deck, drag one in from the list, or drag one out (drop it anywhere that is not a slot)
  const slotAt = e => { for (let i = 0; i < deckSlots.length; i++) { const r = deckSlots[i].getBoundingClientRect(); if (e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 6 && e.clientY <= r.bottom + 6) return i; } return -1; };
  function deckDown(src, e) {
    if (e.button != null && e.button !== 0) return; deckDrag = { src, x0: e.clientX, y0: e.clientY, on: false }; const b = e.currentTarget;
    if (b && b.setPointerCapture && e.pointerId != null) { try { b.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ } }
    const mv = ev => deckMove(ev), up = ev => { if (b && b.removeEventListener) { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); } deckUp(ev); };
    if (b && b.addEventListener) { b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); }
  }
  function deckMove(e) {
    const d = deckDrag; if (!d) return; if (!d.on && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 7) { d.on = true; setIcon(dragGhost.g, d.src.id); dragGhost.className = 'rdragghost'; }
    if (d.on) { dragGhost.style.left = e.clientX + 'px'; dragGhost.style.top = e.clientY + 'px'; dragGhost.style.width = dragGhost.style.height = '54px'; const j = slotAt(e); deckSlots.forEach((sl, i) => { sl.className = sl.className.replace(' drop', '') + (i === j ? ' drop' : ''); }); }
  }
  function deckUp(e) { const d = deckDrag; deckDrag = null; dragGhost.className = 'rdragghost hidden'; if (!d || !d.on) return; deckSuppress = now(); deckDrop(d.src, slotAt(e)); }
  function deckDrop(src, j) {                                            // j = the slot it was dropped on (-1: off the slots)
    const id = src.id; let note = '';
    if (activeDeck === 'default') { if (!newDeck('Custom deck', Royale.DEFAULT_DECK)) return deckPanel('You can keep up to ' + MAX_DECKS + ' decks.'); note = 'The Default deck cannot be changed, so this is a copy called \u201CCustom deck\u201D.'; }
    const from = deck.indexOf(id);
    if (j < 0) { if (src.from === 'slot' && from >= 0) deck.splice(from, 1); }                       // dragged out
    else if (from >= 0) { if (j >= deck.length) { deck.splice(from, 1); deck.push(id); } else { const o = deck[j]; deck[j] = id; deck[from] = o; } }      // rearranged: the two swap
    else if (j >= deck.length) { if (deck.length < 8) deck.push(id); }
    else if (deck.length < 8) deck.splice(j, 0, id); else deck[j] = id;                                // a new card into a full deck replaces the one it lands on
    focusCard = id; saveDecks(); deckPanel(note);
  }
  function toggleDeck(id) {
    let note = ''; if (activeDeck === 'default') { if (!newDeck('Custom deck', Royale.DEFAULT_DECK)) return deckPanel('You can keep up to ' + MAX_DECKS + ' decks.'); note = 'The Default deck cannot be changed, so this is a copy called \u201CCustom deck\u201D (rename it any time).'; }
    const i = deck.indexOf(id); if (i >= 0) deck.splice(i, 1); else if (deck.length < 8) deck.push(id); focusCard = id; saveDecks(); deckPanel(note);
  }
  function guideBlocks() {
    const K = Royale.CONSTANTS, P = (h, t) => { const d = el('div', 'rhelpblock'); d.appendChild(el('b', '', h)); d.appendChild(el('p', 'rhelp', t)); return d; };
    return [P('The goal', 'Break the enemy Fortress (the big tower at the far end) before yours falls. At time up the side with more towers, then more tower health, wins; a tie goes to sudden death.'),
      P('Material and cards', 'Cards cost Material, which refills over time and speeds up as the match goes on: x1.5 after 1:00, x2 after 2:00 and x3 in overtime. Pieces then fight on their own; spells, orders and the King are yours to aim.'),
      P('Playing a card', 'Press Q, W, E or R, or click a card, then click a lit square on your half. Or drag the card onto the board. A ghost shows where it will land. If the square is taken the placement waits (orange, up to 3 s) and nothing is spent until it is placed. Spells can go anywhere on your side; a Barricade can also go on a bridge.'),
      P('How pieces attack', 'Pawns, knights and the Camel hit from where they stand. Bishops, rooks and queens slide next to their target and then hit it. Each piece has a Priority (see it in the Deck screen). Towers shoot the most valuable piece in range. A slash or shot line shows who is hitting whom (gold = yours, red = theirs).'),
      P('Selecting pieces', 'Click, shift-click to add, drag a box over empty squares, double-click a piece to select every piece of that type, A for all. Ctrl+1 to 5 saves a group, 1 to 5 brings it back, Escape clears.'),
      P('Orders', 'Two kinds. STANCES: Attack (roam and fight as normal) and Hold (guard the square you stand on: hit what is in reach, then walk back to it). Pawns, Bishops, Queens and Rooks can Hold; Knights and the Camel follow their own plan and take no orders. DIRECTIVES sit on top of the stance: Move (go to a square; only the King and Rooks take it) and Focus (prefer these enemies; Pawns, Bishops and Queens); a pawn also has Promote (run for the back rank, ignoring fights except a capture that moves it forward). Pieces never turn down their own priorities: Focus only chooses among the targets a piece already allows, and a pawn drops a target that is behind it.'),
      P('Royals', 'A deck\u2019s royal is its King, as a character with a passive, three abilities and an ultimate, shown as buttons on the right (' + lab('ability1') + ' ' + lab('ability2') + ' ' + lab('ability3') + ' ' + lab('ultimate') + '). They only work when the \u201CRoyal powers\u201D rule is on for the match. Most need the King to be out of his Fortress; the Cleric\u2019s work from the Fortress too. Abilities recharge on a cooldown. For pieces, hover one and press the key, or press the key and click it (it picks the nearest within one square). Overheal: a full-Health piece or tower can gain 1 extra Health, once ever. Zugzwang freezes a King like any piece, and a frozen King cannot use abilities.'),
      P('Hotkeys', 'Keys can be changed in Options > Controls. Cards ' + lab('card1') + ' ' + lab('card2') + ' ' + lab('card3') + ' ' + lab('card4') + ' \u00B7 ' + lab('selectAll') + ' select all \u00B7 ' + lab('deselect') + ' deselect (also Esc, or click empty ground) \u00B7 ' + lab('guide') + ' this guide \u00B7 ' + lab('attack') + ' Attack \u00B7 ' + lab('hold') + ' Hold \u00B7 ' + lab('move') + ' Move (then click a square) \u00B7 ' + lab('focus') + ' Focus (hover an enemy and press it, or press it and click or drag a box over enemies) \u00B7 ' + lab('promote') + ' Promote (pawns) \u00B7 ' + lab('deployAttack') + ' / ' + lab('deployHold') + ': the stance new pieces start in \u00B7 ' + lab('save1') + ' saves the selection as group 1 (2 to 5 the same), ' + lab('recall1') + ' recalls it. Clicking your piece selects it; Shift+click adds or removes a piece; dragging a box selects the pieces in it (Shift+drag adds them); double-click a piece to select all of its kind; clicking empty ground deselects. While Move or Focus is armed, Shift+click keeps it armed for another order. Royal ability keys: ' + lab('ability1') + ' ' + lab('ability2') + ' ' + lab('ability3') + ' ' + lab('ultimate') + '. By default your selection clears after an order (an option).'),
      P('The King', 'Send King, then click a square. He has his own Health once he is out (at home he shares the Fortress\u2019s), hits the 8 squares around him, and heals at home. After going out he cannot be recalled for ' + secs(K.KING_OUT_LOCK) + ' (unless he is below 30%). While he is out your Fortress stops shooting. If your Fortress falls while he is out, the match goes on until he is defeated. If he is killed you lose at once.'),
      P('Friends', 'Host a match, send the link, and press Start when they have joined. If someone drops, the match waits up to a minute. Spectators can use the Watch link. Chat appears on the right in friend matches. Use the Games button (top left) to go back to classic chess.')];
  }
  function openGuide() { holdForOverlay(); drawerBody.innerHTML = ''; guideBlocks().forEach(n => drawerBody.appendChild(n)); drawer.className = 'rdrawer'; drawerOn = true; }
  // ---- the options overlay: on top of whatever you are doing, any time
  function openOverlay(nodes) { overlayBody.innerHTML = ''; nodes.forEach(n => overlayBody.appendChild(n)); overlay.className = 'rover'; overlayOn = true; }
  function closeOverlay(quiet) { if (overlay) overlay.className = 'rover hidden'; overlayOn = false; releaseHold(quiet); }
  function releaseHold(quiet) {
    if (quiet) { optPaused = false; return; }
    if (optPaused && !overlayOn && !drawerOn) { optPaused = false; if (mode === 'play') { paused = false; pauseBtn.textContent = 'Pause'; } }
  }
  function closeDrawer(quiet) { if (drawer) drawer.className = 'rdrawer hidden'; drawerOn = false; releaseHold(quiet); }
  function holdForOverlay() { if (mode === 'play' && bot && !net && !paused) { paused = true; optPaused = true; pauseBtn.textContent = 'Resume'; } }
  // ---- your profile: the same name and picture as classic chess (a trimmed copy of its editor: no chat, sound or skin settings here)
  let localProfile = { name: '', pfp: '' };
  const prof = () => (typeof profile !== 'undefined' && profile ? profile : localProfile);
  function afterProfile() {
    updateProfile(); try { if (typeof saveProfile === 'function') saveProfile(); } catch (e) { /* not saved */ } try { if (typeof announceProfile === 'function') announceProfile(); } catch (e) { /* classic link is not open */ }
    if (net) { const m = { type: 'ry_profile', name: myNameSafe(), pfp: myPfp() }; if (netRole === 'host') { names.w = m.name; pfps.w = m.pfp; net.sendAll(Object.assign({ side: 'w' }, m)); } else if (netRole === 'guest') net.send(m); }
  }
  function openProfile() {
    holdForOverlay(); const P = prof(), box = el('div', 'rprofedit'), av = el('span', 'rav big'), col = el('div', 'rprofcol'), nm = el('input', 'rname'), file = document.createElement('input'), btns = el('div', 'rrow');
    const paint = () => fillAv(av, myNameSafe(), myPfp(), '#6b7f4e'); av._k = ''; paint();
    nm.maxLength = 24; nm.placeholder = 'Your name'; nm.value = P.name || ''; nm.addEventListener('input', () => { P.name = typeof cleanName === 'function' ? cleanName(nm.value) : cleanTxt(nm.value, 24); afterProfile(); av._k = ''; paint(); }); nm.addEventListener('keydown', e => e.stopPropagation());
    file.type = 'file'; file.accept = 'image/*'; file.style.display = 'none';
    file.addEventListener('change', e => {
      const f = e.target && e.target.files && e.target.files[0]; if (e.target) e.target.value = ''; if (!f || typeof Image === 'undefined' || typeof URL === 'undefined') return;
      const img = new Image(), url = URL.createObjectURL(f);
      img.onload = () => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), m = Math.min(img.width, img.height); x.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 128, 128); URL.revokeObjectURL(url); P.pfp = cv.toDataURL('image/jpeg', 0.85); afterProfile(); av._k = ''; paint(); };
      img.onerror = () => URL.revokeObjectURL(url); img.src = url;
    });
    const pick = el('button', '', 'Choose picture'); pick.addEventListener('click', () => file.click()); const clear = el('button', '', 'Remove picture'); clear.addEventListener('click', () => { P.pfp = ''; afterProfile(); av._k = ''; paint(); });
    btns.appendChild(pick); btns.appendChild(clear); col.appendChild(nm); col.appendChild(btns); box.appendChild(av); box.appendChild(col);
    const done = el('button', 'primary', 'Done'); done.addEventListener('click', () => closeOverlay()); const r = el('div', 'rrow'); r.appendChild(done);
    openOverlay([el('h2', '', 'Your profile'), box, el('p', 'rsmallp', 'Other players see this. It is saved only in this browser and is the same profile as in classic chess.'), file, r]);
  }
  function openOptions() {                                               // YOUR options (looks and sounds on this device). The rules of a match are game options on the Play screen.
    holdForOverlay(); const done = el('button', 'primary', mode === 'play' && bot && !net ? 'Resume' : 'Done'); done.addEventListener('click', () => closeOverlay());
    const r = el('div', 'rrow'); r.appendChild(done); if (mode === 'play') { const q = el('button', 'danger', 'Quit match'); q.addEventListener('click', quit); r.appendChild(q); }
    const pr = el('div', 'rprofrow'), pav = el('span', 'rav'), pn = el('b', '', myNameSafe()), pe = el('button', 'rsmall', 'Edit profile'); fillAv(pav, myNameSafe(), myPfp(), '#6b7f4e'); pe.addEventListener('click', openProfile); pr.appendChild(pav); pr.appendChild(pn); pr.appendChild(pe);
    openOverlay([el('h2', '', 'Options'), el('p', 'rsmallp', (mode === 'play' && bot && !net ? 'The match is paused while this is open. ' : '') + 'Saved on this device. Rules for a match are on the Play screen.'), pr, optionsBox('user'), r]);
  }
  function quit() {                                                     // ends the MATCH only: you land on the Chess Royale menu, never in classic chess
    if (mode === 'play') {
      holdForOverlay(); const what = netRole === 'host' ? 'This ends the match for your friend too.' : netRole === 'guest' ? 'You will leave the room.' : netRole === 'spec' ? 'You will stop watching.' : 'The match is not saved.';
      const r = el('div', 'rrow'), keep = el('button', 'primary', netRole === 'spec' ? 'Keep watching' : 'Keep playing'), q = el('button', 'danger', netRole === 'spec' ? 'Stop watching' : 'Quit match');
      keep.addEventListener('click', () => closeOverlay()); q.addEventListener('click', () => { closeOverlay(true); menu(); }); r.appendChild(keep); r.appendChild(q);
      openOverlay([el('h2', '', 'Quit this match?'), el('p', '', what), r]);
    } else { closeOverlay(true); menu(); }
  }

  // ---- helpers for the network screens
  const savedCode = () => { try { return localStorage.getItem('cwfRoyaleCode') || ''; } catch (e) { return ''; } };
  const saveCode = c => { try { localStorage.setItem('cwfRoyaleCode', c); } catch (e) { /* not remembered */ } };
  const myTok = () => { try { let k = localStorage.getItem('cwfRoyaleTok'); if (!k) { k = Math.random().toString(36).slice(2, 12); localStorage.setItem('cwfRoyaleTok', k); } return k; } catch (e) { return 'tok' + Math.floor(Math.random() * 1e9); } };
  const myNameSafe = () => { try { return cleanTxt(typeof myName === 'function' ? myName() : (prof().name || 'Guest'), 24) || 'Guest'; } catch (e) { return 'Guest'; } };
  const cleanTxt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const validDeck = d => Array.isArray(d) && d.length === 8 && d.every(c => typeof c === 'string' && Royale.CARDS[c]);
  const clearGrace = () => { if (graceTimer) clearInterval(graceTimer); graceTimer = null; };
  const clearRecon = () => { if (reconTimer) clearTimeout(reconTimer); reconTimer = null; reconnecting = false; };
  const leaveNet = () => { clearGrace(); clearRecon(); if (net) { try { net.close(); } catch (e) { /* closed */ } } net = null; netRole = null; spec = false; specN = 0; matchTok = ''; byeSeen = false; };
  function updateOpp() {
    if (!oppEl) return; const w = specN ? ' \u00B7 ' + specN + ' watching' : '';
    oppEl.textContent = netRole === 'spec' ? (names.w || 'White') + ' vs ' + (names.b || 'Black') : net ? 'vs ' + (names[other(me)] || 'friend') + w : bot ? 'vs ' + cap(level) + ' bot' : '';
  }
  function fillAv(e, name, pfp, color) {                                 // a round picture or initial, the same helper classic chess uses when it exists
    const k = name + '|' + (pfp ? pfp.length : 0) + '|' + color; if (e._k === k) return; e._k = k;
    try { if (typeof fillAvatar === 'function') { fillAvatar(e, name, pfp, color); return; } } catch (err) { /* fall through */ }
    e.textContent = (name || '?').slice(0, 1).toUpperCase(); e.style.backgroundColor = color || '#6b7f4e';
  }
  function updateProfile() { if (!profChip) return; const nm = myNameSafe(); profChip.nm.textContent = nm; fillAv(profChip.av, nm, myPfp(), '#6b7f4e'); }
  function playerInfo(side) {
    if (spec) return { name: names[side] || (side === 'w' ? 'White' : 'Black'), pfp: pfps[side] || '' };
    if (side === me) return { name: names[me] || myNameSafe(), pfp: (net && pfps[me]) || myPfp() };
    if (bot) return { name: 'Bot (' + cap(level) + ')', pfp: '', bot: true };
    return { name: names[side] || 'Opponent', pfp: pfps[side] || '' };
  }
  function boardColors() {                                               // the board's two square colours: your chosen theme, or whatever classic chess is using
    const t = now(); if (palette && t - paletteAt < 1000) return palette; paletteAt = t; let l = '#f0d9b5', d = '#b58863'; const th = BOARD_THEMES.find(x => x[0] === settings.boardTheme);
    if (th && th[2]) { l = th[2]; d = th[3]; } else { try { const cs = getComputedStyle(document.documentElement); l = cs.getPropertyValue('--light').trim() || l; d = cs.getPropertyValue('--dark').trim() || d; } catch (e) { /* classic defaults */ } }
    palette = { l, d }; try { root.style.setProperty('--rl', l); root.style.setProperty('--rd', d); } catch (e) { /* no style API */ } return palette;
  }
  function renderChat() {
    chatEl.innerHTML = ''; chat.slice(-5).forEach(c => { const d = el('div', 'rchatline ' + c.who); d.textContent = c.name + ': ' + c.text; chatEl.appendChild(d); });
  }
  function addChat(who, name, text) { chat.push({ who, name: name || (who === 's' ? 'Spectator' : 'Friend'), text }); if (chat.length > 50) chat.shift(); renderChat(); }
  function broadcastChat(who, name, text) { addChat(who, name, text); if (net) net.sendAll({ type: 'ry_chat', who, name, text }); }
  function sendChat(raw) {
    const text = cleanTxt(raw, 200), t = now(); if (!text || !net || t - lastChatAt < 500) return false; lastChatAt = t;
    if (netRole === 'host') broadcastChat('w', names.w || myNameSafe(), text); else net.send({ type: 'ry_chat', text }); return true;
  }


  // ---- starting games
  function resetUi() {
    sel = -1; kingMode = false; arm = null; picked = new Set(); groups = {}; hover = null; drag = null; cardDrag = null; lastClick = null; fx = []; before = {}; paused = false; optPaused = false; pauseBtn.textContent = 'Pause'; toast(''); infoEl.textContent = '';
    [hitAt, towerHitAt, shakeAt, deployAt].forEach(m => Object.keys(m).forEach(k => { delete m[k]; })); closeOverlay(true); dragGhost.className = 'rdragghost hidden';
    stats = newStats(); sideOf = {}; unitOf = {}; low = false; lowWarned = false; autoRecallAt = -99; prevKingLow = false; prevFortLow = false; ending = false; shakeUntil = 0; rematchAsked = false; guestWantsRematch = false; if (canvas) canvas.style.transform = ''; mode = 'play'; lastTime = now(); hidePanel(); chatWrap.style.display = net ? '' : 'none'; resize();
  }
  const kingCfg = () => (game.kingHeal === 'off' ? { KING_REGEN: 0 } : game.kingHeal === 'fast' ? { KING_REGEN: 3, KING_REGEN_IDLE: 4 } : {});
  const matchCfg = oppFb => Object.assign({ PROMO_FALLBACK: { w: settings.fb, b: oppFb }, ORDER_COOLDOWN: game.orderCd * 4, POWERED_ROYALS: !!game.royalPowers }, kingCfg());
  function newSeed() { return (Math.floor(now() * 1000) % 65535) + 1; }
  function startBot() {
    leaveNet(); const seed = newSeed(); me = 'w'; names = { w: '', b: '' }; pfps = { w: '', b: '' }; sim = Royale.create({ seed, decks: { w: deck.slice(), b: Royale.botDeck(level, seed + 2) }, royals: { w: myRoyal(), b: Royale.botRoyal(level, seed + 4) }, cfg: matchCfg(true) }); bot = Royale.bot(level, seed + 1);
    pauseBtn.style.display = ''; resetUi(); updateOpp(); hud(); startLoop(true);
  }
  // The viewers (guest and spectators) get no decks and no seed: with those they could work out the host's hand order. They get the settings and the names only.
  const startMsg = resume => ({ type: 'ry_start', cfg: { PROMO_FALLBACK: sim.K.PROMO_FALLBACK, POWERED_ROYALS: !!sim.K.POWERED_ROYALS, ORDER_COOLDOWN: sim.K.ORDER_COOLDOWN, KING_REGEN: sim.K.KING_REGEN, KING_REGEN_IDLE: sim.K.KING_REGEN_IDLE }, names: { w: names.w, b: names.b }, pfps: { w: pfps.w, b: pfps.b }, resume: !!resume });
  function startHosted() {                                              // host: a friend has joined and the host pressed Start (or Rematch)
    if (!net || !net.connected || !guestHello) { toast('Your friend has left, so there is nobody to play.'); return; }
    clearGrace(); const seed = newSeed(), hello = guestHello, cfg = matchCfg(hello.fb !== false), oppDeck = validDeck(hello.deck) ? hello.deck.slice() : Royale.DEFAULT_DECK.slice();
    matchTok = typeof hello.tok === 'string' ? hello.tok.slice(0, 40) : ''; me = 'w'; spec = false; bot = null; names.w = myNameSafe();
    sim = Royale.create({ seed, decks: { w: deck.slice(), b: oppDeck }, royals: { w: myRoyal(), b: Royale.ROYALS[hello.royal] ? hello.royal : 'sovereign' }, cfg }); pauseBtn.style.display = 'none'; resetUi(); updateOpp(); hud();
    net.send(startMsg(false)); net.send({ type: 'ry_state', st: sim.view('b'), ev: [] }); net.sendSpecs(startMsg(false)); net.sendSpecs({ type: 'ry_state', st: sim.view('s'), ev: [] }); startLoop(true);
  }
  function resumeHosted(m) {                                            // the guest came back (same token) while the match was waiting for them
    clearGrace(); guestHello = m; names.b = cleanTxt(m.name, 24) || names.b; pfps.b = cleanPfp(m.pfp) || pfps.b; net.send(startMsg(true)); net.send({ type: 'ry_state', st: sim.view('b'), ev: [] });
    hidePanel(); updateOpp(); toast((names.b || 'Your friend') + ' is back.'); startLoop(true);
  }
  function showRoom(code) {
    roomShown = code; mode = 'menu'; const base = (typeof location !== 'undefined' ? location.origin + location.pathname : ''), joinUrl = base + '?royale=' + code, watchUrl = base + '?watch=' + code;
    const btnOf = e => (e && (e.currentTarget || e.target)) || { textContent: '' };
    showPanel('Your room', 'Share this room code or the link. When a friend joins you choose when to start.', [el('p', 'rcodebig', code), el('p', 'rlinkline', 'Join: ' + joinUrl), el('p', 'rlinkline', 'Watch: ' + watchUrl), el('p', 'rnetmsg', specN ? specN + ' watching' : '')],
      [{ label: 'Copy link', on: true, title: 'Copy the invite link', go: e => copyLink(joinUrl, btnOf(e), 'Copy link') }, { label: 'Copy watch link', title: 'Copy a link for spectators', go: e => copyLink(watchUrl, btnOf(e), 'Copy watch link') }, { label: 'Close room', go: menu }]);
  }
  function lobbyPanel() {
    showPanel((names.b || 'A friend') + ' joined', 'Press Start when you are ready.', [el('p', 'rnetmsg', specN ? specN + ' watching' : '')],
      [{ label: 'Start match', on: true, go: startHosted }, { label: 'Change deck', go: () => editDeck(lobbyPanel) }, { label: 'Send away', go: () => { if (net) net.kick(); guestHello = null; names.b = ''; showRoom(roomShown); } }, { label: 'Close room', go: menu }]);
  }
  function hostMatch(raw) {
    leaveNet(); netInfo = ''; guestHello = null; names = { w: myNameSafe(), b: '' }; pfps = { w: myPfp(), b: '' }; chat = []; hostChatAt = {};
    if (!RoyaleNet.available()) { netInfo = 'Network play is not available (PeerJS did not load).'; return menu(); }
    const typed = RoyaleNet.cleanCode(raw);
    if (String(raw || '').trim() && typed.length < 4) { netInfo = 'A room code needs at least 4 letters or digits. Leave it empty for a random one.'; return menu(); }
    if (typed) saveCode(typed);
    netRole = 'host';
    net = RoyaleNet.host({
      onCode: showRoom,
      onRetry: n => showPanel('Claiming your room code', 'That code is still held by the connection server (your last room?). Trying again (' + n + ' of 8)\u2026', [], [{ label: 'Cancel', go: menu }]),
      sameGuest: tok => !!matchTok && tok === matchTok,
      onGuest: m => {
        if (netRole !== 'host') return false;
        if (graceTimer && matchTok && m.tok === matchTok) { resumeHosted(m); return true; }
        if (mode === 'play') return false;                              // a running match: nobody else comes in
        guestHello = m; names.b = cleanTxt(m.name, 24) || 'Guest'; pfps.b = cleanPfp(m.pfp); net.send({ type: 'ry_wait', name: names.w, pfp: pfps.w }); lobbyPanel(); return true;
      },
      onSpectator: () => { specN = net.specCount; updateOpp(); if (sim && mode === 'play') { net.sendSpecs(startMsg(false)); net.sendSpecs({ type: 'ry_state', st: sim.view('s'), ev: [] }); } else net.sendSpecs({ type: 'ry_wait', name: names.w, pfp: pfps.w }); },
      onSpecClose: () => { specN = net ? net.specCount : 0; updateOpp(); },
      onCmd: m => { if (!sim || mode !== 'play' || graceTimer || !m.cmd || typeof m.cmd !== 'object') return; const res = sim.command('b', cleanCmd(m.cmd)); if (net) net.send({ type: 'ry_res', rid: m.rid, ok: res.ok, reason: res.reason || '' }); },
      onReact: m => { const t = now(); if (typeof m.e !== 'string' || emotes().indexOf(m.e) < 0 || t - (hostChatAt.react || 0) < 600) return; hostChatAt.react = t; showEmote('b', m.e); net.sendAll({ type: 'ry_react', e: m.e, from: 'b' }); },
      onRematch: () => rematchWanted(),
      onDeck: m => { if (mode === 'play' || !guestHello || !validDeck(m.deck)) return; guestHello.deck = m.deck.slice(); if (Royale.ROYALS[m.royal]) guestHello.royal = m.royal; },   // a guest may swap decks between matches; the host takes it at the next Start / Rematch
      onProfile: m => { const t = now(); if (t - (hostChatAt.prof || 0) < 800) return; hostChatAt.prof = t; names.b = cleanTxt(m.name, 24) || names.b; pfps.b = cleanPfp(m.pfp); net.sendAll({ type: 'ry_profile', side: 'b', name: names.b, pfp: pfps.b }); },
      onChat: (m, who) => { const t = now(), txt = cleanTxt(m.text, 200); if (!txt || (hostChatAt[who] && t - hostChatAt[who] < 600)) return; hostChatAt[who] = t; broadcastChat(who === 'guest' ? 'b' : 's', who === 'guest' ? (names.b || 'Guest') : 'Spectator', txt); },
      onClose: () => guestDropped(), onError: e => { netInfo = e; menu(); } }, { code: typed });
    if (!net) { netInfo = netInfo || 'Could not open a room.'; menu(); }
  }
  function guestDropped() {                                             // the guest's link died
    if (mode === 'play') {
      stopTicking(); graceLeft = 60;
      const show = () => showPanel('Waiting for ' + (names.b || 'your friend'), 'They lost the connection. The match picks up exactly where it was if they come back within ' + graceLeft + ' s.', [], [{ label: 'End match', go: () => endGrace('You ended the match.') }]);
      show(); graceTimer = setInterval(() => { graceLeft--; if (graceLeft <= 0) endGrace('Your friend did not come back in time.'); else show(); }, 1000);
    } else if (mode === 'over') toast('Your friend left.');
    else if (guestHello) { guestHello = null; names.b = ''; showRoom(roomShown); }          // they left while the lobby was waiting for Start
  }
  function endGrace(text) { clearGrace(); mode = 'over'; guestHello = null; if (net) net.kick(); showPanel('Match ended', text, [], [{ label: 'Menu', on: true, go: menu }]); }
  function cleanCmd(c) {                                                // never trust a command from the network: whitelist the fields
    const o = { type: String(c.type) }; ['slot', 'x', 'y'].forEach(k => { if (typeof c[k] === 'number' && isFinite(c[k])) o[k] = c[k]; });
    if (typeof c.order === 'string') o.order = c.order.slice(0, 12); if (typeof c.piece === 'string') o.piece = c.piece.slice(0, 8); if (Array.isArray(c.ids)) o.ids = c.ids.filter(n => typeof n === 'number').slice(0, 200);
    if (typeof c.stance === 'string') o.stance = c.stance.slice(0, 8); if (typeof c.target === 'number' || (typeof c.target === 'string' && c.target.length <= 8)) o.target = c.target; if (Array.isArray(c.targets)) o.targets = c.targets.filter(n => typeof n === 'number' || (typeof n === 'string' && n.length <= 8)).slice(0, 60); return o;
  }
  // ---- guest and spectator side
  function joinRoom(rawCode, asSpec) {
    leaveNet(); netInfo = ''; names = { w: '', b: '' }; pfps = { w: '', b: '' }; chat = []; spec = !!asSpec; netRole = asSpec ? 'spec' : 'guest'; me = asSpec ? 'w' : 'b'; lastRoom = { code: RoyaleNet.cleanCode(rawCode), spec: !!asSpec };
    showPanel('Joining\u2026', 'Connecting to the room. If nothing happens in a few seconds, check the code.', [], [{ label: 'Cancel', go: menu }]); connect();
  }
  function connect() {
    net = RoyaleNet.join(lastRoom.code, {
      onOpen: () => { if (net) net.send({ type: 'ry_hello', deck: deck.slice(), royal: myRoyal(), fb: settings.fb, name: myNameSafe(), pfp: myPfp(), tok: myTok(), spec: lastRoom.spec }); },
      onMsg: onNetMsg, onClose: () => connLost(),
      onError: e => { if (reconnecting) { scheduleRecon(e); return; } leaveNet(); netInfo = e; me = 'w'; menu(); } });
  }
  function connLost() {
    if (netRole !== 'guest' && netRole !== 'spec') return;
    if (byeSeen) { leaveNet(); mode = 'over'; showPanel('Room closed', 'The host closed the room.', [], [{ label: 'Menu', on: true, go: menu }]); return; }
    if (mode === 'play') { reconnecting = true; reconTries = 0; net = null; attemptRecon(); }
    else if (mode === 'over') { leaveNet(); toast('The connection was lost.'); }
    else { leaveNet(); netInfo = 'The connection was lost.'; me = 'w'; menu(); }
  }
  function attemptRecon() { reconTries++; showPanel('Connection lost', 'Reconnecting\u2026 (attempt ' + reconTries + ' of 20). The match waits for you for a minute.', [], [{ label: 'Give up', go: menu }]); connect(); }
  function scheduleRecon(e) { if (reconTries >= 20) { leaveNet(); netInfo = 'Could not reconnect (' + e + ').'; me = 'w'; menu(); return; } reconTimer = setTimeout(attemptRecon, 3000); }
  function onNetMsg(m) {
    if (netRole !== 'guest' && netRole !== 'spec') return;
    if (m.type === 'ry_wait') { reconnecting = false; names.w = cleanTxt(m.name, 24); pfps.w = cleanPfp(m.pfp); mode = 'wait'; const waitPanel = () => { mode = 'wait'; showPanel(netRole === 'spec' ? 'Watching' : 'Connected', (names.w || 'The host') + ' has not started the match yet. It begins as soon as they press Start.', [], (netRole === 'spec' ? [] : [{ label: 'Change deck', go: () => editDeck(waitPanel) }]).concat([{ label: 'Leave', go: menu }])); }; waitPanel(); }
    else if (m.type === 'ry_start') {
      reconnecting = false; names = { w: cleanTxt(m.names && m.names.w, 24), b: cleanTxt(m.names && m.names.b, 24) }; pfps = { w: cleanPfp(m.pfps && m.pfps.w), b: cleanPfp(m.pfps && m.pfps.b) };
      if (m.resume && sim && mode === 'play') { hidePanel(); updateOpp(); toast('Reconnected.'); return; }
      me = netRole === 'spec' ? 'w' : 'b'; spec = netRole === 'spec'; bot = null;
      sim = Royale.create({ decks: { w: Royale.DEFAULT_DECK, b: Royale.DEFAULT_DECK }, shuffle: false, cfg: { PROMO_FALLBACK: m.cfg ? m.cfg.PROMO_FALLBACK : true, POWERED_ROYALS: !!(m.cfg && m.cfg.POWERED_ROYALS), ORDER_COOLDOWN: Number(m.cfg && m.cfg.ORDER_COOLDOWN) || 0 } });
      pauseBtn.style.display = 'none'; resetUi(); updateOpp(); hud(); startLoop(false);
    } else if (m.type === 'ry_state' && sim && mode === 'play' && m.st && typeof m.st === 'object') {
      before = {}; const pos = {}; sim.st.units.forEach(u => { before[u.id] = [u.x, u.y]; pos[u.id] = [u.x, u.y]; });
      noteSides(); sim.loadState(m.st); lastTime = now(); handleEvents(Array.isArray(m.ev) ? m.ev : [], pos); afterStep();
    } else if (m.type === 'ry_res' && m.ok === false) toast(cap(String(m.reason || 'That did not work')));
    else if (m.type === 'ry_react' && typeof m.e === 'string' && emotes().indexOf(m.e) >= 0) showEmote(m.from === 'b' ? 'b' : 'w', m.e);
    else if (m.type === 'ry_profile' && (m.side === 'w' || m.side === 'b')) { names[m.side] = cleanTxt(m.name, 24) || names[m.side]; pfps[m.side] = cleanPfp(m.pfp); updateOpp(); }
    else if (m.type === 'ry_chat' && typeof m.text === 'string') addChat(['w', 'b', 's'].indexOf(m.who) >= 0 ? m.who : 's', cleanTxt(m.name, 24), cleanTxt(m.text, 200));
    else if (m.type === 'ry_bye') byeSeen = true;
  }


  // ---- the game loop
  function startLoop(ticking) { stopLoop(); if (ticking) timer = setInterval(tick, TICK()); const f = () => { render(); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); }
  function stopLoop() { if (timer) clearInterval(timer); timer = null; if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf); raf = 0; }
  function togglePause() { if (mode !== 'play' || net) return; paused = !paused; optPaused = false; pauseBtn.textContent = paused ? 'Resume' : 'Pause'; toast(paused ? 'Paused' : '', paused); }
  const towerCentre = id => { const t = sim.st.towers.find(v => v.id === id); return t ? [t.x0 + (t.w - 1) / 2, t.y0 + (t.h - 1) / 2] : null; };
  const noteSides = () => { sideOf = {}; unitOf = {}; sim.st.units.forEach(u => { sideOf[u.id] = u.side; unitOf[u.id] = { side: u.side, t: u.king ? 'k' : u.t }; }); };
  const perSide = () => ({ cards: 0, pieces: 0, spells: 0, spent: 0, lost: 0, kills: 0, towerKills: 0, towersDown: 0, dmgUnits: 0, dmgTowers: 0, dmgFire: 0, promos: 0, full: 0, byCard: {}, byPiece: {} });
  const newStats = () => ({ w: perSide(), b: perSide(), tickSeen: -1 });
  function tick() {                                                     // local and host games only
    if (!sim || paused || graceTimer || mode !== 'play') return;
    before = {}; const pos = {}; sim.st.units.forEach(u => { before[u.id] = [u.x, u.y]; pos[u.id] = [u.x, u.y]; }); noteSides();
    if (bot) bot.think(sim, 'b'); const evs = sim.step(); lastTime = now();
    if (net && netRole === 'host') { net.send({ type: 'ry_state', st: sim.view('b'), ev: evs }); if (net.specCount) net.sendSpecs({ type: 'ry_state', st: sim.view('s'), ev: evs }); }
    handleEvents(evs, pos); afterStep();
  }
  // Every event does three things: counts towards the end-of-match report, starts a visual cue, and (for a few) plays a sound.
  function handleEvents(evs, pos) {
    const fl = settings.flash, t0 = lastTime, curU = id => sim.st.units.find(u => u.id === id), twr = id => sim.st.towers.find(v => v.id === id);
    const at = id => (pos[id] ? pos[id] : (curU(id) ? [curU(id).x, curU(id).y] : null));        // where a unit was before this step
    const nowAt = id => (curU(id) ? [curU(id).x, curU(id).y] : at(id));
    const push = o => { o.t0 = t0; fx.push(o); };
    evs.forEach(e => {
      const st = n => stats[n];
      if (e.e === 'deploy') { unitOf[e.id] = { side: e.side, t: e.t }; sideOf[e.id] = e.side; st(e.side).pieces++; deployAt[e.id] = t0; if (fl) push({ k: 'ring', x: e.x, y: e.y, col: '255,255,255', small: true }); }
      else if (e.e === 'play') { const a = st(e.side); a.cards++; a.spent += e.cost; a.byCard[e.card] = (a.byCard[e.card] || 0) + 1; }
      else if (e.e === 'cast') st(e.side).spells++;
      else if (e.e === 'promote' && e.id != null) { const u = curU(e.id); if (u) { st(u.side).promos++; if (unitOf[e.id]) unitOf[e.id].t = e.to; if (fl) push({ k: 'promo', x: u.x, y: u.y }); if (u.side === me) sfxSafe('ping'); } }
      else if (e.e === 'towerDown') { const tw = twr(e.tower), c = towerCentre(e.tower); if (tw) st(other(tw.side)).towersDown++; if (c && fl) push({ k: 'boom', x: c[0], y: c[1] }); }
      else if (e.e === 'kingHome' && e.side === me) toast('Your King is home.');
      else if (e.e === 'premoveCancel' && e.side === me) toast('No free square: placement cancelled, nothing was spent.');
      if (e.e === 'hit' || e.e === 'kill' || e.e === 'towerHit' || e.e === 'towerFire') {
        const a = e.tower && e.e !== 'towerHit' ? null : unitOf[e.id], tw = e.tower ? twr(e.tower) : null, tgtU = e.target != null ? (unitOf[e.target] || (curU(e.target) ? { side: curU(e.target).side } : null)) : null;
        const dmg = e.dmg || 0, A = e.e === 'towerFire' || (e.e === 'kill' && e.tower != null) ? (towerCentre(e.tower)) : (e.id != null ? at(e.id) : null);
        const T = e.e === 'towerHit' ? towerCentre(e.tower) : (e.target != null ? at(e.target) : null);
        const attSide = a ? a.side : tw ? tw.side : null, tgtSide = e.e === 'towerHit' ? (tw ? tw.side : null) : (tgtU ? tgtU.side : null);
        // report
        if (attSide) {
          const S = st(attSide);
          if (e.e === 'towerHit') { S.dmgTowers += dmg; if (a) S.byPiece[a.t] = (S.byPiece[a.t] || 0) + dmg; }
          else if (e.e === 'towerFire') S.dmgFire += dmg;
          else { if (e.tower != null) S.dmgFire += dmg; else { S.dmgUnits += dmg; if (a) S.byPiece[a.t] = (S.byPiece[a.t] || 0) + dmg; } if (e.e === 'kill') { if (e.tower != null) S.towerKills++; else S.kills++; } }
        }
        if (e.e === 'kill') { if (tgtSide) st(tgtSide).lost++; sfxSafe('capture'); }
        // visuals
        if (fl && T) {
          const mine = attSide === me, col = mine ? '255,210,74' : '255,77,77';
          if (e.e === 'towerFire') { if (A) push({ k: 'shot', from: A, to: T, col }); if (A) push({ k: 'ring', x: A[0], y: A[1], col, small: true }); }
          else if (A) { push({ k: e.ranged ? 'shot' : 'slash', from: A, to: T, col }); if (e.id != null) { const d = [T[0] - A[0], T[1] - A[1]], n = Math.hypot(d[0], d[1]) || 1; shakeAt[e.id] = { t0, dx: d[0] / n, dy: d[1] / n }; } }
          if (e.e === 'towerHit' && e.tower != null) towerHitAt[e.tower] = t0; else if (e.target != null) hitAt[e.target] = t0;
          if (e.e === 'kill') push({ k: 'ring', x: T[0], y: T[1], kill: true, col: '255,60,60' }); else push({ k: 'ring', x: T[0], y: T[1], col });
        }
        if (settings.nums && T && dmg) push({ k: 'num', x: T[0], y: T[1], text: '-' + dmg, mine: tgtSide === me });
      }
      if (e.e === 'skill' && fl) { const cs = sim.st, kk = cs.units.find(u => u.king && u.side === e.side), at2 = e.x != null ? [e.x, e.y] : kk ? [kk.x, kk.y] : null, tg = e.target != null ? at(e.target) || null : null, col = { leap: '255,120,60', rally: '255,215,0', shield: '120,200,255', laststand: '255,60,60', mend: '120,255,140', bless: '255,235,120', ward: '150,190,255', pulse: '255,255,160', bolt: '190,140,255', blink: '190,140,255', freeze: '120,210,255', meteor: '255,120,40', barrline: '150,100,50', repair: '120,255,140', taunt: '255,90,90', citadel: '120,200,255' }[e.skill] || '255,255,255';
        const pt = tg || at2; if (pt) { push({ k: 'ring', x: pt[0], y: pt[1], col }); if (e.skill === 'pulse' || e.skill === 'rally' || e.skill === 'laststand' || e.skill === 'taunt' || e.skill === 'citadel') push({ k: 'ring', x: pt[0], y: pt[1], col, small: true }); } }
      if (e.e === 'meteor' && fl) { push({ k: 'ring', x: e.x, y: e.y, col: '255,120,40' }); push({ k: 'ring', x: e.x, y: e.y, col: '255,220,120', small: true }); }
      if (e.e === 'ward' && fl) { const T = at(e.id); if (T) push({ k: 'ring', x: T[0], y: T[1], col: '150,190,255' }); }
      if (e.e === 'heal' && fl) { const T = at(e.id); if (T) { push({ k: 'ring', x: T[0], y: T[1], col: '120,255,140' }); if (settings.nums) push({ k: 'num', x: T[0], y: T[1], text: '+' + e.amount, mine: true }); } }
      if (e.e === 'spell' && fl) { push({ k: 'spell', x: e.x, y: e.y, spell: e.card }); if (e.card === 'zug') push({ k: 'freeze', x: e.x, y: e.y }); }
    });
  }
  function afterStep() {
    picked.forEach(id => { if (!sim.st.units.some(u => u.id === id)) picked.delete(id); });
    hud(); if (sim.st.over && mode === 'play' && !ending) finishMatch();
  }
  const barsOf = (s, side) => { const f = s.towers.find(t => t.side === side && t.kind === 'fortress'), b = s.towers.filter(t => t.side === side && t.kind === 'bastion').sort((p, q) => p.x0 - q.x0); return { f, b }; };
  function askRematch(e) { if (rematchAsked || !net) return; rematchAsked = true; net.send({ type: 'ry_rematch' }); const b = e && (e.currentTarget || e.target); if (b) { b.textContent = 'Rematch requested\u2026'; b.className = ''; } }
  function rematchWanted() {                                             // host: the guest asked
    guestWantsRematch = true; toast('Your friend wants a rematch');
    const hit = n => { if ((n.tagName || n.tag || '').toLowerCase() === 'button' && /^Rematch/.test(n.textContent)) { n.textContent = 'Rematch (your friend asked)'; return true; } return Array.from(n.children || []).some(hit); }; if (mode === 'over') hit(panelBody);
  }
  const EMOTE_LIST = ['\uD83D\uDC4D', '\uD83D\uDE02', '\uD83D\uDE2E', '\uD83D\uDE22', '\uD83D\uDE21', '\uD83D\uDD25', '\uD83E\uDD1D', '\uD83D\uDC4F'];
  const emotes = () => (typeof REACTS !== 'undefined' && Array.isArray(REACTS) && REACTS.length ? REACTS : EMOTE_LIST);
  function showEmote(side, e) {                                          // a little burst of the emoji from the sender's side of the board, like reactions in classic chess
    if (!root || !wrapEl) return; const r = wrapEl.getBoundingClientRect(), mine = spec ? side === 'w' : side === me, ax = r.left + r.width / 2, ay = mine ? r.bottom - Math.min(90, r.height * 0.12) : r.top + Math.min(90, r.height * 0.12), dir = mine ? -1 : 1;
    const tag = el('div', 'rreact tag', playerInfo(side).name); tag.style.left = ax + 'px'; tag.style.top = ay + 'px'; root.appendChild(tag); const bits = [tag];
    for (let i = 0; i < 6; i++) { const b = el('div', 'rreact', e); b.style.left = (ax + (Math.random() - 0.5) * 120) + 'px'; b.style.top = ay + 'px'; root.appendChild(b); bits.push(b);
      if (b.animate) b.animate([{ transform: 'translateY(0) scale(.5)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: 'translateY(' + (dir * (120 + Math.random() * 90)) + 'px) scale(' + (1.2 + Math.random() * 0.6) + ')', opacity: 0 }], { duration: 1500 + Math.random() * 500, delay: i * 90, easing: 'ease-out', fill: 'both' }); }
    later(() => { bits.forEach(b => { try { if (b.parentNode && root.removeChild) root.removeChild(b); } catch (err) { /* already gone */ } }); }, 2600);
  }
  function sendEmote(e) {
    if (emotes().indexOf(e) < 0 || spec || mode !== 'play' && mode !== 'over') return; const t = now(); if (t - lastEmoteAt < 900) return; lastEmoteAt = t; showEmote(me, e);
    if (net && netRole === 'host') net.sendAll({ type: 'ry_react', e, from: me }); else if (net && netRole === 'guest') net.send({ type: 'ry_react', e });
    else if (bot && Math.random() < 0.5) later(() => showEmote(other(me), ['\uD83D\uDE02', '\uD83D\uDC4D', '\uD83D\uDD25', '\uD83E\uDD1D'][Math.floor(Math.random() * 4)]), 900 + Math.random() * 900);
  }
  function finishMatch() {                                               // the Fortress (or King) falls: a short show, then the report
    ending = true; stopTicking(); const loser = sim.st.winner ? other(sim.st.winner) : null, F = loser ? sim.st.towers.find(w => w.side === loser && w.kind === 'fortress') : null, t0 = now();
    if (settings.flash && F) { const cx = F.x0 + (F.w - 1) / 2, cy = F.y0 + (F.h - 1) / 2; for (let i = 0; i < 7; i++) fx.push({ k: 'boom', x: cx + (Math.random() - 0.5) * 2.4, y: cy + (Math.random() - 0.5) * 2, t0: t0 + i * 230 }); fx.push({ k: 'flashscreen', x: 0, y: 0, t0 }); shakeUntil = t0 + 1500; }
    if (endDelay <= 0 || typeof setTimeout !== 'function') over(); else later(() => { if (mode === 'play' && ending) over(); }, endDelay);
  }
  let reshow = false; const finishPanelAgain = () => { reshow = true; mode = 'over'; try { over(); } finally { reshow = false; } };   // the result panel again (after the Deck screen)
  function over() {
    ending = false; if (canvas) canvas.style.transform = '';
    mode = 'over'; stopTicking(); closeOverlay(true); syncRoot(); const w = sim.st.winner, r = sim.st.reason, viewer = netRole === 'spec', A = viewer ? 'w' : me, B = other(A), s = sim.snapshot(), sa = stats[A], sb = stats[B];
    const dur = Math.round(sim.st.tick * TICK() / 1000), mm = Math.floor(dur / 60) + ':' + String(dur % 60).padStart(2, '0'), who = viewer ? { A: 'White', B: 'Black' } : { A: 'You', B: 'Opponent' };
    if (!reshow) sfxSafe(w === me ? 'ping' : 'check');
    const title = viewer ? (w === 'w' ? 'White wins' : w === 'b' ? 'Black wins' : 'Draw') : (w === me ? 'You win!' : w == null ? 'Draw' : 'You lose');
    const rep = el('div', 'rreport ' + (viewer ? '' : w === me ? 'won' : w == null ? '' : 'lost'));
    rep.appendChild(el('p', 'rrsub', cap(r) + ' \u00B7 ' + mm));
    // final towers
    const tw = el('div', 'rrtowers'); [[A, who.A], [B, who.B]].forEach(p => {
      const col = el('div', 'rrtcol'), { f, b } = barsOf(s, p[0]); col.appendChild(el('b', '', p[1]));
      [[f, 'Fortress', 'big'], [b[0], 'Bastion', ''], [b[1], 'Bastion', '']].forEach(q => { const tt = q[0]; if (!tt) return; const bar = el('div', 'rtbar ' + q[2] + (tt.hp <= 0 ? ' dead' : '')), fl = el('div', 'rtfill'), tx = el('span', 'rtnum', tt.hp > 0 ? tt.hp + '/' + tt.maxhp : 'Destroyed'); fl.style.width = Math.max(0, Math.round(100 * tt.hp / tt.maxhp)) + '%'; bar.appendChild(fl); bar.appendChild(tx); bar.title = q[1]; col.appendChild(bar); });
      tw.appendChild(col);
    }); rep.appendChild(tw);
    const rows = [['Cards played', x => x.cards, 1], ['Pieces deployed', x => x.pieces, 1], ['Spells cast', x => x.spells, 1], ['Material spent', x => x.spent, 1], ['Pieces destroyed', x => x.kills + x.towerKills, 1], ['Pieces lost', x => x.lost, -1],
      ['Towers destroyed', x => x.towersDown, 1], ['Damage to pieces', x => x.dmgUnits + x.dmgFire, 1], ['Damage to towers', x => x.dmgTowers, 1], ['Promotions', x => x.promos, 1], ['Time at full Material', x => secs(x.full), -1, x => x.full]];
    const tb = el('div', 'rstats'), head = el('div', 'rstatrow head'); head.appendChild(el('span', '', '')); head.appendChild(el('span', 'v', who.A)); head.appendChild(el('span', 'v', who.B)); tb.appendChild(head);
    rows.forEach(rw => { const va = rw[3] ? rw[3](sa) : rw[1](sa), vb = rw[3] ? rw[3](sb) : rw[1](sb), da = rw[1](sa), db = rw[1](sb), row = el('div', 'rstatrow'), better = da === db ? 0 : (da > db ? 1 : -1) * rw[2];
      row.appendChild(el('span', 'l', rw[0])); row.appendChild(el('span', 'v' + (better > 0 ? ' best' : ''), String(rw[3] ? rw[1](sa) : va))); row.appendChild(el('span', 'v' + (better < 0 ? ' best' : ''), String(rw[3] ? rw[1](sb) : vb))); tb.appendChild(row); });
    rep.appendChild(tb);
    const top = (obj, f) => Object.keys(obj).sort((p, q) => obj[q] - obj[p] || (p < q ? -1 : 1)).map(k => f(k, obj[k]))[0], hl = el('div', 'rhighs');
    const fav = top(sa.byCard, (k, v) => nameOf(k) + ' (x' + v + ')'), mvp = top(sa.byPiece, (k, v) => nameOf(k) + ' (' + v + ' damage)');
    if (fav) hl.appendChild(el('span', 'rchip', (viewer ? 'White\u2019s' : 'Your') + ' favourite card: ' + fav)); if (mvp) hl.appendChild(el('span', 'rchip', (viewer ? 'White\u2019s' : 'Your') + ' top piece: ' + mvp));
    if (hl.children.length) rep.appendChild(hl);
    let btns, note = '';
    if (netRole === 'spec') btns = [{ label: 'Menu', on: true, go: menu }];
    else if (netRole === 'guest') { btns = [{ label: 'Ask for a rematch', on: true, go: askRematch }, { label: 'Change deck', go: () => editDeck(() => finishPanelAgain()) }, { label: 'Menu', go: menu }]; note = 'The host starts the rematch.'; }
    else if (netRole === 'host') btns = [{ label: 'Rematch', on: true, go: startHosted }, { label: 'Change deck', go: () => editDeck(() => finishPanelAgain()) }, { label: 'Menu', go: menu }];
    else btns = [{ label: 'Change deck', go: () => editDeck(() => finishPanelAgain()) }, { label: 'Rematch: Easy', on: level === 'easy', go: () => { level = 'easy'; startBot(); } }, { label: 'Rematch: Normal', on: level === 'normal', go: () => { level = 'normal'; startBot(); } }, { label: 'Rematch: Hard', on: level === 'hard', go: () => { level = 'hard'; startBot(); } }, { label: 'Menu', go: menu }];
    showPanel(title, note, [rep], btns);
  }
  const stopTicking = () => { if (timer) clearInterval(timer); timer = null; };
  const fail = res => { toast(res.ok ? '' : cap(res.reason)); return res.ok; };
  function submit(cmd) {                                                // the one place a command leaves the UI: straight into the sim, or over the network
    if (netRole === 'spec') return { ok: false, reason: 'Spectators cannot play' };
    if (netRole === 'guest') { const why = sim.can(me, cmd); if (why) return { ok: false, reason: why }; if (net) net.send({ type: 'ry_cmd', cmd, rid: ++rid }); return { ok: true }; }
    return sim.command(me, cmd);
  }
  const isWaiting = i => { const h = sim && sim.st.hands[me]; return !!h && (sim.st.premoves || []).some(p => p.side === me && p.card === h.hand[i]); };
  function pick(i) { if (mode !== 'play' || spec) return; if (isWaiting(i)) { toast('That card is waiting for its square'); return; } sel = sel === i ? -1 : i; kingMode = false; toast(''); hud(); }
  function kingButton() {
    if (mode !== 'play' || paused) return; const k = sim.snapshot().king[me];
    if (k.out) { fail(submit({ type: 'recall' })); } else if (sim.st.tick < k.cd) { toast('The King is still recovering'); } else { kingMode = !kingMode; sel = -1; toast(kingMode ? 'Click a lit square to send the King out' : ''); }
    hud();
  }
  // ---- dragging a card onto the board (a plain click still just selects it)
  const overCanvas = e => { const r = canvas.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.left + r.width && e.clientY >= r.top && e.clientY < r.top + r.height && r.width > 0; };
  function cardDown(i, e) {
    if (mode !== 'play' || paused || spec || (e.button != null && e.button !== 0)) return;
    if (isWaiting(i)) return; cardDrag = { i, x0: e.clientX, y0: e.clientY, on: false }; const b = hand[i].b; if (b.setPointerCapture && e.pointerId != null) { try { b.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ } }
  }
  function cardMove(e) {
    const d = cardDrag; if (!d) return;
    if (!d.on && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 7) { d.on = true; ghostLast = null; ghostTilt = 0; sel = d.i; kingMode = false; toast(''); setIcon(dragGhost.g, hand[d.i].card); dragGhost.className = 'rdragghost' + (me === 'b' ? ' dark' : ''); hud(); }
    if (d.on) {
      const vx = ghostLast == null ? 0 : e.clientX - ghostLast; ghostLast = e.clientX; ghostTilt = Math.max(-28, Math.min(28, ghostTilt * 0.5 + vx * 1.6));   // it sways with the pointer, like dragging a piece in classic chess
      dragGhost.style.left = e.clientX + 'px'; dragGhost.style.top = e.clientY + 'px'; dragGhost.style.width = dragGhost.style.height = Math.round(cell * 1.15) + 'px'; dragGhost.style.transform = 'translate(-50%, -55%) rotate(' + ghostTilt.toFixed(1) + 'deg) scale(1.08)';
      hover = overCanvas(e) ? cellAt(e) : null;
    }
  }
  function cardUp(e) {
    const d = cardDrag; cardDrag = null; if (!d) return; dragGhost.className = 'rdragghost hidden'; if (!d.on) return;      // a click: the click handler selects the card
    suppressAt = now();
    if (mode === 'play' && !paused && overCanvas(e)) { const c = cellAt(e); if (fail(submit({ type: 'deploy', slot: d.i, x: c.x, y: c.y }))) sel = -1; } else sel = -1;       // dropped off the board: cancelled
    hover = null; hud();
  }
  function cardCancel() { if (cardDrag && cardDrag.on) { sel = -1; hover = null; hud(); } cardDrag = null; dragGhost.className = 'rdragghost hidden'; }
  // ---- selection and orders
  const selIds = () => Array.from(picked).filter(id => sim.st.units.some(u => u.id === id));
  function selectAll() { if (mode !== 'play') return; picked = new Set(mineUnits().filter(u => !u.king).map(u => u.id)); hud(); }
  function saveGroup(n) { groups[n] = selIds(); toast('Group ' + n + ' saved (' + groups[n].length + ')'); }
  function recallGroup(n) { if (!groups[n]) return; picked = new Set(groups[n].filter(id => sim.st.units.some(u => u.id === id))); hud(); }
  function onlyKing() { if (picked.size !== 1) return null; const u = sim.st.units.find(v => v.id === Array.from(picked)[0]); return u && u.king ? u : null; }
  function boxSelect(d, add) {
    const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1), ids = mineUnits().filter(u => u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1).map(u => u.id);
    picked = add ? new Set(Array.from(picked).concat(ids)) : new Set(ids); hud();
  }
  function clickCell(x, y, shift) {
    const u = mineUnits().find(v => v.x === x && v.y === y), t = now();
    if (u) {
      if (lastClick && lastClick.id === u.id && t - lastClick.t < 350 && !u.king) picked = new Set(mineUnits().filter(v => v.t === u.t && !v.king).map(v => v.id));
      else if (shift) { if (picked.has(u.id)) picked.delete(u.id); else picked.add(u.id); } else picked = new Set([u.id]);
      lastClick = { id: u.id, t };
    } else if (onlyKing()) { fail(submit({ type: 'kingOrder', x, y })); }
    else if (!shift) picked = new Set();
    hud();
  }
  function sendOrder(o) { if (mode !== 'play' || paused) return; if (fail(submit({ type: 'order', ids: selIds(), order: o }))) afterOrder(); hud(); }
  function refreshCardHint() { if (cardHint) cardHint.textContent = 'Click a card, or drag it onto the board. Keys: ' + lab('card1') + ' ' + lab('card2') + ' ' + lab('card3') + ' ' + lab('card4') + '.'; }
  function refreshKeyLabels() {
    refreshCardHint();                                          // button texts and tooltips always show the current keys
    if (!ordBtns.attack) return; const L = lab;
    ordBtns.attack.textContent = 'Attack \u00B7 ' + L('attack'); ordBtns.attack.title = 'Roam and fight as normal (' + L('attack') + '). ' + L('deployAttack') + ': new pieces start in Attack';
    ordBtns.hold.textContent = 'Hold \u00B7 ' + L('hold'); ordBtns.hold.title = 'Guard the square you stand on: hit what is in reach, then walk back to it (' + L('hold') + '). ' + L('deployHold') + ': new pieces start in Hold';
    mvBtn.textContent = 'Move \u00B7 ' + L('move'); mvBtn.title = 'Then click a square: the Rooks and the King you selected go there (the centre first, then the squares around it). A Hold Rook makes it its new post. Other pieces ignore Move. (' + L('move') + ')';
    fcBtn.textContent = 'Focus \u00B7 ' + L('focus'); fcBtn.title = 'Pick enemies: click one (or the nearest to the cursor), or drag a box over several. With pieces selected you can also hover an enemy and press ' + L('focus') + '. A piece\u2019s own priorities still come first.';
    ordBtns.promote.textContent = 'Promote \u00B7 ' + L('promote'); ordBtns.promote.title = 'Pawns only: run for the enemy back rank, ignoring fights except a capture that moves you forward (' + L('promote') + ')';
    desBtn.textContent = 'Deselect \u00B7 ' + L('deselect'); desBtn.title = 'Clear the selection (' + L('deselect') + ', Esc, or click empty ground)';
    depBtn.title = 'The stance new pieces start in. Click to switch, or ' + L('deployAttack') + ' / ' + L('deployHold') + '. Pieces already on the board are not affected.';
  }
  function setBinding(id, b) {                                           // rebinding: a key can belong to one action, so taking it frees the other
    if (!settings.keys) settings.keys = {}; const a = KEY_ACTIONS.find(x => x[0] === id); if (!a) return; let freed = null;
    if (b) KEY_ACTIONS.forEach(x => { if (x[0] !== id && bindingOf(x[0]) === b) { settings.keys[x[0]] = ''; freed = x[1]; } });
    if (b === a[2]) delete settings.keys[id]; else settings.keys[id] = b;
    saveSettings(); refreshKeyLabels(); if (freed) toast('That key now belongs to \u201C' + a[1] + '\u201D; \u201C' + freed + '\u201D is unbound', false, 2600);
  }
  let rebinding = null, rebindRedraw = null;
  function captureKey(e) {
    const k = e.key || ''; if (e.stopPropagation) e.stopPropagation(); if (e.preventDefault) e.preventDefault();
    if (k === 'Escape') { rebinding = null; if (rebindRedraw) rebindRedraw(); return; }
    if (MODKEYS.indexOf(k) >= 0) return;                                 // wait for the real key
    setBinding(rebinding, k === 'Backspace' || k === 'Delete' ? '' : bindingOfEvent(e)); rebinding = null; if (rebindRedraw) rebindRedraw();
  }
  // ---- royal abilities: Q W E R. Targeted ones are armed (click a square / a piece); with a piece-targeted ability you can also hover the piece and press the key.
  const SKILL_ACTIONS = ['ability1', 'ability2', 'ability3', 'ultimate'];
  const myRoyalDef = () => (sim && sim.K.POWERED_ROYALS && sim.st.royal ? Royale.ROYALS[sim.st.royal[me]] : null);
  function casterOf(st) { const k = st.units.find(u => u.king && u.side === me); if (k) return { x: k.x, y: k.y, out: true }; const F = st.towers.find(t => t.kind === 'fortress' && t.side === me && t.hp > 0); return F ? { x: F.x0 + (F.w - 1) / 2, y: F.y0 + (F.h - 1) / 2, out: false } : null; }
  function enemyPick(x, y) { const f = foePick(x, y); return f && !f.tower ? f : null; }
  function friendPick(x, y, towersOnly, noTowers) {
    if (!sim) return null;
    if (towersOnly) { const w = sim.st.towers.filter(v => v.side === me && v.hp > 0).map(v => ({ v, g: Math.max(Math.max(v.x0 - x, 0, x - (v.x0 + v.w - 1)), Math.max(v.y0 - y, 0, y - (v.y0 + v.h - 1))) })).filter(o => o.g <= 1).sort((a, b) => a.g - b.g)[0]; return w ? { id: w.v.id, x, y, tower: true } : null; }   // towers are big: the cursor may be one square off
    const us = sim.st.units.filter(v => v.side === me && !v.dead), exact = us.find(v => v.x === x && v.y === y); if (exact) return { id: exact.id, x: exact.x, y: exact.y };
    const near = us.filter(v => Math.max(Math.abs(v.x - x), Math.abs(v.y - y)) <= 1).sort((a, b) => (Math.abs(a.x - x) + Math.abs(a.y - y)) - (Math.abs(b.x - x) + Math.abs(b.y - y)) || a.id - b.id)[0]; if (near) return { id: near.id, x: near.x, y: near.y };
    const w = noTowers ? null : sim.st.towers.find(v => v.side === me && v.hp > 0 && x >= v.x0 && x < v.x0 + v.w && y >= v.y0 && y < v.y0 + v.h); return w ? { id: w.id, x, y, tower: true } : null;
  }
  function skillBlock(ab) {                                              // why an ability cannot be used right now ('' = fine)
    const st = sim.st, left = Math.max(0, ((st.skillReady && st.skillReady[me][ab.slot - 1]) || 0) - st.tick), k = st.units.find(u => u.king && u.side === me);
    if (left > 0) return 'Recharging (' + Math.ceil(left / 4) + ' s)'; if (ab.where === 'out' && !k) return 'The King must be out of his Fortress'; if (k && (k.frozenUntil || 0) > st.tick) return 'The King is frozen'; return '';
  }
  function sendSkill(cmd, keep) { const r = submit(cmd); if (!r.ok) toast(cap(r.reason), false, 1600); else { toast(''); if (!keep) arm = null; } hud(); return r.ok; }
  function useSkill(slot) {
    if (mode !== 'play' || paused || spec) return; const R = myRoyalDef(), ab = R && R.skills.find(a => a.slot === slot); if (!ab) return;
    if (arm === 'skill' && armSlot === slot) { arm = null; toast(''); hud(); return; }
    { const why = skillBlock(ab); if (why) { toast(why, false, 1600); return; } }
    if (ab.target === 'none') { sendSkill({ type: 'skill', slot }); return; }
    if (ab.target === 'pieceOpt') {                                      // a friendly piece if you point at one; otherwise the King, when he is out
      const f = hover ? friendPick(hover.x, hover.y, false, true) : null; if (f) { sendSkill({ type: 'skill', slot, target: f.id }); return; }
      if (sim.st.units.find(u => u.king && u.side === me)) { sendSkill({ type: 'skill', slot }); return; }
    }
    if ((ab.target === 'enemy' || ab.target === 'friend') && hover) { const f = ab.target === 'enemy' ? enemyPick(hover.x, hover.y) : friendPick(hover.x, hover.y, ab.towersOnly); if (f) { sendSkill({ type: 'skill', slot, target: f.id }); return; } }
    arm = 'skill'; armSlot = slot; sel = -1; kingMode = false; toast(ab.target === 'square' ? 'Click a square' : ab.target === 'enemy' ? 'Click an enemy piece (or hover one and press the key)' : 'Click a friendly piece or tower (or hover one and press the key)', false, 2200); hud();
  }
  function skillClick(x, y, keep) {
    const R = myRoyalDef(), ab = R && R.skills.find(a => a.slot === armSlot); if (!ab) { arm = null; hud(); return; }
    if (ab.target === 'square') { sendSkill({ type: 'skill', slot: armSlot, x, y }, keep); return; }
    const f = ab.target === 'enemy' ? enemyPick(x, y) : friendPick(x, y, ab.towersOnly, ab.target === 'pieceOpt'); if (!f) { toast('Nothing there', false, 1200); return; } sendSkill({ type: 'skill', slot: armSlot, target: f.id }, keep);
  }
  function sendPromoteTo(p) { if (mode !== 'play' || paused) return; fail(submit({ type: 'promoteTo', ids: selIds(), piece: p })); hud(); }
  // Move / Focus / deploy stance. Move and Focus are "armed" modes: press the key (or button), then click the board. Shift keeps the mode armed.
  const costOfT = t => (Royale.DEFS[t] ? Royale.DEFS[t].cost : 9);
  function clearSel() { picked = new Set(); arm = null; hud(); }
  function afterOrder() { if (settings.deselectAfter) picked = new Set(); }
  function armMode(m) {
    if (mode !== 'play' || paused || spec) return;
    if (arm === m) { arm = null; toast(''); hud(); return; }
    if (!selIds().length) { toast('Select pieces first', false, 1400); return; }
    arm = m; sel = -1; kingMode = false; toast(m === 'move' ? 'Click a square to send them there' : 'Click or drag a box over enemies to focus them', false, 2200); hud();
  }
  function sendMove(x, y, keep) {
    const r = submit({ type: 'move', ids: selIds(), x, y });
    if (!r.ok) toast(cap(r.reason), false, 1400); else { toast(''); if (!keep) arm = null; afterOrder(); }
    hud();
  }
  function foePick(x, y) {                                              // the enemy a click or V would pick: the exact square, else the nearest enemy piece in the 3x3 around it (the dearest on a tie), else a tower under the cursor
    if (!sim) return null; const us = sim.st.units.filter(v => v.side !== me && !v.dead);
    const exact = us.find(v => v.x === x && v.y === y); if (exact) return { id: exact.id, x: exact.x, y: exact.y };
    const near = us.filter(v => Math.max(Math.abs(v.x - x), Math.abs(v.y - y)) <= 1).sort((a, b) => (Math.abs(a.x - x) + Math.abs(a.y - y)) - (Math.abs(b.x - x) + Math.abs(b.y - y)) || costOfT(b.t) - costOfT(a.t) || a.id - b.id)[0];
    if (near) return { id: near.id, x: near.x, y: near.y };
    const w = sim.st.towers.find(v => v.side !== me && v.hp > 0 && x >= v.x0 && x < v.x0 + v.w && y >= v.y0 && y < v.y0 + v.h); return w ? { id: w.id, x, y, tower: true } : null;
  }
  function sendFocus(ids, keep) {
    if (!ids.length) { toast('No enemy there', false, 1400); return; }
    const r = submit({ type: 'focus', ids: selIds(), targets: ids });
    if (!r.ok) toast(cap(r.reason), false, 1400); else { toast(''); if (!keep) arm = null; afterOrder(); }
    hud();
  }
  const us_canFocus = () => !!sim && selIds().some(id => { const u = sim.st.units.find(v => v.id === id); return u && Royale.FOCUS_TYPES.indexOf(u.t) >= 0; });
  function focusFromHover() {                                           // V: with pieces selected, focus the enemy under (or next to) the cursor; otherwise arm Focus
    if (mode !== 'play' || paused || spec) return;
    const f = hover && selIds().length ? foePick(hover.x, hover.y) : null;
    if (f) sendFocus([f.id], true); else armMode('focus');
  }
  function setDeploy(st) { if (mode !== 'play' || paused || spec) return; if (fail(submit({ type: 'deployStance', stance: st }))) toast('New pieces start in ' + cap(st), false, 1400); hud(); }
  // ---- input
  function onKey(e) {
    if (rebinding) { captureKey(e); return; }
    if (!root || !visible) return; const k = (e.key || '').toLowerCase(), act = actionFor(e);
    if (overlayOn || drawerOn) { if (k === 'escape' || (act === 'guide' && drawerOn && !overlayOn)) { if (overlayOn) closeOverlay(); else closeDrawer(); e.stopPropagation(); } return; }
    if (mode !== 'play' || (e.target && e.target.tagName === 'INPUT')) return;
    if (k === 'escape') { if (arm) { arm = null; toast(''); } else { sel = -1; kingMode = false; picked = new Set(); } hud(); e.stopPropagation(); return; }
    if (!act) return; let used = true;
    if (/^card[1-4]$/.test(act)) pick(Number(act.slice(4)) - 1);
    else if (/^save[1-5]$/.test(act)) saveGroup(Number(act.slice(4)));
    else if (/^recall[1-5]$/.test(act)) recallGroup(Number(act.slice(6)));
    else if (act === 'selectAll') selectAll();
    else if (act === 'deselect') clearSel();
    else if (act === 'attack' || act === 'hold' || act === 'promote') sendOrder(act);
    else if (act === 'deployAttack') setDeploy('attack');
    else if (act === 'deployHold') setDeploy('hold');
    else if (act === 'move') armMode('move');
    else if (act === 'focus') focusFromHover();
    else if (act === 'guide') { if (drawerOn) closeDrawer(); else openGuide(); }
    else if (act === 'ability1' || act === 'ability2' || act === 'ability3' || act === 'ultimate') { if (myRoyalDef()) useSkill(SKILL_ACTIONS.indexOf(act) + 1); else used = false; }   // only when your royal has powers in this match
    else used = false;
    if (used) { if (e.preventDefault && /^(save|recall)/.test(act)) e.preventDefault(); e.stopPropagation(); }
  }
  function cellAt(e) {                                                  // screen position -> board square (your side is at the bottom)
    const r = canvas.getBoundingClientRect(), W = Royale.CONSTANTS.W, H = Royale.CONSTANTS.H;
    const cx = Math.max(0, Math.min(W - 1, Math.floor((e.clientX - r.left) / (r.width / W)))), cy = Math.max(0, Math.min(H - 1, Math.floor((e.clientY - r.top) / (r.height / H))));
    return me === 'w' ? { x: cx, y: H - 1 - cy } : { x: W - 1 - cx, y: cy };
  }
  function onDown(e) {
    if (mode !== 'play' || paused || spec || e.button === 2) return; const c = cellAt(e);
    if (canvas.setPointerCapture && e.pointerId != null) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ } }
    if (sel >= 0) { if (fail(submit({ type: 'deploy', slot: sel, x: c.x, y: c.y }))) sel = -1; hud(); return; }
    if (kingMode) { if (fail(submit({ type: 'kingOut', x: c.x, y: c.y }))) { kingMode = false; toast(''); } hud(); return; }
    if (arm === 'skill') { skillClick(c.x, c.y, !!e.shiftKey); return; }
    if (arm === 'move') { sendMove(c.x, c.y, !!e.shiftKey); return; }
    if (arm === 'focus') { drag = { x0: c.x, y0: c.y, x1: c.x, y1: c.y, shift: !!e.shiftKey, focus: true }; return; }
    drag = { x0: c.x, y0: c.y, x1: c.x, y1: c.y, shift: !!e.shiftKey };
  }
  function inspect(x, y) {
    const u = sim.st.units.find(v => v.x === x && v.y === y), K = Royale.CONSTANTS;
    if (u) { const nm = u.king ? 'King' : Royale.DEFS[u.t].name; return nm + ' (' + (u.side === me ? 'yours' : 'enemy') + '): Health ' + u.hp + '/' + u.maxhp + ', Damage ' + u.dmg + ', acts every ' + secs(u.cd) + (u.stance && u.stance !== 'attack' ? ', ' + u.stance : '') + ((u.frozenUntil || 0) > sim.st.tick ? ', frozen' : ''); }
    const w = sim.st.towers.find(v => v.hp > 0 && x >= v.x0 && x < v.x0 + v.w && y >= v.y0 && y < v.y0 + v.h);
    if (w) { const f = w.kind === 'fortress'; return (w.side === me ? 'Your ' : 'Enemy ') + (f ? 'Fortress' : 'Bastion') + ': Health ' + w.hp + '/' + w.maxhp + '. Hits the weakest piece within ' + K.TOWER_RANGE + ' squares for ' + (f ? K.FORTRESS_DMG : K.BASTION_DMG) + ' every ' + secs(f ? K.FORTRESS_CD : K.BASTION_CD) + (f ? ' (silent while its King is out)' : '') + '.'; }
    return '';
  }
  function onMove(e) { if (!sim) return; hover = cellAt(e); if (drag) { drag.x1 = hover.x; drag.y1 = hover.y; } infoEl.textContent = inspect(hover.x, hover.y); }
  function onUp(e) {
    if (!drag || mode !== 'play') { drag = null; return; } const c = cellAt(e), d = drag; drag = null; d.x1 = c.x; d.y1 = c.y;
    if (d.focus) {
      if (d.x0 !== d.x1 || d.y0 !== d.y1) { const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1); sendFocus(sim.st.units.filter(v => v.side !== me && !v.dead && v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1).map(v => v.id), d.shift); }
      else { const f = foePick(c.x, c.y); sendFocus(f ? [f.id] : [], d.shift); }
      return;
    }
    if (d.x0 !== d.x1 || d.y0 !== d.y1) boxSelect(d, d.shift); else clickCell(c.x, c.y, d.shift);
  }
  // ---- HUD
  function hud() {
    if (!sim) return; const s = sim.snapshot(), K = Royale.CONSTANTS, h = s.hands[me], top = other(me);
    matNum.textContent = String(s.mat[me]); const full = s.mat[me] >= K.MAT_MAX; matNum.className = 'rmatnum' + (full ? ' full' : '');
    matPips.forEach((f, i) => { const fr = Math.max(0, Math.min(1, s.matPts[me] / K.MAT_PTS - i)); f.style.width = Math.round(fr * 100) + '%'; f.className = 'rpipfill' + (fr >= 1 ? ' on' : ''); });
    const mult = sim.matRate(s.tick) / K.REGEN; matRateEl.textContent = 'x' + mult; matRateEl.className = 'rmatrate' + (mult > 1 ? ' hot' : ''); matRateEl.title = 'Material income speed (' + (mult > 1 ? 'it speeds up as the match goes on' : 'speeds up after 1:00') + ')';
    if (stats && stats.tickSeen !== s.tick) { stats.tickSeen = s.tick; ['w', 'b'].forEach(x => { if (s.mat[x] >= K.MAT_MAX) stats[x].full++; }); }
    hand.forEach((c, i) => { const id = h.hand[i]; if (!id) return; const d = Royale.CARDS[id];
      if (c.card !== id) { c.card = id; setIcon(c.g, id); c.n.textContent = d.name; c.b.title = d.name + ' (cost ' + d.cost + '). ' + (CARD_TEXT[id] || '') + (d.kind === 'piece' ? ' Health ' + d.hp + ', Damage ' + d.dmg + ', acts every ' + secs(d.cd) + '.' : ''); }
      c.c.textContent = String(d.cost); c.k.textContent = lab('card' + (i + 1)) + ' \u00B7 ' + KIND[d.kind]; c.b.className = 'rcard' + (sel === i ? ' sel' : '') + (s.mat[me] < d.cost ? ' poor' : '') + ((s.premoves || []).some(p => p.side === me && p.card === id) ? ' wait' : ''); });
    if (h.next) { if (nextEl.card !== h.next) { nextEl.card = h.next; setIcon(nextEl.g, h.next); nextEl.nm.textContent = Royale.CARDS[h.next].name; } }
    const left = s.tick < K.REGULAR ? Math.ceil((K.REGULAR - s.tick) * K.TICK_MS / 1000) : 0;
    timerEl.textContent = s.tick < K.REGULAR ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'OVERTIME';
    const ids = selIds(), us = ids.map(id => s.units.find(u => u.id === id)).filter(Boolean), counts = {};
    us.forEach(u => { const n = u.king ? 'King' : Royale.DEFS[u.t].name; counts[n] = (counts[n] || 0) + 1; });
    selInfo.textContent = us.length ? 'Selected: ' + Object.keys(counts).map(n => counts[n] + ' ' + n).join(', ') : 'Nothing selected (drag a box, click, or Select all)';
    ['attack', 'hold', 'promote'].forEach(o => { const ok = us.some(u => Royale.ORDERS[u.t] && Royale.ORDERS[u.t].indexOf(o) >= 0); ordBtns[o].className = 'rbtn' + (ok ? '' : ' off') + (o === 'promote' && !us.some(u => Royale.isPawnT(u.t)) ? ' hidden' : '') + ((o === 'promote' ? us.some(u => u.dir === 'promote') : us.some(u => (u.stance || 'attack') === o && !u.king)) && ok ? ' on' : ''); });
    mvBtn.className = 'rbtn' + (us.some(u => u.king || Royale.MOVE_TYPES.indexOf(u.t) >= 0) ? '' : ' off') + (arm === 'move' ? ' on' : ''); fcBtn.className = 'rbtn' + (us.some(u => Royale.FOCUS_TYPES.indexOf(u.t) >= 0) ? '' : ' off') + (arm === 'focus' ? ' on' : '');
    { const R = sim && s.powered && s.royal ? Royale.ROYALS[s.royal[me]] : null, show = !!(R && R.skills.length && !spec); skillBox.className = 'rskills' + (show ? '' : ' hidden'); if (show) { skillTitle.innerHTML = ''; const ic = el('span', 'ric'); setIcon(ic, 'k:' + s.royal[me]); skillTitle.appendChild(ic); skillTitle.appendChild(el('span', '', R.name)); skillTitle.title = 'Passive: ' + R.passive; }
      if (show) { const kOut = !!s.units.find(u => u.king && u.side === me), kf = s.units.find(u => u.king && u.side === me); R.skills.forEach((a, i) => { const b = skillBtns[i], left = Math.max(0, ((s.skillReady && s.skillReady[me][a.slot - 1]) || 0) - s.tick), blocked = (a.where === 'out' && !kOut) || (kf && (kf.frozenUntil || 0) > s.tick);
        b.textContent = a.name + ' \u00B7 ' + lab(SKILL_ACTIONS[i]) + (left ? '  ' + Math.ceil(left / 4) + 's' : ''); b.title = a.text + ' (' + (a.where === 'out' ? 'the King must be out' : 'from the Fortress or out') + '; ' + (a.cd / 4) + ' s cooldown)';
        b.className = 'rbtn skill' + (a.ult ? ' ult' : '') + (left || blocked ? ' off' : '') + (arm === 'skill' && armSlot === a.slot ? ' on' : ''); }); } }
    desBtn.className = 'rbtn' + (us.length || arm ? '' : ' off'); depBtn.textContent = 'New pieces: ' + cap((s.deployStance && s.deployStance[me]) || 'attack'); depBtn.className = 'rbtn rdep' + (s.deployStance && s.deployStance[me] === 'hold' ? ' on' : '');
    promoRow.className = 'rpromo' + (us.some(u => Royale.isPawnT(u.t)) ? '' : ' hidden');
    const kg = s.king[me], myF = s.towers.find(t => t.side === me && t.kind === 'fortress'), kUnit = s.units.find(u => u.king && u.side === me), locked = kg.out && kUnit && s.tick < kg.lock && kUnit.hp > K.KING_LOW * kUnit.maxhp;
    kingBtn.textContent = kg.dead ? 'King has fallen' : kg.out ? (!myF || myF.hp <= 0 ? 'No Fortress to return to' : locked ? 'Recall in ' + Math.ceil((kg.lock - s.tick) * K.TICK_MS / 1000) + ' s' : 'Recall King') : s.tick < kg.cd ? 'King resting ' + Math.ceil((kg.cd - s.tick) * K.TICK_MS / 1000) + 's' : kingMode ? 'Cancel King' : 'Send King';
    kingBtn.className = 'rbtn rking' + (kingMode ? ' on' : '') + (kg.dead || locked || (kg.out && (!myF || myF.hp <= 0)) || (!kg.out && s.tick < kg.cd) ? ' off' : '');
    // the players panel: the enemy on top, you below (spectators: Black above White), each with name, picture, towers and King
    ['top', 'bottom'].forEach(pos => {
      const side = pos === 'top' ? top : me, R = towerRows[pos], { f, b } = barsOf(s, side), pi = playerInfo(side);
      R.lab.textContent = pi.name; fillAv(R.av, pi.name, pi.pfp, side === me ? '#6b7f4e' : '#7a5a5a'); if (pi.bot) R.av.textContent = '\u2699';
      [[f, R.fortress], [b[0], R.bl], [b[1], R.br]].forEach(p => { const tt = p[0], B = p[1]; if (!tt) return; B.fl.style.width = Math.max(0, Math.round(100 * tt.hp / tt.maxhp)) + '%'; B.tx.textContent = tt.hp > 0 ? String(tt.hp) : '\u2715'; B.fl.parentNode.className = 'rtbar' + (B === R.fortress ? ' big' : '') + (tt.hp <= 0 ? ' dead' : '') + (tt.hp > 0 && tt.hp / tt.maxhp <= 0.3 ? ' crit' : ''); });
      const kk = s.king[side], KB = R.king, kHp = Math.max(0, kk.hp), kLow = !kk.dead && kHp <= K.KING_LOW * K.KING_HP;
      KB.fl.style.width = Math.round(100 * kHp / K.KING_HP) + '%'; KB.tx.textContent = 'King ' + (kk.dead ? '\u2715' : kHp + (kk.out ? ' (out)' : '')); KB.fl.parentNode.className = 'rtbar kingbar' + (kk.dead ? ' dead' : '') + (kLow ? ' crit' : '');
    });
    // low-health warning and the optional safe mode (auto-recall)
    const F = s.towers.find(t => t.side === me && t.kind === 'fortress'), danger = !!F && F.hp > 0 && F.hp / F.maxhp <= 0.3;
    if (danger !== low) { low = danger && settings.lowWarn; syncRoot(); }
    if (danger && !lowWarned) { lowWarned = true; if (settings.lowWarn) { toast('Your Fortress is in danger!'); sfxSafe('check'); } }
    const kingLow = !!kUnit && kUnit.hp <= K.KING_LOW * kUnit.maxhp, edge = (kingLow && !prevKingLow) || (danger && !prevFortLow); prevKingLow = kingLow; prevFortLow = danger;
    if (edge && settings.autoRecall && kg.out && kUnit && !kUnit.recallAt && mode === 'play') submit({ type: 'recall' });       // once each time he or the Fortress drops to 30%, not over and over
  }
  function resize() {
    if (!canvas || !wrapEl) return; const r = wrapEl.getBoundingClientRect(), K = Royale.CONSTANTS, pad = 20;
    cell = Math.max(10, Math.floor(Math.min((r.width - pad) / K.W, (r.height - pad) / K.H))); const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    canvas.style.width = cell * K.W + 'px'; canvas.style.height = cell * K.H + 'px'; canvas.width = cell * K.W * dpr; canvas.height = cell * K.H * dpr; ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // ---- drawing
  const FX_MS = { flashscreen: 700, freeze: 750, ring: 380, num: 750, slash: 340, shot: 340, promo: 950, boom: 800, spell: 380 };
  function render() {
    if (cardDrag && cardDrag.on && dragGhost) { ghostTilt *= 0.9; dragGhost.style.transform = 'translate(-50%, -55%) rotate(' + ghostTilt.toFixed(1) + 'deg) scale(1.08)'; }
    if (!sim || !ctx) return; const K = Royale.CONSTANTS, s = sim.st, t = now(), f = Math.min(1, (t - lastTime) / TICK());
    const X = x => (me === 'w' ? x : K.W - 1 - x) * cell, Y = y => (me === 'w' ? K.H - 1 - y : y) * cell;           // top-left pixel of the square (x, y); works for fractions too
    const RX = (x0, w) => (me === 'w' ? x0 : K.W - x0 - w) * cell, RY = (y0, h) => (me === 'w' ? K.H - y0 - h : y0) * cell;      // top-left pixel of a w x h block of squares starting at (x0, y0)
    const CX = x => X(x) + cell / 2, CY = y => Y(y) + cell / 2;
    if (canvas) canvas.style.transform = shakeUntil > t ? 'translate(' + (Math.random() * 8 - 4).toFixed(1) + 'px, ' + (Math.random() * 8 - 4).toFixed(1) + 'px)' : '';
    const card = sel >= 0 ? s.hands[me].hand[sel] : null, info = card ? Royale.CARDS[card] : null, playing = mode === 'play';
    const text = (str, x, y, size, fill, stroke, align) => { ctx.font = 'bold ' + Math.floor(size) + 'px sans-serif'; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; if (stroke) { ctx.lineWidth = Math.max(2, size / 4); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); } ctx.fillStyle = fill; ctx.fillText(str, x, y); };
    const iconDraw = (code, col, cx, cy, sz) => { const img = iconImage(code, col); if (!img) return false; try { ctx.drawImage(img, cx - sz / 2, cy - sz / 2, sz, sz); return true; } catch (e) { return false; } };
    const edgeOf = (side, king) => (side === 'w' ? DARK : LIGHT);   // Kings no longer get a gold outline: a royal is told apart by its icon
    const outlined = (code, col, edge, cx, cy, sz) => { let ok = false; [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1.1, -1.1], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1]].forEach(o => { ok = iconDraw(code, edge, cx + o[0], cy + o[1], sz) || ok; }); return iconDraw(code, col, cx, cy, sz) || ok; };
    const kingCode = side => (sim.K.POWERED_ROYALS && s.royal && s.royal[side] && s.royal[side] !== 'sovereign' ? 'k:' + s.royal[side] : 'k');   // a royal with powers wears its own icon
    const badge = (cx, cy, r, code, side, king) => {                       // just the icon, no circle: the side's colour with an outline (gold for the King)
      const col = side === 'w' ? LIGHT : DARK, edge = edgeOf(side, king), sz = r * 2.4;
      if (!outlined(code, col, edge, cx, cy, sz)) { ctx.font = Math.floor(r * 1.9) + 'px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = edge; ctx.strokeText(GLYPH[code] || '?', cx, cy + 1); ctx.fillStyle = col; ctx.fillText(GLYPH[code] || '?', cx, cy + 1); }
    };
    const dragging = !!(cardDrag && cardDrag.on);
    const spellIcon = (code, x, y, alpha) => {                              // the spell's icon in the middle of where it lands (the Barricade: one per square)
      ctx.globalAlpha = alpha == null ? 0.92 : alpha;
      if (code === 'barr') [-1, 0, 1].forEach(d => outlined('barr', '#f1dfae', '#3a2410', CX(x + d), CY(y), cell * 0.95)); else outlined(code, '#ffffff', 'rgb(' + SPELL_COL[code] + ')', CX(x), CY(y), cell * (Royale.SPELLS[code].r >= 2 ? 1.9 : 1.5));
      ctx.globalAlpha = 1;
    };
    // a black-and-white health bar: black trough, white border, white fill, one notch per Health point when there are few
    const hpBar = (x, y, w, h, hp, max) => {
      ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#fff'; ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, hp / max)), h - 2); if (hp > max) { ctx.fillStyle = '#ffd24a'; ctx.fillRect(x + w - 7, y + 1, 6, h - 2); }   // the extra point an overheal gives
      if (max > 1 && max <= 24 && (w - 2) / max >= 3) { ctx.fillStyle = '#000'; for (let i = 1; i < max; i++) ctx.fillRect(x + 1 + (w - 2) * i / max - 0.5, y + 1, 1, h - 2); }
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    };
    // ---- the board: your chosen colours (or classic chess's), a moving river, planked bridges, file and rank letters
    const PAL = boardColors();
    for (let y = 0; y < K.H; y++) for (let x = 0; x < K.W; x++) {
      const river = y === K.RIVER_Y, bridge = river && K.BRIDGE_X.indexOf(x) >= 0;
      ctx.fillStyle = river ? (bridge ? '#a87b43' : '#3b78bb') : ((x + y) % 2 ? PAL.d : PAL.l); ctx.fillRect(X(x), Y(y), cell, cell);
      if (bridge) { ctx.fillStyle = 'rgba(60,35,10,.35)'; for (let k = 1; k < 4; k++) ctx.fillRect(X(x), Y(y) + k * cell / 4 - 1, cell, 2); ctx.fillStyle = '#6b4620'; ctx.fillRect(X(x), Y(y), 3, cell); ctx.fillRect(X(x) + cell - 3, Y(y), 3, cell); }
    }
    { const ry = Y(K.RIVER_Y); ctx.save(); ctx.beginPath(); for (let wx = 0; wx < K.W; wx++) if (K.BRIDGE_X.indexOf(wx) < 0) ctx.rect(X(wx), ry, cell, cell); ctx.clip();      // water only: the waves never run over a bridge
      ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); for (let px = 0; px <= K.W * cell; px += 4) { const py = ry + cell * (0.2 + 0.3 * k) + Math.sin(px / cell * 3 + t / 500 + k * 2) * cell * 0.05; if (px === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.stroke(); }
      ctx.restore(); K.BRIDGE_X.forEach(bx => { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(X(bx), ry - 1, cell, 1); }); }
    ctx.globalAlpha = 0.6; for (let x = 0; x < K.W; x++) { const xx = me === 'w' ? x : K.W - 1 - x; text(String.fromCharCode(97 + x), X(x) + cell - 5, cell * K.H - 6, cell * 0.2, (xx + (me === 'w' ? 0 : K.H - 1)) % 2 ? PAL.l : PAL.d, null, 'right'); }
    for (let y = 0; y < K.H; y++) if (y !== K.RIVER_Y) text(String(y + 1), 4, Y(y) + 8, cell * 0.2, (y) % 2 ? PAL.l : PAL.d, null, 'left'); ctx.globalAlpha = 1;
    // lit squares for the card or King being placed
    const lit = (x, y) => (playing && !spec && ((info && info.kind !== 'spell' && !sim.can(me, { type: 'deploy', slot: sel, x, y })) || (kingMode && !sim.can(me, { type: 'kingOut', x, y }))));
    if (playing) for (let y = 0; y < K.H; y++) for (let x = 0; x < K.W; x++) {
      if (info && info.kind === 'spell') { if (card !== 'barr' || !sim.can(me, { type: 'deploy', slot: sel, x, y })) { ctx.fillStyle = card === 'barr' ? 'rgba(255,215,0,.22)' : 'rgba(255,215,0,.10)'; ctx.fillRect(X(x), Y(y), cell, cell); } }
      else if (lit(x, y)) { ctx.fillStyle = info && sim.check(me, sel, x, y) ? 'rgba(255,150,40,.34)' : 'rgba(120,255,120,.26)'; ctx.fillRect(X(x), Y(y), cell, cell); ctx.fillStyle = 'rgba(30,120,30,.55)'; ctx.beginPath(); ctx.arc(CX(x), CY(y), cell * 0.07, 0, Math.PI * 2); ctx.fill(); }
    }
    const ruins = w => {                                                    // what is left of a destroyed tower: scorch, rubble and broken wall. Purely visual: nothing blocks the squares.
      const rx = RX(w.x0, w.w), ry = RY(w.y0, w.h), pw = w.w * cell, ph = w.h * cell; let seed = w.x0 * 31 + w.y0 * 17 + 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
      ctx.fillStyle = 'rgba(25,18,12,.32)'; ctx.beginPath(); ctx.ellipse(rx + pw / 2, ry + ph * 0.62, pw * 0.46, ph * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 10; i++) { const sz = cell * (0.1 + rnd() * 0.16); ctx.save(); ctx.translate(rx + pw * (0.1 + rnd() * 0.8), ry + ph * (0.3 + rnd() * 0.62)); ctx.rotate(rnd() * 3); ctx.fillStyle = '#6d6a66'; ctx.fillRect(-sz, -sz * 0.6, sz * 2, sz * 1.2); ctx.strokeStyle = '#9d988f'; ctx.lineWidth = 1; ctx.strokeRect(-sz, -sz * 0.6, sz * 2, sz * 1.2); ctx.restore(); }
      const col = w.side === 'w' ? '#d9d4c3' : '#3a3a3a', edge = w.side === 'w' ? '#4a4338' : '#bbb';
      [[0.14, 0.4], [0.62, 0.3]].forEach(o => { const x0 = rx + pw * o[0], wd = pw * (w.w > 2 ? 0.22 : 0.3), y1 = ry + ph * 0.88; ctx.fillStyle = col; ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x0, ry + ph * (0.55 + o[1] * 0.2)); ctx.lineTo(x0 + wd * 0.35, ry + ph * (0.62 + o[1] * 0.1)); ctx.lineTo(x0 + wd * 0.65, ry + ph * (0.5 + o[1] * 0.25)); ctx.lineTo(x0 + wd, ry + ph * 0.7); ctx.lineTo(x0 + wd, y1); ctx.closePath(); ctx.fill(); ctx.stroke(); });
    };
    (s.zones || []).forEach(z => { const r = [Math.min(z.y0, z.y1), Math.max(z.y0, z.y1)], n = r[1] - r[0] + 1, a = Math.max(0.15, Math.min(0.55, (z.until - s.tick) / 4 * 0.55)); ctx.fillStyle = 'rgba(' + SPELL_COL.skewer + ',' + a + ')'; ctx.fillRect(RX(z.x, 1) + 3, RY(r[0], n) + 3, cell - 6, cell * n - 6); });
    s.barr.forEach(b => { const left = b.until - s.tick; ctx.globalAlpha = left < 8 && Math.floor(t / 120) % 2 ? 0.45 : 1; outlined('barr', '#f1dfae', '#3a2410', CX(b.x), CY(b.y), cell * 0.98); ctx.globalAlpha = 1; });
    // ---- towers: just their shape, as big as the squares they cover, in their side's colour with an outline (no filled square)
    s.towers.forEach(w => {
      if (w.hp <= 0) { ruins(w); return; } const rx = RX(w.x0, w.w), ry = RY(w.y0, w.h), pw = w.w * cell, ph = w.h * cell, away = w.kind === 'fortress' && s.king[w.side].out, col = w.side === 'w' ? LIGHT : DARK, edge = w.side === 'w' ? DARK : LIGHT;
      const flash = towerHitAt[w.id] && t - towerHitAt[w.id] < 320 ? 1 - (t - towerHitAt[w.id]) / 320 : 0, sh = flash ? Math.sin(t / 22) * cell * 0.04 : 0, cx = rx + pw / 2 + sh, cy = ry + ph / 2 - cell * 0.12, sz = Math.min(pw, ph) * 0.96;
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(rx + pw / 2, ry + ph * 0.78, pw * 0.36, ph * 0.09, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = away ? 0.4 : 1; let ok = false; [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6], [-1.2, -1.2], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2]].forEach(o => { ok = iconDraw(w.kind, edge, cx + o[0], cy + o[1], sz) || ok; });
      if (!iconDraw(w.kind, col, cx, cy, sz)) text(GLYPH[w.kind], cx, cy, sz * 0.8, col, edge); ctx.globalAlpha = 1;
      if (flash) { ctx.strokeStyle = 'rgba(255,70,70,' + flash + ')'; ctx.lineWidth = 3; ctx.strokeRect(rx + 2, ry + 2, pw - 4, ph - 4); }
      if (away) text('King away', rx + pw / 2, ry + ph * 0.45, Math.max(9, cell * 0.3), '#fff', '#000');
      const bw = pw * 0.84, bh = Math.max(7, cell * 0.16), bx = rx + (pw - bw) / 2, by = ry + ph - bh - 2; hpBar(bx, by, bw, bh, w.hp, w.maxhp); text(w.hp + '/' + w.maxhp, rx + pw / 2, by - Math.max(7, cell * 0.14), Math.max(9, cell * 0.28), '#fff', '#000');
    });
    // ---- pieces
    s.units.forEach(u => {
      const b = before[u.id] || [u.x, u.y], x = b[0] + (u.x - b[0]) * f, y = b[1] + (u.y - b[1]) * f; let cx = CX(x), cy = CY(y); const r = cell * 0.42;
      const lg = shakeAt[u.id]; if (lg && t - lg.t0 < 240) { const k = (t - lg.t0) / 240, a = Math.sin(Math.PI * k) * cell * 0.3; cx += (me === 'w' ? lg.dx : -lg.dx) * a; cy += (me === 'w' ? -lg.dy : lg.dy) * a; }
      const ht = hitAt[u.id] && t - hitAt[u.id] < 280 ? 1 - (t - hitAt[u.id]) / 280 : 0; if (ht) cx += Math.sin(t / 18) * cell * 0.05 * ht;
      const pk = deployAt[u.id] && t - deployAt[u.id] < 280 ? (t - deployAt[u.id]) / 280 : 1, sc = pk < 1 ? 1 + 2.70158 * Math.pow(pk - 1, 3) + 1.70158 * Math.pow(pk - 1, 2) : 1;      // a little pop when it is placed
      ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
      badge(cx, cy, r, u.king ? kingCode(u.side) : u.t, u.side, u.king);
      if ((u.hasteUntil || 0) > s.tick) { ctx.save(); ctx.strokeStyle = 'rgba(110,235,120,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, cell * 0.47, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }   // hasted: a green ring
      if ((u.frozenUntil || 0) > s.tick) { const iw = cell * 0.92; ctx.fillStyle = 'rgba(150,215,255,.42)'; ctx.strokeStyle = 'rgba(230,248,255,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.rect(cx - iw / 2, cy - iw / 2, iw, iw); ctx.fill(); ctx.stroke();      // frozen: an ice block
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - iw * 0.32, cy - iw * 0.4); ctx.lineTo(cx - iw * 0.4, cy - iw * 0.1); ctx.moveTo(cx + iw * 0.1, cy - iw * 0.44); ctx.lineTo(cx + iw * 0.38, cy - iw * 0.2); ctx.moveTo(cx - iw * 0.1, cy + iw * 0.42); ctx.lineTo(cx + iw * 0.3, cy + iw * 0.18); ctx.stroke(); text('\u2744', cx + iw * 0.34, cy - iw * 0.36, cell * 0.3, '#e8f8ff', '#2a6a9a'); }
      if (ht) { ctx.globalAlpha = 0.85 * ht; iconDraw(u.t, '#ffffff', cx, cy, r * 2.4); ctx.globalAlpha = 1; }
      if (s.tick < u.arrive && u.arrive > u.dep) { const dp = Math.max(0, Math.min(1, ((s.tick + f) - u.dep) / (u.arrive - u.dep)));      // still arriving: a clock sweeps clear
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r * 1.08, -Math.PI / 2 + 2 * Math.PI * dp, Math.PI * 1.5); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r * 1.08, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * dp); ctx.stroke(); }
      ctx.restore();
      if (u.stance === 'hold' || u.stance === 'promote') text(u.stance === 'hold' ? 'H' : 'P', cx - r * 0.8, cy - r * 0.8, cell * 0.3, '#d33', '#fff');
      if (settings.cd) { const wait = u.ready - s.tick, frac = wait <= 0 ? 1 : 1 - wait / Math.max(u.cd, wait); ctx.fillStyle = '#000'; ctx.fillRect(cx - r, cy + r + 1, 2 * r, 3); ctx.fillStyle = '#fff'; ctx.fillRect(cx - r, cy + r + 1, 2 * r * frac, 3); }
      if (settings.hp && u.maxhp > 1) hpBar(cx - r, cy - r - 7, 2 * r, 6, u.hp, u.maxhp);
      if (u.fixed && u.expire != null && u.life) { const f = Math.max(0, Math.min(1, (u.expire - s.tick) / u.life)); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(cx - r, cy + r + 2, 2 * r, 4); ctx.fillStyle = f > 0.25 ? 'rgba(240,200,70,.95)' : 'rgba(255,90,60,.95)'; ctx.fillRect(cx - r, cy + r + 2, 2 * r * f, 4); }   // a building's remaining life
      if (u.recallAt) { ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(180,120,255,.95)'; ctx.lineWidth = 2; ctx.stroke(); }
      if (u.side === me && picked.has(u.id)) { ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    });
    // ---- orders: arrows for Move, lines and crosshairs for Focus, a marker at a Hold post
    {
      const arrow = (x0, y0, x1, y1, col, lw, dash) => {
        const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < cell * 0.6) return; const ux = dx / L, uy = dy / L, hs = cell * 0.3;
        ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; if (dash && ctx.setLineDash) ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.moveTo(x0 + ux * cell * 0.3, y0 + uy * cell * 0.3); ctx.lineTo(x1 - ux * hs * 0.5, y1 - uy * hs * 0.5); ctx.stroke(); if (ctx.setLineDash) ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * hs - uy * hs * 0.55, y1 - uy * hs + ux * hs * 0.55); ctx.lineTo(x1 - ux * hs + uy * hs * 0.55, y1 - uy * hs - ux * hs * 0.55); ctx.closePath(); ctx.fill(); ctx.restore();
      };
      const cross = (cx, cy, rr, col, lw) => { ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.moveTo(cx - rr * 1.35, cy); ctx.lineTo(cx - rr * 0.55, cy); ctx.moveTo(cx + rr * 0.55, cy); ctx.lineTo(cx + rr * 1.35, cy); ctx.moveTo(cx, cy - rr * 1.35); ctx.lineTo(cx, cy - rr * 0.55); ctx.moveTo(cx, cy + rr * 0.55); ctx.lineTo(cx, cy + rr * 1.35); ctx.stroke(); ctx.restore(); };
      const targeted = new Set(), nowOf = id => { const v = s.units.find(w => w.id === id); if (v) return { x: CX(v.x), y: CY(v.y) }; const w = s.towers.find(q => q.id === id); return w ? { x: RX(w.x0, w.w) + cell * w.w / 2, y: RY(w.y0, w.h) + cell * w.h / 2 } : null; };
      s.units.forEach(u => {
        if (u.side !== me || spec) return; const isSel = picked.has(u.id);
        if (u.go) arrow(CX(u.x), CY(u.y), CX(u.go.x), CY(u.go.y), isSel ? 'rgba(255,215,0,.95)' : 'rgba(255,215,0,.4)', isSel ? 3 : 2);
        if (u.king && u.goal && (u.goal.x !== u.x || u.goal.y !== u.y)) arrow(CX(u.x), CY(u.y), CX(u.goal.x), CY(u.goal.y), isSel ? 'rgba(255,215,0,.95)' : 'rgba(255,215,0,.4)', isSel ? 3 : 2);
        if (u.focus) u.focus.forEach(id => { targeted.add(id); const g = nowOf(id); if (g && isSel) { ctx.save(); ctx.strokeStyle = 'rgba(255,70,70,.6)'; ctx.lineWidth = 1.5; if (ctx.setLineDash) ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(CX(u.x), CY(u.y)); ctx.lineTo(g.x, g.y); ctx.stroke(); ctx.restore(); } });
        if (isSel && u.stance === 'hold' && u.post && (u.post.x !== u.x || u.post.y !== u.y)) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; if (ctx.setLineDash) ctx.setLineDash([3, 3]); ctx.strokeRect(X(u.post.x) + 4, Y(u.post.y) + 4, cell - 8, cell - 8); ctx.restore(); }
      });
      targeted.forEach(id => { const v = s.units.find(w => w.id === id); if (v) cross(CX(v.x), CY(v.y), cell * 0.5, 'rgba(255,60,60,.95)', 2); else { const w = s.towers.find(q => q.id === id); if (w) { ctx.strokeStyle = 'rgba(255,60,60,.95)'; ctx.lineWidth = 3; ctx.strokeRect(RX(w.x0, w.w) + 2, RY(w.y0, w.h) + 2, cell * w.w - 4, cell * w.h - 4); } } });
      s.units.forEach(u => {                                              // royal effects on pieces
        if (u.taunt) { ctx.save(); ctx.fillStyle = 'rgba(255,60,60,.95)'; ctx.font = 'bold ' + Math.round(cell * 0.42) + 'px sans-serif'; ctx.fillText('!', X(u.x) + cell * 0.72, Y(u.y) + cell * 0.34); ctx.restore(); }   // taunted: it must go for the King
        if (u.ward) { ctx.save(); ctx.strokeStyle = 'rgba(150,190,255,.95)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(CX(u.x), CY(u.y), cell * 0.52, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
        if (u.fx) { if (u.fx.shield > s.tick) { ctx.save(); ctx.strokeStyle = 'rgba(120,200,255,.95)'; ctx.lineWidth = 3; ctx.strokeRect(X(u.x) + 2, Y(u.y) + 2, cell - 4, cell - 4); ctx.restore(); }
          if (u.fx.last > s.tick) { ctx.save(); ctx.strokeStyle = 'rgba(255,60,60,.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(CX(u.x), CY(u.y), cell * 0.58, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
          if (u.fx.blood) { ctx.save(); ctx.fillStyle = 'rgba(255,90,60,.95)'; ctx.font = 'bold ' + Math.round(cell * 0.3) + 'px sans-serif'; ctx.fillText('+' + u.fx.blood, X(u.x) + cell * 0.05, Y(u.y) + cell * 0.3); ctx.restore(); } }
      });
      s.towers.forEach(w => { if (s.citadel && s.citadel[w.side] > s.tick) { ctx.save(); ctx.strokeStyle = 'rgba(120,200,255,.9)'; ctx.lineWidth = 4; ctx.strokeRect(RX(w.x0, w.w) + 1, RY(w.y0, w.h) + 1, cell * w.w - 2, cell * w.h - 2); ctx.restore(); } if (w.ward) { ctx.save(); ctx.strokeStyle = 'rgba(150,190,255,.95)'; ctx.lineWidth = 3; ctx.strokeRect(RX(w.x0, w.w) + 2, RY(w.y0, w.h) + 2, cell * w.w - 4, cell * w.h - 4); ctx.restore(); } });
      (s.meteors || []).forEach(m => { const a = 0.25 + 0.35 * (1 - Math.max(0, m.at - s.tick) / 6); ctx.fillStyle = 'rgba(255,100,40,' + a + ')'; ctx.fillRect(X(m.x - 1 < 0 ? 0 : m.x - 1) + 2, Y(m.y + 1) + 2, cell * 3 - 4, cell * 3 - 4); });   // a falling Meteor: its 3x3, getting redder
      if (playing && !spec && hover && arm === 'skill') {
        const R = myRoyalDef(), ab = R && R.skills.find(a => a.slot === armSlot), c = casterOf(s);
        if (ab && c) {
          if (ab.range) { ctx.fillStyle = 'rgba(255,200,0,.16)'; for (let dx = -ab.range; dx <= ab.range; dx++) for (let dy = -ab.range; dy <= ab.range; dy++) { const x = c.x + dx, y = c.y + dy; if (x >= 0 && x < K.W && y >= 0 && y < K.H) ctx.fillRect(X(x) + 1, Y(y) + 1, cell - 2, cell - 2); } }
          if (ab.target === 'square') { const area = ab.id === 'freeze' || ab.id === 'meteor'; ctx.strokeStyle = 'rgba(255,215,0,.95)'; ctx.lineWidth = 3; if (ab.id === 'barrline') ctx.strokeRect(X(Math.max(0, hover.x - 1)) + 2, Y(hover.y) + 2, cell * 3 - 4, cell - 4); else if (area) ctx.strokeRect(X(Math.max(0, hover.x - 1)) + 2, Y(hover.y + 1) + 2, cell * 3 - 4, cell * 3 - 4); else ctx.strokeRect(X(hover.x) + 2, Y(hover.y) + 2, cell - 4, cell - 4); }
          else { const f = ab.target === 'enemy' ? enemyPick(hover.x, hover.y) : friendPick(hover.x, hover.y, ab.towersOnly, ab.target === 'pieceOpt'); if (f) cross(CX(f.x), CY(f.y), cell * 0.5, ab.target === 'enemy' ? 'rgba(255,140,40,.98)' : 'rgba(120,255,140,.98)', 3); }
        }
      }
      if (playing && !spec && hover && sel < 0 && !kingMode && selIds().length) {
        if (arm === 'move') { picked.forEach(id => { const u = s.units.find(v => v.id === id); if (u) arrow(CX(u.x), CY(u.y), CX(hover.x), CY(hover.y), 'rgba(255,255,255,.75)', 2, true); }); ctx.strokeStyle = 'rgba(255,215,0,.95)'; ctx.lineWidth = 3; ctx.strokeRect(X(hover.x) + 2, Y(hover.y) + 2, cell - 4, cell - 4); }
        else if (arm === 'focus' || us_canFocus()) {
          if (arm === 'focus') { ctx.save(); ctx.strokeStyle = 'rgba(255,120,60,.7)'; ctx.lineWidth = 1.5; if (ctx.setLineDash) ctx.setLineDash([4, 3]); ctx.strokeRect(X(hover.x - 1 < 0 ? 0 : hover.x - 1) + 1, Y(hover.y + 1) + 1, cell * 3 - 2, cell * 3 - 2); ctx.restore(); }
          const f = foePick(hover.x, hover.y); if (f && !f.tower) cross(CX(f.x), CY(f.y), cell * (0.5 + 0.05 * Math.sin(t / 120)), arm === 'focus' ? 'rgba(255,140,40,.98)' : 'rgba(255,140,40,.55)', arm === 'focus' ? 3 : 2); else if (f && arm === 'focus') { ctx.strokeStyle = 'rgba(255,140,40,.98)'; ctx.lineWidth = 3; ctx.strokeRect(X(f.x) + 2, Y(f.y) + 2, cell - 4, cell - 4); }
        }
      }
    }
    // ---- spell areas, and the placement preview (a see-through copy of what you are about to put down)
    const stripOf = (side, y) => { const h = (Royale.SPELLS.skewer.len - 1) / 2; return [Math.max(0, y - h), Math.min(K.H - 1, y + h)]; };
    const strip = (x, side, y, col, lw) => { const r = stripOf(side, y), n = r[1] - r[0] + 1; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(RX(x, 1) + 2, RY(r[0], n) + 2, cell - 4, cell * n - 4); };
    const area = (cx, cy, rr, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; if (rr == null) ctx.strokeRect(RX(cx - 1, 3) + 2, RY(cy, 1) + 2, cell * 3 - 4, cell - 4); else ctx.strokeRect(RX(cx - rr, 2 * rr + 1) + 2, RY(cy - rr, 2 * rr + 1) + 2, cell * (2 * rr + 1) - 4, cell * (2 * rr + 1) - 4); };
    s.spells.forEach(p => { const sp = Royale.SPELLS[p.card]; if (p.card === 'skewer') strip(p.x, p.side, p.y, 'rgba(' + SPELL_COL.skewer + ',.95)', 3); else area(p.x, p.y, p.card === 'barr' ? null : sp.r, 'rgba(' + SPELL_COL[p.card] + ',.95)', 3); spellIcon(p.card, p.x, p.y, 0.6 + 0.3 * Math.sin(t / 90)); });
    if (playing && !spec && hover) {
      if (info && info.kind === 'spell' && card === 'skewer') { strip(hover.x, me, hover.y, 'rgba(' + SPELL_COL.skewer + ',.9)', 2); if (!dragging) spellIcon(card, hover.x, hover.y); }
      else if (info && info.kind === 'spell') { area(hover.x, hover.y, card === 'barr' ? null : info.r, 'rgba(' + SPELL_COL[card] + ',.9)', 2); if (!dragging) spellIcon(card, hover.x, hover.y); }
      else if (info || kingMode) {
        const ok = kingMode ? !sim.can(me, { type: 'kingOut', x: hover.x, y: hover.y }) : !sim.can(me, { type: 'deploy', slot: sel, x: hover.x, y: hover.y }), waiting = ok && !kingMode && !!sim.check(me, sel, hover.x, hover.y), col = ok ? (waiting ? 'rgba(255,160,50,.95)' : 'rgba(90,255,90,.95)') : 'rgba(255,80,80,.95)';
        if (!kingMode && info.kind === 'piece' && Royale.DEFS[card] && Royale.DEFS[card].fixed) { const FD = Royale.DEFS[card]; ctx.fillStyle = 'rgba(255,80,60,.13)'; for (let dy = -FD.range; dy <= FD.range; dy++) for (let dx = -FD.range; dx <= FD.range; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = hover.x + dx, y = hover.y + dy; if (d >= (FD.minRange || 0) && d <= FD.range && d > 0 && x >= 0 && x < K.W && y >= 0 && y < K.H) ctx.fillRect(X(x) + 1, Y(y) + 1, cell - 2, cell - 2); } }   // its range, so you can see what it will cover
        const spots = []; if (!kingMode && info.kind === 'phalanx') { const c0 = sim.phalanxX(me, hover.x, hover.y) ?? sim.phalanxX(me, hover.x, hover.y, true), cc = c0 == null ? hover.x : c0; [-1, 0, 1].forEach(d => spots.push([cc + d, hover.y])); } else spots.push([hover.x, hover.y]);
        spots.forEach(p => { if (!dragging) { ctx.globalAlpha = 0.6; badge(CX(p[0]), CY(p[1]), cell * 0.42, kingMode ? kingCode(me) : (info.kind === 'phalanx' ? (info.piece || 'p') : card), me, kingMode); ctx.globalAlpha = 1; } ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.strokeRect(X(p[0]) + 2, Y(p[1]) + 2, cell - 4, cell - 4); if (!ok) { ctx.beginPath(); ctx.moveTo(X(p[0]) + cell * 0.25, Y(p[1]) + cell * 0.25); ctx.lineTo(X(p[0]) + cell * 0.75, Y(p[1]) + cell * 0.75); ctx.moveTo(X(p[0]) + cell * 0.75, Y(p[1]) + cell * 0.25); ctx.lineTo(X(p[0]) + cell * 0.25, Y(p[1]) + cell * 0.75); ctx.stroke(); } });
      }
    }
    (s.premoves || []).forEach(p => {                                       // your placements waiting for a free square: orange, with a countdown ring (like a premove in chess)
      if (p.side !== me) return; const isPh = Royale.CARDS[p.card] && Royale.CARDS[p.card].kind === 'phalanx', c0 = isPh ? (sim.phalanxX(me, p.x, p.y, true) ?? p.x) : p.x, xs = isPh ? [-1, 0, 1].map(d => c0 + d) : [p.x], frac = Math.max(0, Math.min(1, (p.until - s.tick) / K.PREMOVE_TICKS));
      xs.forEach(x => { ctx.fillStyle = 'rgba(255,150,40,.38)'; ctx.fillRect(X(x), Y(p.y), cell, cell); ctx.strokeStyle = 'rgba(255,170,60,.95)'; ctx.lineWidth = 3; ctx.strokeRect(X(x) + 2, Y(p.y) + 2, cell - 4, cell - 4); ctx.globalAlpha = 0.55; badge(CX(x), CY(p.y), cell * 0.42, p.card === 'ph' ? 'p' : p.card, me, false); ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(CX(x), CY(p.y), cell * 0.46, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * frac); ctx.stroke(); });
    });
    if (drag && (drag.x0 !== drag.x1 || drag.y0 !== drag.y1)) { const x0 = Math.min(drag.x0, drag.x1), x1 = Math.max(drag.x0, drag.x1), y0 = Math.min(drag.y0, drag.y1), y1 = Math.max(drag.y0, drag.y1); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2; ctx.strokeRect(RX(x0, x1 - x0 + 1), RY(y0, y1 - y0 + 1), cell * (x1 - x0 + 1), cell * (y1 - y0 + 1)); }
    // ---- effects: slashes and shots show who is hitting whom (gold = your side, red = theirs)
    fx = fx.filter(e => t - e.t0 < FX_MS[e.k]);
    fx.forEach(e => {
      const k = (t - e.t0) / FX_MS[e.k]; if (k < 0) return;
      if (e.k === 'flashscreen') { ctx.fillStyle = 'rgba(255,255,255,' + (0.55 * (1 - k)) + ')'; ctx.fillRect(0, 0, K.W * cell, K.H * cell); return; }
      if (e.k === 'num') { const nx = CX(e.x), ny = Y(e.y) + cell * 0.2 - k * cell * 0.7; ctx.globalAlpha = 1 - k; text(e.text, nx, ny, cell * 0.5, e.mine ? '#ff6b6b' : '#fff', '#000'); ctx.globalAlpha = 1; return; }
      if (e.k === 'slash') {
        const ax = CX(e.from[0]), ay = CY(e.from[1]), bx = CX(e.to[0]), by = CY(e.to[1]), p = Math.min(1, k * 2.4), ex = ax + (bx - ax) * p, ey = ay + (by - ay) * p;
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = 'rgba(' + e.col + ',1)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, cell * 0.16 * (1 - k)); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey); ctx.stroke();
        const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1, ux = nx / nl * cell * 0.22, uy = ny / nl * cell * 0.22, dx = (bx - ax) / (nl) * cell * 0.1, dy = (by - ay) / nl * cell * 0.1;
        ctx.lineWidth = Math.max(2, cell * 0.07); [-1, 0, 1].forEach(m => { ctx.beginPath(); ctx.moveTo(bx + ux * m - ux * 0.9 - dx, by + uy * m - uy * 0.9 - dy); ctx.lineTo(bx + ux * m + ux * 0.9 + dx, by + uy * m + uy * 0.9 + dy); ctx.stroke(); });
        ctx.lineCap = 'butt'; ctx.globalAlpha = 1; return;
      }
      if (e.k === 'shot') {
        const ax = CX(e.from[0]), ay = CY(e.from[1]), bx = CX(e.to[0]), by = CY(e.to[1]), p = Math.min(1, k / 0.7), px = ax + (bx - ax) * p, py = ay + (by - ay) * p, tp = Math.max(0, p - 0.25), qx = ax + (bx - ax) * tp, qy = ay + (by - ay) * tp;
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; ctx.strokeStyle = 'rgba(' + e.col + ',.9)'; ctx.lineWidth = cell * 0.1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke(); ctx.lineCap = 'butt';
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, cell * 0.11, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(' + e.col + ',1)'; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1; return;
      }
      if (e.k === 'promo') {
        const cx = CX(e.x), cy = CY(e.y); ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3; [0, 0.25].forEach(d => { const kk = Math.max(0, k - d) / (1 - d); ctx.beginPath(); ctx.arc(cx, cy, cell * (0.4 + 1.1 * kk), 0, Math.PI * 2); ctx.stroke(); });
        ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#7a5a00'; ctx.lineWidth = 2; const ay = cy - cell * 0.15 - k * cell * 0.45, aw = cell * 0.26; ctx.beginPath(); ctx.moveTo(cx, ay - aw); ctx.lineTo(cx + aw, ay + aw * 0.7); ctx.lineTo(cx + aw * 0.35, ay + aw * 0.7); ctx.lineTo(cx + aw * 0.35, ay + aw * 1.6); ctx.lineTo(cx - aw * 0.35, ay + aw * 1.6); ctx.lineTo(cx - aw * 0.35, ay + aw * 0.7); ctx.lineTo(cx - aw, ay + aw * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 6; i++) { const an = i * Math.PI / 3 + k * 2, rr = cell * (0.5 + 0.9 * k); ctx.beginPath(); ctx.arc(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr, cell * 0.06 * (1 - k), 0, Math.PI * 2); ctx.fillStyle = '#fff3b0'; ctx.fill(); } ctx.globalAlpha = 1; return;
      }
      if (e.k === 'freeze') { const cx = CX(e.x), cy = CY(e.y), R = cell * (0.6 + 2.0 * k); ctx.globalAlpha = 1 - k; ctx.strokeStyle = 'rgba(160,225,255,1)'; ctx.fillStyle = 'rgba(150,215,255,' + (0.25 * (1 - k)) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * R * 0.4, cy + Math.sin(an) * R * 0.4); ctx.lineTo(cx + Math.cos(an) * R * 0.95, cy + Math.sin(an) * R * 0.95); ctx.stroke(); } text('\u2744', cx, cy, cell * (0.8 + k * 0.5), '#e8f8ff', '#2a6a9a'); ctx.globalAlpha = 1; return; }
      if (e.k === 'boom') { const cx = CX(e.x), cy = CY(e.y); ctx.globalAlpha = 1 - k; ctx.fillStyle = 'rgba(255,170,60,' + (0.5 * (1 - k)) + ')'; ctx.beginPath(); ctx.arc(cx, cy, cell * (0.6 + 2.2 * k), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, cell * (0.4 + 2.8 * k), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; return; }
      const cx = CX(e.x), cy = CY(e.y); ctx.beginPath(); ctx.arc(cx, cy, cell * (e.spell ? 0.8 + 1.4 * k : e.small ? 0.2 + 0.35 * k : 0.3 + 0.55 * k), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(' + (e.spell ? SPELL_COL[e.spell] : e.col || '255,220,80') + ',' + (1 - k) + ')'; ctx.lineWidth = 3; ctx.stroke();
      if (e.kill) { ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k) + ')'; ctx.lineWidth = 2; for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4, r0 = cell * (0.25 + 0.4 * k), r1 = r0 + cell * 0.22; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); ctx.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); ctx.stroke(); } }
    });
  }
  function open() { if (!root) build(); visible = true; updateProfile(); if (typeof Hub !== 'undefined' && Hub.setCurrent) Hub.setCurrent('royale'); syncRoot(); menu(); }
  function close() { stopLoop(); leaveNet(); closeOverlay(true); chat = []; mode = 'menu'; me = 'w'; low = false; visible = false; if (root) syncRoot(); if (typeof Hub !== 'undefined' && Hub.setCurrent) Hub.setCurrent('classic'); }
  if (typeof Hub !== 'undefined' && Hub.register) Hub.register({ id: 'royale', tag: 'Beta: bot or friend', start: open, stop: close });
  function autoJoin() {                                                 // a link like ?royale=abcde opens the screen and joins that room
    try { const m = /[?&]royale=([a-z0-9]{4,20})/i.exec(location.search), w = /[?&]watch=([a-z0-9]{4,20})/i.exec(location.search); if (m) { open(); joinRoom(m[1], false); } else if (w) { open(); joinRoom(w[1], true); } } catch (e) { /* no location: not a browser */ }
  }
  if (typeof document !== 'undefined' && typeof location !== 'undefined' && document.readyState) setTimeout(autoJoin, 0);
  return { open, close, quit, _: { get sim() { return sim; }, get mode() { return mode; }, get msg() { return msgEl.textContent; }, get panelOpen() { return panel.className.indexOf('hidden') < 0; }, get rootOpen() { return visible; }, get cell() { return cell; }, get me() { return me; }, get netRole() { return netRole; }, get canvas() { return canvas; }, get panelEl() { return panel; }, get overlayEl() { return overlay; }, get overlayOn() { return overlayOn; }, get paused() { return paused; }, get ghost() { return dragGhost; }, get hand() { return hand; },
    get picked() { return Array.from(picked); }, get deck() { return deck.slice(); }, get kingMode() { return kingMode; }, get sel() { return sel; }, get selText() { return selInfo.textContent; }, get kingText() { return kingBtn.textContent; }, get info() { return infoEl.textContent; }, get settings() { return settings; }, get lowFlag() { return low; }, get stats() { return stats; }, get names() { return names; }, get chat() { return chat.slice(); }, get specN() { return specN; }, get spec() { return spec; }, get opp() { return oppEl.textContent; }, get chatShown() { return chatWrap.style.display !== 'none'; }, get panelText() { return panelBody.textContent || ''; }, get hover() { return hover; }, get fx() { return fx.slice(); },
    get root() { return root; }, start: startBot, startBot, hostMatch, joinRoom, tick, render, pick, menu, sendEmote, showEmote, deckDrop, deckDown, askRematch, finishMatch, setEndDelay: n => { endDelay = n; }, get ending() { return ending; }, openProfile, get profile() { return prof(); }, settingsPanel: openOptions, openOptions, closeOverlay, helpPanel: openGuide, openGuide, closeDrawer, deckPanel, friendsPanel: playPanel, playPanel, quit, togglePause, cellAt, get game() { return game; }, get skillBox() { return skillBox; }, get skillBtns() { return skillBtns; }, cardFacts, pattern, iconSvg, useSkill, skillClick, enemyPick, friendPick, pickRoyal, myRoyal, get armSlot() { return armSlot; }, key: onKey, bindingOf, actionFor, setBinding, KEY_ACTIONS, startRebind: id => { rebinding = id; }, get rebinding() { return rebinding; }, selectAll, sendOrder, armMode, sendMove, sendFocus, foePick, focusFromHover, setDeploy, clearSel, get arm() { return arm; }, sendPromoteTo, kingButton, onNetMsg, cleanCmd, sendChat, cardDown, cardMove, cardUp, setLevel: l => { level = l; }, setDeck: d => { decks = decks.filter(x => x.id !== '_test'); decks.push({ id: '_test', name: 'Test deck', cards: d.slice() }); activeDeck = '_test'; syncDeck(); }, setSetting: (k, v) => { settings[k] = v; }, setGame: (k, v) => { game[k] = v; }, get game() { return game; }, get drawerOn() { return drawerOn; }, get decks() { return decks.slice(); }, get activeDeck() { return activeDeck; }, get pfps() { return pfps; }, get palette() { return boardColors(); }, newDeck, renameDeck, deleteDeck, toggleDeck, optionsBox, gameOptionsText: GAME_TEXT, userOptionsText: SETTING_TEXT } };
})();
