/* Chess Royale: real-time simulation. PURE (no DOM, no Math.random, no Date), so it runs headless in tests and replays exactly.
   Design: ROYALE_SPEC.md. This file is step R1: board, Material, deck/hand, deploy with delay, Health/Damage/Initiative combat,
   towers as targets with HP, all six piece behaviours (Pawn slow mode, Knight Charge, Bishop Weave, Rook Siege, Queen Hunter, Camel Flanker), Fortress/Bastion fire, win by Fortress / timeout, a bot.
   NOT here yet: King, orders, promotion, spells, Phalanx.

   Time: one tick = TICK_MS (250 ms). Every duration is a whole number of ticks, so all actions land on a quarter-second beat.
   Sides: 'w' starts at y = 0 and moves toward +y; 'b' is the mirror and moves toward -y. x runs 0..10, y runs 0..18 (spec ranks/files are 1-based).
   Each side owns y 0..8 (b: 10..18); the river is y = 9 and is only walkable on the bridge files.
   A unit acts when tick >= unit.ready. After an action ready = tick + cooldown. A behaviour that returns false "waits" (no cooldown spent).
   Same-tick order: higher Initiative, then lower cooldown, then older deploy order. */
const Royale = (() => {
  const K0 = {
    W: 11, H: 19, RIVER_Y: 9, BRIDGE_X: [2, 3, 7, 8],
    TICK_MS: 250, REGULAR: 720, OVERTIME: 240, DOUBLE_FROM: 480,            // 3:00 + 1:00 overtime; double Material from 2:00
    MAT_START: 5, MAT_MAX: 10, MAT_PTS: 22, REGEN: 2, REGEN2: 4,           // 22 points = 1 Material; +2/tick = 1 per 2.75 s
    MAT_RATE: [[0, 2], [240, 3], [480, 4], [720, 6]],                       // [from tick, points per tick]: x1 until 1:00, x1.5 until 2:00, x2 in the last minute, x3 in overtime (like Clash)
    HAND: 4, FORTRESS_HP: 30, BASTION_HP: 20,                                // bot matches at 12/6 lasted ~65 s median, at 24/12 ~120 s (regulation is 180 s)
    PAWN_MOVE_MODE: 'slow',                                                 // only 'slow' exists so far
    PAWN_FRONT_BLOCKS_ATTACK: 'enemy',                                      // 'enemy' | 'any'
    TOWERS_FIRE: true, FORTRESS_DMG: 3, FORTRESS_CD: 12, BASTION_DMG: 2, BASTION_CD: 8, TOWER_RANGE: 3,   // tower fire: Fortress every 3 s, Bastion every 4 s, damage 2, reach 3 squares (= the longest piece reach, so nothing can out-range a tower)
    SLIDE_REACH: 3, STEP: { b: 2, r: 2, q: 2, k: 1, '\u03bd': 2 },                             // sliders attack up to 3 squares away but travel 2 per action (pacing assumption, tune)
    ORDER_COOLDOWN: 8,                                                      // per-piece wait between orders (2 s); 0 disables
    PROMO_FALLBACK: true, PROMO_HEALTH_FRAC: 1,                             // a pawn whose chosen piece is taken falls back to the best available; promoted pieces start at full Health
    POWERED_ROYALS: false, KING_DELAY: 4, KING_RECALL: 6, KING_COOLDOWN: 40, FORWARD_ROWS: 3,
    KING_HP: 20, KING_OUT_LOCK: 20, KING_LOW: 0.3, KING_REGEN: 1, KING_REGEN_CD: 4, KING_REGEN_IDLE: 12,   // King: own Health (shared with the Fortress only while he is home); cannot be recalled for 5 s after going out unless his Health is low (30%); at home he heals KING_REGEN every 1 s once the Fortress has not been hit for 3 s (KING_REGEN 0 = no healing)
    FORTRESS_RANGE: 4, FORTRESS_RANGE_Y: 3, KING_LOW_CD: 40, PREMOVE_TICKS: 12, BARR_GRACE: 4,   // a deploy onto an occupied square waits up to 3 s (a 'premove'); a Barricade square blocked by a piece waits 1 s
                                                        // the Fortress reaches 4 squares (all the way to the board edge files); Bastions keep TOWER_RANGE      // King: lands after 1 s, recall channel 1.5 s, 10 s before he can go out again; a lost Bastion opens 3 ranks past the river
    REACH: { k: 1, '\u03bd': 2 }, KNIGHT_MEMORY: 2                                                        // a knight will not return to the last N squares it left
  };
  // cd / delay in ticks (x 0.25 s). The five classic pieces all use a 1.0 s cooldown for now (user's call); later/custom pieces get their own intervals. Camel code = the existing Camel piece code (so skins and names carry over).
  const CAMEL = '\u03b3', BER = '\u03c1', WAZ = '\u03c8', ALF = '\u03be', NIT = '\u03bd', CANNON = '\u03c0', MORTAR = '\u03c5';   // Camel / Berolina Pawn / Wazir / Alfil: the codes the other modes already use (so their icons carry over)
  const isPawnT = t => t === 'p' || t === BER;                         // pawn-likes: march forward, cannot turn back, promote on the last rank
  const DEFS = {
    p:     { name: 'Pawn',   cost: 1, hp: 1, dmg: 1, cd: 4, init: 1, delay: 1 },
    n:     { name: 'Knight', cost: 3, hp: 2, dmg: 2, cd: 4, init: 3, delay: 3 },
    b:     { name: 'Bishop', cost: 3, hp: 3, dmg: 2, cd: 4, init: 4, delay: 4 },
    r:     { name: 'Rook',   cost: 4, hp: 4, dmg: 3, cd: 4, init: 2, delay: 5 },
    q:     { name: 'Queen',  cost: 7, hp: 5, dmg: 4, cd: 4, init: 4, delay: 6 },
    [CAMEL]: { name: 'Camel', cost: 4, hp: 3, dmg: 2, cd: 4, init: 5, delay: 2 },
    [BER]: { name: 'Berolina Pawn', cost: 1, hp: 1, dmg: 1, cd: 4, init: 1, delay: 1 },                       // the easy pawn variant: steps diagonally, hits straight ahead
    [WAZ]: { name: 'Wazir', cost: 5, hp: 8, dmg: 4, cd: 4, cdMove: 4, cdAtk: 8, init: 2, delay: 6 },        // slow tank: moves every 1 s, attacks every 2 s (the first piece with two intervals)
    [ALF]: { name: 'Alfil', cost: 2, hp: 2, dmg: 2, cd: 4, init: 5, delay: 3, evade: true },                  // tower raider: leaps exactly 2 diagonally, ignores pieces; dodges one tower shot every 5 s
    [CANNON]: { name: 'Cannon', cost: 4, hp: 4, dmg: 2, cd: 16, init: 3, delay: 4, fixed: true, range: 3, minRange: 0, life: 48, goal: 'pieces' },   // building: never moves, shoots pieces within 4 squares every 1.5 s, expires after 30 s
    [MORTAR]: { name: 'Mortar', cost: 5, hp: 3, dmg: 2, cd: 28, init: 3, delay: 6, fixed: true, range: 6, minRange: 2, life: 48, goal: 'siege' },     // building: shells towers (then pieces) 2 to 6 squares away every 3 s, expires after 25 s
    [NIT]: { name: 'Nightrider', cost: 5, hp: 2, dmg: 2, cd: 6, init: 5, delay: 3 }                          // tower-shy hunter: repeats the knight jump along a line, hunts pieces, never enters tower range
  };
  // ---- Royals: a deck's King can be a character with 1 passive, 3 abilities and an ultimate (cooldowns in ticks; 4 ticks = 1 s). They only matter when the match rule POWERED_ROYALS is on;
  // with it off every royal plays as the plain Sovereign (normal King, no powers). `where`: 'out' = the King must be out of his Fortress; 'either' = also from the Fortress (at home the caster stands at its centre).
  const ROYALS = {
    sovereign: { name: 'Sovereign', passive: 'The normal King: no powers.', skills: [] },
    warlord: { name: 'Warlord', passive: 'Bloodlust: +1 Damage for each kill, up to +3, fading 8 s after the last kill.', skills: [
      { id: 'leap', name: 'Leap Strike', slot: 1, cd: 56, start: 32, where: 'out', target: 'square', range: 3, text: 'Leap up to 3 squares, then hit every enemy piece next to the landing square.' },
      { id: 'rally', name: 'Rally Cry', slot: 2, cd: 80, start: 32, where: 'out', target: 'none', range: 3, text: 'Friendly pieces within 3 squares act at once.' },
      { id: 'shield', name: 'Shield Wall', slot: 3, cd: 72, start: 32, where: 'out', target: 'none', text: 'Takes half damage for 4 s.' },
      { id: 'laststand', name: 'Last Stand', slot: 4, cd: 300, start: 160, where: 'out', target: 'none', ult: true, text: 'For 6 s he cannot drop below 1 Health, hits for +2, and every hit strikes all adjacent enemy pieces.' }] },
    cleric: { name: 'Cleric', passive: 'Mending Aura: every 3 s heals 1 Health to friendly pieces within 2 squares of him (at home: around the Fortress, and the Fortress itself every 6 s).', skills: [
      { id: 'mend', name: 'Mend', slot: 1, cd: 80, start: 32, where: 'either', target: 'friend', range: 5, heal: 3, towerHeal: 2, text: 'Heal a friendly piece within 5 squares by 3 (a tower by 2). A target already at full Health gains 1 extra Health, once ever.' },
      { id: 'bless', name: 'Blessing', slot: 2, cd: 80, start: 32, where: 'either', target: 'none', range: 2, text: 'Friendly pieces within 2 squares act 1.5x as often for 4 s.' },
      { id: 'ward', name: 'Ward', slot: 3, cd: 120, start: 48, where: 'either', target: 'friend', range: 5, text: 'The next hit a friendly piece or tower within 5 squares takes is cancelled.' },
      { id: 'pulse', name: 'Sanctuary Pulse', slot: 4, cd: 360, start: 200, where: 'either', target: 'none', ult: true, heal: 2, text: 'Heal every friendly piece and tower on the board by 2. Anything at full Health gains 1 extra Health, once ever.' }] },
    warden: { name: 'Warden', passive: 'Garrison Drill: the Fortress garrison fires 25% faster (it works with the King at home).', skills: [
      { id: 'barrline', name: 'Barricade Line', slot: 1, cd: 96, start: 32, where: 'either', target: 'square', range: 4, life: 32, text: 'Raise 3 Barricades in a row (for 8 s) within 4 squares. A piece standing on a square delays its Barricade by up to 1 s.' },
      { id: 'repair', name: 'Repair', slot: 2, cd: 120, start: 48, where: 'either', target: 'friend', towersOnly: true, range: 5, heal: 2, text: 'Heal a friendly tower within 5 squares by 2. A tower already at full Health gains 1 extra Health, once ever.' },
      { id: 'taunt', name: 'Taunt', slot: 3, cd: 64, start: 32, where: 'either', target: 'pieceOpt', range: 5, pull: 3, leash: 5, dur: 12, text: 'Pick a friendly piece (or, with nothing picked, the King when he is out): enemy pieces within 3 squares of it must go for it for 3 s, and it takes half damage meanwhile. Taunted pieces let go if it gets more than 5 squares away. Buildings and Alfils ignore it.' },
      { id: 'citadel', name: 'Citadel', slot: 4, cd: 320, start: 160, where: 'either', target: 'none', ult: true, dur: 32, text: 'For 8 s your towers take 60% less damage.' }] },
    mage: { name: 'Mage', passive: 'Foresight: your spells that arrive in 0.75 s or less land instantly; slower ones arrive twice as fast. Wherever he is.', skills: [
      { id: 'bolt', name: 'Bolt', slot: 1, cd: 40, start: 24, where: 'out', target: 'enemy', range: 6, dmg: 4, text: 'A 4-damage bolt at an enemy piece within 6 squares. It never misses: hover an enemy and press the key, or click near it.' },
      { id: 'blink', name: 'Blink', slot: 2, cd: 56, start: 32, where: 'out', target: 'square', range: 4, text: 'Teleport up to 4 squares.' },
      { id: 'freeze', name: 'Freeze Field', slot: 3, cd: 88, start: 40, where: 'out', target: 'square', range: 5, freeze: 8, text: 'Freeze enemy pieces in a 3x3 area within 5 squares for 2 s.' },
      { id: 'meteor', name: 'Meteor', slot: 4, cd: 320, start: 160, where: 'out', target: 'square', range: 8, delay: 6, dmg: 6, towerDmg: 3, ult: true, text: 'After 1.5 s a 3x3 area within 8 squares is struck: 6 damage to enemy pieces, 3 to towers.' }] }
  };
  const ROYAL_IDS = Object.keys(ROYALS);
  const TUNE = { auraEvery: 12, auraFortress: 1, auraPieces: 1, drill: 0.75 };   // royal numbers kept in one place so balance runs can change them
  const foresightDelay = d => (d <= 3 ? 0 : Math.floor(d / 2));          // the Mage's passive: a spell that arrives in 0.75 s (3 ticks) or less is instant, a slower one arrives twice as fast
  const KING = { name: 'King', hp: 20, dmg: 3, cd: 4, init: 3, delay: 4 };     // the royal: not a card; hp is mirrored from the Fortress pool
  // spells: r = Chebyshev radius of the area (1 = 3x3, 2 = 5x5), delay = cast delay in ticks
  const SPELLS = {
    skewer: { name: 'Skewer', cost: 3, delay: 2, len: 7, linger: 4, dmg: 2 }, sanct: { name: 'Sanctuary', cost: 3, r: 1, delay: 2, heal: 2 },
    haste: { name: 'Haste', cost: 3, r: 2, delay: 2, dur: 24 }, surge: { name: 'Surge', cost: 2, r: 1, delay: 2 }, stampede: { name: 'Stampede', cost: 4, r: 2, delay: 2 },
    zug: { name: 'Zugzwang', cost: 3, r: 1, delay: 2, freeze: 10 }, barr: { name: 'Barricade', cost: 2, delay: 2, life: 32 }
  };
  const CARDS = {};
  Object.keys(DEFS).forEach(k => { CARDS[k] = Object.assign({ kind: 'piece' }, DEFS[k]); });
  CARDS.ph = { kind: 'phalanx', piece: 'p', name: 'Phalanx', cost: 2, delay: 2 };
  CARDS.phb = { kind: 'phalanx', piece: BER, name: 'Berolina Phalanx', cost: 2, delay: 2 };
  Object.keys(SPELLS).forEach(k => { CARDS[k] = Object.assign({ kind: 'spell' }, SPELLS[k]); });
  const CARD_IDS = ['p', 'n', 'b', 'r', 'q', CAMEL, BER, ALF, WAZ, NIT, CANNON, MORTAR, 'ph', 'phb', 'surge', 'stampede', 'haste', 'skewer', 'sanct', 'zug', 'barr'];
  const DEFAULT_DECK = ['p', 'n', 'b', 'r', 'q', CAMEL, 'ph', 'surge'];
  const ORDERS = { p: ['attack', 'hold', 'promote'], [BER]: ['attack', 'hold', 'promote'], [ALF]: ['attack', 'hold'], [WAZ]: ['attack', 'hold'], [NIT]: ['attack', 'hold'], b: ['attack', 'hold'], q: ['attack', 'hold'], r: ['attack', 'hold'] };   // stances: Attack / Hold (the Rook may only Hold); Promote is a pawn-only directive. n and the Camel are locked to their doctrine
  const MOVE_TYPES = ['r'], FOCUS_TYPES = ['p', BER, 'b', 'q', ALF, WAZ, NIT];   // pieces that take Move (the Rook, plus the King always) and Focus. Pawn, Bishop, Queen, Knight and Camel ignore Move: the game is about their autonomy
  const GO_TICKS = 32;                                                 // a Move directive gives up after 8 s
  const initOrder = (a, b) => b.init - a.init || a.cd - b.cd || a.born - b.born;
  const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const shuffle = (arr, r) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  const other = s => (s === 'w' ? 'b' : 'w');
  const fwd = s => (s === 'w' ? 1 : -1);

  function create(opts = {}) {
    const K = Object.assign({}, K0, opts.cfg || {});
    const seed = opts.seed == null ? 1 : opts.seed, doShuffle = opts.shuffle !== false;
    const royals = { w: (opts.royals && ROYALS[opts.royals.w]) ? opts.royals.w : 'sovereign', b: (opts.royals && ROYALS[opts.royals.b]) ? opts.royals.b : 'sovereign' };
    const decks = { w: (opts.decks && opts.decks.w || DEFAULT_DECK).slice(), b: (opts.decks && opts.decks.b || DEFAULT_DECK).slice() };
    ['w', 'b'].forEach(s => { if (decks[s].length < K.HAND + 1) throw new Error('deck needs at least ' + (K.HAND + 1) + ' cards'); decks[s].forEach(c => { if (!CARDS[c]) throw new Error('unknown card ' + c); }); });

    function newKing() { return { out: false, cd: 0, hp: K.KING_HP, dead: false, lock: 0, hurt: -999, lowCd: 0 }; }
    const st = { tick: 0, zones: [], meteors: [], citadel: { w: 0, b: 0 }, royal: { w: royals.w, b: royals.b }, skillReady: { w: [], b: [] }, deployStance: { w: 'attack', b: 'attack' }, barrWait: [], premoves: [], units: [], towers: [], mat: { w: K.MAT_START * K.MAT_PTS, b: K.MAT_START * K.MAT_PTS }, hands: {}, over: false, winner: null, reason: '', sudden: false, spells: [], barr: [], king: { w: newKing(), b: newKing() } };
    let nextId = 1, nextBorn = 1, pending = [], events = [];
    ['w', 'b'].forEach(sd => ROYALS[royals[sd]].skills.forEach(a => { st.skillReady[sd][a.slot - 1] = a.start; }));
    const log = [];
    ['w', 'b'].forEach((s, i) => { const order = doShuffle ? shuffle(decks[s].slice(), rng(seed * 2 + i + 1)) : decks[s].slice(); st.hands[s] = { hand: order.slice(0, K.HAND), queue: order.slice(K.HAND) }; });

    // ---- towers: Fortress 3x3 at the back, two Bastions 2x2 on the bridge files (mirrored for 'b')
    const mkTower = (side, kind, x0, y0, w, h, hp) => st.towers.push({ id: 'T' + (st.towers.length + 1), side, kind, x0, y0, w, h, hp, maxhp: hp, ready: 0 });   // towers shoot the moment something is in range, then wait their cooldown
    mkTower('w', 'fortress', 4, 0, 3, 3, K.FORTRESS_HP); mkTower('w', 'bastion', 2, 5, 2, 2, K.BASTION_HP); mkTower('w', 'bastion', 7, 5, 2, 2, K.BASTION_HP);
    mkTower('b', 'fortress', 4, K.H - 3, 3, 3, K.FORTRESS_HP); mkTower('b', 'bastion', 2, K.H - 7, 2, 2, K.BASTION_HP); mkTower('b', 'bastion', 7, K.H - 7, 2, 2, K.BASTION_HP);

    // ---- board helpers
    const inB = (x, y) => x >= 0 && x < K.W && y >= 0 && y < K.H;
    const isBridge = x => K.BRIDGE_X.includes(x);
    const bridgeDist = x => Math.min.apply(null, K.BRIDGE_X.map(b => Math.abs(b - x)));
    const unitAt = (x, y) => st.units.find(u => u.x === x && u.y === y) || null;
    const towerAt = (x, y) => st.towers.find(t => t.hp > 0 && x >= t.x0 && x < t.x0 + t.w && y >= t.y0 && y < t.y0 + t.h) || null;
    const barrAt = (x, y) => st.barr.find(b => b.x === x && b.y === y) || null;
    const walkable = (x, y) => inB(x, y) && !towerAt(x, y) && !barrAt(x, y) && (y !== K.RIVER_Y || isBridge(x));
    const canStand = (x, y) => walkable(x, y) && !unitAt(x, y);
    const fortressOf = s => st.towers.find(t => t.side === s && t.kind === 'fortress');
    const distSq = (x, y, t) => { const dx = Math.max(t.x0 - x, 0, x - (t.x0 + t.w - 1)), dy = Math.max(t.y0 - y, 0, y - (t.y0 + t.h - 1)); return dx * dx + dy * dy; };
    const inZone = (s, y) => (s === 'w' ? y <= K.RIVER_Y - 1 : y >= K.RIVER_Y + 1);
    // Clash-style forward deploy: once an enemy Bastion in a lane is down you may also deploy FORWARD_ROWS ranks past the river on that side (files 1-5 left, 7-11 right)
    function fwdZone(side, x, y) {
      if (!inB(x, y) || y === K.RIVER_Y || x === 5) return false;
      const left = x < 5, down = st.towers.some(t => t.side === other(side) && t.kind === 'bastion' && t.hp <= 0 && (left ? t.x0 < 5 : t.x0 > 5));
      return down && (side === 'w' ? y <= K.RIVER_Y + K.FORWARD_ROWS : y >= K.RIVER_Y - K.FORWARD_ROWS);
    }
    const zoneOk = (s, x, y) => inB(x, y) && (inZone(s, y) || fwdZone(s, x, y));
    const reachLen = t => (K.REACH && K.REACH[t]) || K.SLIDE_REACH;

    // ---- reach geometry. reach(u) = every square the unit could attack right now (with real blockers): {x, y, unit?, tower?}; empty squares are included
    // (a unit standing there WOULD be hit), friendly pieces and non-walkable squares block. geom() is the same ignoring units (for path planning).
    const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]], DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ALL8 = ORTHO.concat(DIAG);
    const CAMEL_L = [[3, 1], [3, -1], [-3, 1], [-3, -1], [1, 3], [1, -3], [-1, 3], [-1, -3]];
    const MOVES = { [NIT]: { slide: KN }, [WAZ]: { leap: ORTHO }, [ALF]: { leap: [[2, 2], [2, -2], [-2, 2], [-2, -2]] }, b: { slide: DIAG }, r: { slide: ORTHO }, q: { slide: ALL8 }, k: { slide: ALL8 }, n: { leap: KN }, [CAMEL]: { leap: CAMEL_L } };
    const stepLen = t => (K.STEP && K.STEP[t]) || K.SLIDE_REACH;
    function reach(u) {
      const out = [], side = u.side;
      const add = (x, y) => {
        if (!inB(x, y)) return; const tw = towerAt(x, y);
        if (tw) { if (tw.side !== side) out.push({ x, y, tower: tw }); return; }
        if ((y === K.RIVER_Y && !isBridge(x)) || barrAt(x, y)) return;
        const v = unitAt(x, y); if (v) { if (v.side !== side) out.push({ x, y, unit: v }); return; }
        out.push({ x, y });
      };
      if (u.t === 'p') { add(u.x - 1, u.y + fwd(side)); add(u.x + 1, u.y + fwd(side)); }
      if (u.t === BER) add(u.x, u.y + fwd(side));                       // the Berolina hits straight ahead
      const m = MOVES[u.t]; if (!m) return out;
      if (m.leap) m.leap.forEach(d => add(u.x + d[0], u.y + d[1]));
      if (m.slide) m.slide.forEach(d => { for (let k = 1; k <= reachLen(u.t); k++) { const n = out.length; add(u.x + d[0] * k, u.y + d[1] * k); if (out.length === n || out[n].unit || out[n].tower) break; } });
      return out;
    }
    function geom(type, x, y) {
      const out = [], add = (px, py) => { if (!inB(px, py)) return false; const tw = towerAt(px, py); if (tw) { out.push({ x: px, y: py, tower: tw }); return false; } if ((py === K.RIVER_Y && !isBridge(px)) || barrAt(px, py)) return false; out.push({ x: px, y: py }); return true; };
      const m = MOVES[type]; if (!m) return out;
      if (m.leap) m.leap.forEach(d => add(x + d[0], y + d[1]));
      if (m.slide) m.slide.forEach(d => { for (let k = 1; k <= reachLen(type); k++) if (!add(x + d[0] * k, y + d[1] * k)) break; });
      return out;
    }
    const geomHits = (u, x, y, pred) => geom(u.t, x, y).some(s => s.tower && s.tower.side !== u.side && pred(s.tower));
    const attackSquares = u => (u.idle ? [] : reach(u).map(s => [s.x, s.y]));
    const threatenedAt = (side, x, y) => st.units.some(v => v.side !== side && attackSquares(v).some(s => s[0] === x && s[1] === y));
    const unitsOf = L => L.filter(s => s.unit).map(s => s.unit);
    const towersOf = L => L.filter(s => s.tower).map(s => s.tower).sort((a, b) => (a.kind === 'fortress' ? 0 : 1) - (b.kind === 'fortress' ? 0 : 1) || (a.id < b.id ? -1 : 1));
    const costOf = t => (DEFS[t] || { cost: 9 }).cost;                  // the King counts as the most valuable target
    const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    // single-action destinations of a walker/leaper from (x, y): terrain and standing units block
    function stepOpts(type, x, y, ghost) {                              // ghost: plan THROUGH pieces (they will move); only the first step must be a free square
      const m = MOVES[type], out = []; if (!m) return out;
      if (m.leap) m.leap.forEach(d => { const nx = x + d[0], ny = y + d[1]; if (walkable(nx, ny) && (ghost || !unitAt(nx, ny))) out.push({ x: nx, y: ny, dx: d[0] }); });
      if (m.slide) m.slide.forEach(d => { for (let k = 1; k <= stepLen(type); k++) { const nx = x + d[0] * k, ny = y + d[1] * k; if (!walkable(nx, ny) || (!ghost && unitAt(nx, ny))) break; out.push({ x: nx, y: ny, dx: d[0] }); } });
      return out;
    }
    // breadth-first search over actions: the first step of a shortest path to any square where goal(x, y) holds (null = already there / no path)
    function firstStep(u, goal, pref) {
      const seen = new Set([u.y * K.W + u.x]); if (goal(u.x, u.y)) return null;
      let layer = [{ x: u.x, y: u.y, first: null }];
      while (layer.length) {
        const next = [];
        for (const n of layer) {
          const opts = stepOpts(u.t, n.x, n.y, !!n.first); if (pref && !n.first) opts.sort(pref);
          for (const o of opts) { const key = o.y * K.W + o.x; if (seen.has(key)) continue; seen.add(key); const f = n.first || o; if (goal(o.x, o.y)) return f; next.push({ x: o.x, y: o.y, first: f }); }
        }
        layer = next;
      }
      return null;
    }

    // ---- actions
    const ev = e => { e.tick = st.tick; events.push(e); };
    let lastKind = null;                                                 // what the unit's action was ('move' or 'hit'): a piece with two intervals (the Wazir) recovers for the matching one
    function moveTo(u, x, y) { ev({ e: 'move', id: u.id, fx: u.x, fy: u.y, tx: x, ty: y }); u.x = x; u.y = y; if (lastKind !== 'hit') lastKind = 'move'; return true; }
    const recovery = u => (lastKind === 'hit' && u.cdAtk) || (lastKind === 'move' && u.cdMove) || u.cd;
    const hasted = u => (u.hasteUntil || 0) > st.tick;
    function interval(u) {                                               // Haste: 1.5x speed = two thirds of the interval, kept exact over time by carrying the remainder (a 4 tick interval runs 2, 3, 3, 2, 3, 3 ...)
      const b = recovery(u); if (!hasted(u)) return b;
      const a = (u.hasteAcc || 0) + b * 2, n = Math.max(1, Math.floor(a / 3)); u.hasteAcc = Math.max(0, a - n * 3); return n;
    }
    function end(winner, reason) { if (st.over) return; st.over = true; st.winner = winner; st.reason = reason; ev({ e: 'end', winner, reason }); }
    function dealDamage(v, dmg) {                                        // returns true if v died. The King out of his Fortress has his own Health; a hit interrupts his recall
      if (v.ward) { v.ward = false; ev({ e: 'ward', id: v.id }); return false; }                      // a Cleric's Ward cancels one hit
      if ((v.shieldUntil || 0) > st.tick) dmg = Math.max(1, Math.floor(dmg / 2));                  // Shield Wall (and the Warden's Taunt, on any piece)
      v.hp -= dmg;
      if (v.king && (v.lastStandUntil || 0) > st.tick && v.hp < 1) v.hp = 1;                         // Last Stand: cannot drop below 1
      if (v.king) {
        const k = st.king[v.side]; k.hp = Math.max(0, v.hp); v.recallAt = 0;
        if (v.hp <= 0) { k.dead = true; k.out = false; end(other(v.side), 'king defeated'); return true; }       // the King is the piece that matters most: if he dies the game is lost
        if (v.hp <= K.KING_LOW * v.maxhp && st.tick >= (k.lowCd || 0)) { k.lock = 0; k.lowCd = st.tick + K.KING_LOW_CD; }          // hurt badly: he may be recalled at once (this reset has its own cooldown of 10 s)
        return false;
      }
      return v.hp <= 0;
    }
    // A slider (bishop, rook, queen) that attacks from a distance first slides to the square next to its target (like the Juggernaut in Promotion Chess), then strikes.
    // Leapers (knight, camel) and pawns strike from where they stand. 'hold' pieces never leave their half to do it.
    const isSlider = u => !!(MOVES[u.t] && MOVES[u.t].slide);
    function approach(u, tx, ty, hold) {
      if (!isSlider(u)) return true; const dx = tx - u.x, dy = ty - u.y, dist = Math.max(Math.abs(dx), Math.abs(dy));
      if (dist <= 1 || !(dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy))) return true;
      const sx = Math.sign(dx), sy = Math.sign(dy), nx = u.x + sx * (dist - 1), ny = u.y + sy * (dist - 1);
      if (hold && !inZone(u.side, ny)) return false; if (!canStand(nx, ny)) return true;
      moveTo(u, nx, ny); return true;
    }
    function hitUnit(u, v, hold) {
      if (!approach(u, v.x, v.y, hold)) return false; lastKind = 'hit';
      const dead = dealDamage(v, u.dmg); ev({ e: 'hit', id: u.id, target: v.id, dmg: u.dmg, left: Math.max(0, v.hp) });
      if (dead) {
        v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', id: u.id, target: v.id, dmg: u.dmg }); if (u.king) onKingKill(u);
        if (isPawnT(u.t) && u.t === v.t && u.cd === v.cd && !hasted(u) && !hasted(v)) { u.dead = true; st.units = st.units.filter(w => w !== u); ev({ e: 'kill', id: v.id, target: u.id, dmg: v.dmg, trade: true }); return true; }   // pawns of one kind trade when their action intervals are equal: the one that was hit strikes back, so neither side's timing wins the duel (a sped-up pawn is faster and wins on merit)
        if (!st.over) moveTo(u, v.x, v.y);   // a killing blow is a normal capture: the attacker moves onto the square
      }
      return true;
    }
    // The Fortress falls. If the King is home it falls with him and the game ends; if he is out, the game goes on until he is dead (he can no longer come home or heal).
    function fortressFalls(F) {
      const k = st.king[F.side], ku = kingUnit(F.side); if (ku) ku.recallAt = 0;
      if (k.out && ku) { ev({ e: 'fugitive', side: F.side }); return; }
      end(other(F.side), 'fortress destroyed');
    }
    function hitTower(u, t, hold) {
      const line = reach(u).filter(s => s.tower === t).sort((a, b) => cheb(u, a) - cheb(u, b))[0];
      if (line && !approach(u, line.x, line.y, hold)) return false; lastKind = 'hit';
      const dd = absorbTower(t, u.dmg); t.hp -= dd; ev({ e: 'towerHit', id: u.id, tower: t.id, dmg: dd, left: Math.max(0, t.hp) });
      if (t.kind === 'fortress') st.king[t.side].hurt = st.tick;
      if (t.hp <= 0) { ev({ e: 'towerDown', tower: t.id }); if (t.kind === 'fortress') fortressFalls(t); }
      if (st.sudden && !st.over) end(u.side, 'sudden death');
      return true;
    }

    // ---- behaviours: return true if the unit acted (cooldown starts), false to wait
    function sidestep(u, safe, towardBridge) {
      const cands = [u.x - 1, u.x + 1].filter(x => canStand(x, u.y) && (!safe || !threatenedAt(u.side, x, u.y)) && (!towardBridge || bridgeDist(x) < bridgeDist(u.x)));
      if (!cands.length) return false;
      cands.sort((a, b) => bridgeDist(a) - bridgeDist(b) || a - b);
      return moveTo(u, cands[0], u.y);
    }
    const lastRank = side => (side === 'w' ? K.H - 1 : 0);
    function promote(u) {                                                // spending an action on the enemy back rank: best available piece, one pawn-promoted piece of each type alive
      const origin = u.t, taken = new Set(st.units.filter(v => v.side === u.side && v.promoted && (v.from || 'p') === origin).map(v => v.t));   // one pawn-promoted piece of each type alive PER PAWN TYPE (a Pawn and a Berolina can each have a Queen)
      let pick = u.promoteTo && !taken.has(u.promoteTo) ? u.promoteTo : null;
      const fb = K.PROMO_FALLBACK && typeof K.PROMO_FALLBACK === 'object' ? K.PROMO_FALLBACK[u.side] : K.PROMO_FALLBACK;   // true/false for both players, or {w, b}
      if (!pick && (!u.promoteTo || fb)) pick = ['q', 'r', 'b', 'n'].find(c => !taken.has(c)) || null;
      if (!pick) return false;                                           // chosen piece taken and no fall-back (or all taken): wait on the rank
      const d = DEFS[pick]; ev({ e: 'promote', id: u.id, to: pick });
      Object.assign(u, { t: pick, hp: Math.max(1, Math.ceil(d.hp * K.PROMO_HEALTH_FRAC)), maxhp: d.hp, dmg: d.dmg, cd: d.cd, cdMove: d.cdMove, cdAtk: d.cdAtk, init: d.init, promoted: true, from: origin, stance: 'attack', dir: null, go: null, focus: null, post: null, promoteTo: null, lastDx: 0, mem: [] });
      return true;
    }
    function returnPost(u) {                                          // a Hold piece that was pulled off its post (a capture moves it) walks back when nothing is in reach
      const P = u.post; if (!P || isPawnT(u.t) || (u.x === P.x && u.y === P.y)) return false;
      const free = canStand(P.x, P.y), near = (x, y) => Math.max(Math.abs(x - P.x), Math.abs(y - P.y)) <= 1 && canStand(x, y);
      if (!free && cheb(u, P) <= 1) { u.post = { x: u.x, y: u.y }; return false; }          // the post is taken and we are beside it: settle here
      const step = firstStep(u, free ? (x, y) => x === P.x && y === P.y : near);
      if (step) return moveTo(u, step.x, step.y);
      u.post = { x: u.x, y: u.y }; return false;
    }
    function holdAct(u) {                                                // Hold stance: guard the post, never advance; hits what is in reach, then walks back to the post
      if (u.t === 'p') { const a = unitAt(u.x, u.y + fwd(u.side)); if (a && a.side !== u.side) return false; }
      const L = reach(u), us = unitsOf(L).sort((a, b) => a.hp - b.hp || a.id - b.id); if (us.length) return hitUnit(u, us[0], true);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0], true);
      return returnPost(u);
    }
    function actKing(u) {                                                // the King out of his Fortress: adjacent fights, otherwise walks to the square he was sent to
      const L = reach(u), us = unitsOf(L).sort((a, b) => a.hp - b.hp || a.id - b.id);
      if (us.length && (u.lastStandUntil || 0) > st.tick) { lastKind = 'hit'; strikeAdjacent(u); return true; }   // Last Stand: every hit cleaves all adjacent enemy pieces
      if (us.length) return hitUnit(u, us[0]);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]);
      if (!u.goal) return false; if (u.x === u.goal.x && u.y === u.goal.y) { u.goal = null; return false; }
      const g = u.goal, step = firstStep(u, (x, y) => x === g.x && y === g.y); if (step) return moveTo(u, step.x, step.y); u.goal = null; return false;
    }
    // Slide one square sideways toward the nearest file where the way forward is open (the shorter way round a tower or Barricade).
    function walkAround(u, f) {
      const ny = u.y + f; let best = null;
      for (const dir of [-1, 1]) for (let k = 1; k < K.W; k++) {
        const x = u.x + dir * k; if (!inB(x, u.y) || !walkable(x, u.y)) break;
        if (walkable(x, ny) && !towerAt(x, ny) && !st.barr.some(b => b.x === x && b.y === ny)) { if (!best || k < best.k || (k === best.k && dir === (u.lastDx || 0))) best = { k, dir }; break; }
      }
      if (!best) return false; const nx = u.x + best.dir; if (!canStand(nx, u.y)) return false; u.lastDx = best.dir; return moveTo(u, nx, u.y);
    }
    function actPawn(u) {
      if (u.y === lastRank(u.side)) return promote(u);
      const f = fwd(u.side), ahead = unitAt(u.x, u.y + f), enemyAhead = !!ahead && ahead.side !== u.side;
      const blocked = K.PAWN_FRONT_BLOCKS_ATTACK === 'any' ? !!ahead : enemyAhead;
      const running = u.stance === 'promote' || u.dir === 'promote';
      if (!blocked && !running) { const L = reach(u), us = unitsOf(L).sort((a, b) => a.hp - b.hp || a.id - b.id); if (us.length) return hitUnit(u, us[0]); const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]); }
      else if (!blocked) { const kill = unitsOf(reach(u)).filter(v => v.t !== 'p' && v.hp <= u.dmg).sort((a, b) => costOf(b.t) - costOf(a.t) || a.id - b.id)[0]; if (kill) return hitUnit(u, kill); }   // a running pawn still takes a capture that moves it forward (a kill, and not a pawn trade)
      if (enemyAhead) return sidestep(u, true, false);                  // head-on: only a SAFE sidestep, otherwise a standoff
      const nx = u.x, ny = u.y + f;
      if (canStand(nx, ny)) return moveTo(u, nx, ny);
      if (inB(nx, ny) && ny === K.RIVER_Y && !isBridge(nx)) return sidestep(u, false, true);
      if (inB(nx, ny) && (towerAt(nx, ny) || st.barr.some(b => b.x === nx && b.y === ny))) return walkAround(u, f);   // a tower or Barricade in the way: go around it, do not wait forever   // river ahead: shuffle toward the nearest bridge
      return false;                                                     // friend / tower ahead or last rank: wait (promotion comes in R5)
    }
    function actBerolina(u) {                                           // steps diagonally forward, hits straight ahead; heads for the enemy Fortress's file, and for a bridge before the river
      if (u.y === lastRank(u.side)) return promote(u);
      const f = fwd(u.side), running = u.dir === 'promote';
      const L = reach(u); const us = unitsOf(L).sort((a, b) => a.hp - b.hp || a.id - b.id), ts = towersOf(L);
      if (!running) { if (us.length) return hitUnit(u, us[0]); if (ts.length) return hitTower(u, ts[0]); }
      else { const kill = us.filter(v => v.t !== 'p' && v.t !== BER && v.hp <= u.dmg)[0]; if (kill) return hitUnit(u, kill); }
      const F = enemyFortress(u), cx = F ? F.x0 + (F.w - 1) / 2 : (K.W - 1) / 2, last = u.lastDx || 0;
      const cands = [-1, 1].filter(dx => canStand(u.x + dx, u.y + f));
      if (!cands.length) return sidestep(u, true, false) || sidestep(u, false, false);   // blocked on both diagonals: sideways as a last resort, like the pawn
      const beforeRiver = f > 0 ? u.y < K.RIVER_Y : u.y > K.RIVER_Y;
      cands.sort((a, b) => (beforeRiver ? bridgeDist(u.x + a) - bridgeDist(u.x + b) : Math.abs(u.x + a - cx) - Math.abs(u.x + b - cx)) || (a * last) - (b * last) || a - b);   // zig-zag on ties
      u.lastDx = cands[0]; return moveTo(u, u.x + cands[0], u.y + f);
    }
    const towerCovers = (t, x, y) => { const gx = Math.max(t.x0 - x, 0, x - (t.x0 + t.w - 1)), gy = Math.max(t.y0 - y, 0, y - (t.y0 + t.h - 1)); return (t.side === 'w' ? y <= K.RIVER_Y : y >= K.RIVER_Y) && (t.kind === 'fortress' ? gx <= K.FORTRESS_RANGE && gy <= K.FORTRESS_RANGE_Y : Math.max(gx, gy) <= K.TOWER_RANGE); };
    const exposed = (u, x, y) => st.towers.some(t => t.side !== u.side && t.hp > 0 && towerCovers(t, x, y));   // inside the fire of an enemy tower
    function actNightrider(u) {                                          // tower-shy hunter: the dearest piece in reach that is not under tower fire; else closes in on the nearest such piece; never steps into tower range, ignores towers
      const L = reach(u), us = unitsOf(L).filter(v => !exposed(u, v.x, v.y)).sort((a, b) => costOf(b.t) - costOf(a.t) || a.hp - b.hp || a.id - b.id);
      if (us.length) return hitUnit(u, us[0]);
      const foes = st.units.filter(v => v.side !== u.side && !v.dead && !exposed(u, v.x, v.y)); if (!foes.length) return false;
      const goal = (x, y) => foes.some(v => geom(u.t, x, y).some(q => q.x === v.x && q.y === v.y));   // a square from which some foe is on a riding line
      if (goal(u.x, u.y)) return false;
      const seen = new Set([u.y * K.W + u.x]); let layer = [{ x: u.x, y: u.y, first: null }];
      for (let depth = 0; depth < 9 && layer.length; depth++) {          // breadth-first over squares outside tower range
        const next = [];
        for (const n of layer) for (const o of stepOpts(u.t, n.x, n.y, !!n.first)) {
          const key = o.y * K.W + o.x; if (seen.has(key) || exposed(u, o.x, o.y)) continue; seen.add(key);
          const f = n.first || o; if (goal(o.x, o.y)) return moveTo(u, f.x, f.y); next.push({ x: o.x, y: o.y, first: f });
        }
        layer = next;
      }
      return false;
    }
    function shootTower(u, t) {                                          // a ranged hit on a tower: nothing moves
      lastKind = 'hit'; const dd = absorbTower(t, u.dmg); t.hp -= dd; ev({ e: 'towerHit', id: u.id, tower: t.id, dmg: dd, left: Math.max(0, t.hp), ranged: true });
      if (t.kind === 'fortress') st.king[t.side].hurt = st.tick;
      if (t.hp <= 0) { ev({ e: 'towerDown', tower: t.id }); if (t.kind === 'fortress') fortressFalls(t); }
      if (st.sudden && !st.over) end(u.side, 'sudden death'); return true;
    }
    function shootUnit(u, v) {
      lastKind = 'hit'; const dead = dealDamage(v, u.dmg); ev({ e: 'hit', id: u.id, target: v.id, dmg: u.dmg, left: Math.max(0, v.hp), ranged: true });
      if (dead) { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', id: u.id, target: v.id, dmg: u.dmg }); } return true;
    }
    function actBuilding(u) {                                            // Cannon / Mortar: never moves; shoots whatever is within range (squares, any direction, over anything)
      const ok = d => d >= (u.minRange || 0) && d <= u.range, gapTo = t => Math.max(Math.max(t.x0 - u.x, 0, u.x - (t.x0 + t.w - 1)), Math.max(t.y0 - u.y, 0, u.y - (t.y0 + t.h - 1)));
      const foes = st.units.filter(v => v.side !== u.side && !v.dead && ok(cheb(u, v))).sort((a, b) => cheb(u, a) - cheb(u, b) || a.hp - b.hp || a.id - b.id);
      const tws = st.towers.filter(t => t.side !== u.side && t.hp > 0 && ok(gapTo(t))).sort((a, b) => (a.kind === 'fortress' ? 0 : 1) - (b.kind === 'fortress' ? 0 : 1) || gapTo(a) - gapTo(b));
      if (u.goal === 'siege') { if (tws.length) return shootTower(u, tws[0]); if (foes.length) return shootUnit(u, foes[0]); return false; }
      return foes.length ? shootUnit(u, foes[0]) : false;
    }
    function actAlfil(u) {                                               // Tower raider: ignores pieces entirely; hits a tower in leap reach, else leaps toward a square from which it can hit the Fortress (over pieces, the river and Barricades)
      const ts = towersOf(reach(u)); if (ts.length) return hitTower(u, ts[0]);
      const F = enemyFortress(u); if (!F) return false;
      const step = firstStep(u, (x, y) => geomHits(u, x, y, t => t === F)); return step ? moveTo(u, step.x, step.y) : false;
    }
    function evadeMove(u) {                                              // the free leap after a dodge: to the square covered by the fewest enemy towers (nearest the Fortress on a tie)
      const F = enemyFortress(u), cover = (x, y) => st.towers.filter(t => t.side !== u.side && t.hp > 0 && towerCovers(t, x, y)).length;
      const opts = stepOpts(u.t, u.x, u.y).sort((a, b) => cover(a.x, a.y) - cover(b.x, b.y) || (F ? cheb(a, { x: F.x0 + 1, y: F.y0 + 1 }) - cheb(b, { x: F.x0 + 1, y: F.y0 + 1 }) : 0) || a.x - b.x || a.y - b.y);
      if (opts.length) moveTo(u, opts[0].x, opts[0].y);
    }
    function actWazir(u) {                                               // Anchor: hits an adjacent piece (weakest first), else a tower, else plods toward the Fortress. Moves every 1 s, attacks every 2 s
      const L = reach(u), us = unitsOf(L).sort((a, b) => a.hp - b.hp || a.id - b.id);
      if (us.length) return hitUnit(u, us[0]);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]);
      const F = enemyFortress(u); if (!F) return false;
      const step = firstStep(u, (x, y) => geomHits(u, x, y, t => t === F)); return step ? moveTo(u, step.x, step.y) : false;
    }
    function actKnight(u) {                                              // Charge: ignores everything but the enemy Fortress
      const F = fortressOf(other(u.side)); if (!F || F.hp <= 0) return false;
      const all = KN.map(d => [u.x + d[0], u.y + d[1]]).filter(s => inB(s[0], s[1]));
      if (all.some(s => towerAt(s[0], s[1]) === F)) return hitTower(u, F);
      const d0 = distSq(u.x, u.y, F), recent = u.mem || [];
      const land = all.filter(s => walkable(s[0], s[1]));
      const empty = land.filter(s => !unitAt(s[0], s[1]) && !recent.includes(s[0] + ',' + s[1]));
      const best = list => list.reduce((b, s) => (!b || distSq(s[0], s[1], F) < distSq(b[0], b[1], F) ? s : b), null);
      const go = s => { u.mem = [u.x + ',' + u.y].concat(recent).slice(0, K.KNIGHT_MEMORY); return moveTo(u, s[0], s[1]); };
      const improving = best(empty.filter(s => distSq(s[0], s[1], F) < d0)); if (improving) return go(improving);
      const side = best(empty); if (side) return go(side);              // reroute with a sideways leap
      const foes = land.filter(s => { const v = unitAt(s[0], s[1]); return v && v.side !== u.side; });
      const foe = best(foes); if (foe) return hitUnit(u, unitAt(foe[0], foe[1]));   // every route occupied: hit the enemy on the best square
      return false;                                                      // only friends in the way: wait
    }
    const enemyFortress = u => { const F = fortressOf(other(u.side)); return F && F.hp > 0 ? F : null; };
    function actBishop(u) {                                              // Weave: hit what is on its diagonals, else zig-zag toward the Fortress
      const L = reach(u), us = unitsOf(L).sort((a, b) => b.dmg - a.dmg || a.hp - b.hp || a.id - b.id);
      if (us.length) return hitUnit(u, us[0]);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]);
      const F = enemyFortress(u); if (!F) return false;
      const last = u.lastDx || 0, step = firstStep(u, (x, y) => geomHits(u, x, y, t => t === F), (a, b) => a.dx * last - b.dx * last);   // prefer the opposite sideways direction: the zig-zag
      if (!step) return false; u.lastDx = step.dx < 0 ? -1 : 1; return moveTo(u, step.x, step.y);
    }
    function actRook(u) {                                                // Siege: Fortress first, then Bastions; only hits pieces that block it
      const ts = towersOf(reach(u)); if (ts.length) return hitTower(u, ts[0]);
      const F = enemyFortress(u); let step = F ? firstStep(u, (x, y) => geomHits(u, x, y, t => t === F)) : null;
      if (!step) { const bs = st.towers.filter(t => t.side !== u.side && t.hp > 0); step = firstStep(u, (x, y) => geomHits(u, x, y, t => bs.includes(t))); }
      if (step) return moveTo(u, step.x, step.y);
      const us = unitsOf(reach(u)).sort((a, b) => a.hp - b.hp || a.id - b.id); return us.length ? hitUnit(u, us[0]) : false;
    }
    function actQueen(u) {                                               // Hunter: highest-cost enemy in reach, else approach the nearest enemy, else the Fortress
      const L = reach(u), us = unitsOf(L).sort((a, b) => costOf(b.t) - costOf(a.t) || a.hp - b.hp || a.id - b.id);
      if (us.length) return hitUnit(u, us[0]);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]);
      const foe = st.units.filter(v => v.side !== u.side).sort((a, b) => cheb(u, a) - cheb(u, b) || a.id - b.id)[0];
      let step = foe ? firstStep(u, (x, y) => geom(u.t, x, y).some(s => s.x === foe.x && s.y === foe.y)) : null;
      if (!step) { const F = enemyFortress(u); step = F ? firstStep(u, (x, y) => geomHits(u, x, y, t => t === F)) : null; }
      return step ? moveTo(u, step.x, step.y) : false;
    }
    function actCamel(u) {                                               // Flanker: weakest enemy (Health 1-2) in leap reach, else along the edge files toward the Fortress
      const L = reach(u), weak = unitsOf(L).filter(v => v.hp <= 2).sort((a, b) => a.hp - b.hp || a.id - b.id);
      if (weak.length) return hitUnit(u, weak[0]);
      const ts = towersOf(L); if (ts.length) return hitTower(u, ts[0]);
      const F = enemyFortress(u); if (!F) return false; const edge = x => Math.min(x, K.W - 1 - x);
      const step = firstStep(u, (x, y) => geomHits(u, x, y, t => t === F), (a, b) => edge(a.x) - edge(b.x));
      return step ? moveTo(u, step.x, step.y) : false;
    }
    function towerFire(t) {                                              // Fortress garrison / Bastion: hits the weakest enemy within TOWER_RANGE on its own timer
      if (st.over || t.hp <= 0 || t.ready > st.tick) return;
      if (t.kind === 'fortress' && st.king[t.side].out) return;            // the garrison is silent while the King is away (a fallen King no longer silences it)
      const gx = v => Math.max(t.x0 - v.x, 0, v.x - (t.x0 + t.w - 1)), gy = v => Math.max(t.y0 - v.y, 0, v.y - (t.y0 + t.h - 1)), gap = v => Math.max(gx(v), gy(v));
      const inRange = v => (t.side === 'w' ? v.y <= K.RIVER_Y : v.y >= K.RIVER_Y) && (t.kind === 'fortress' ? gx(v) <= K.FORTRESS_RANGE && gy(v) <= K.FORTRESS_RANGE_Y : gap(v) <= K.TOWER_RANGE);   // towers never shoot across the river
      const c = st.units.filter(v => v.side !== t.side && inRange(v)).sort((a, b) => (v => (v.king ? 99 : costOf(v.t)))(b) - (v => (v.king ? 99 : costOf(v.t)))(a) || a.hp - b.hp || gap(a) - gap(b) || a.id - b.id); if (!c.length) return;   // priority: the most valuable (highest Material cost) piece in range
      const v = c[0];
      if (v.evade && st.tick >= (v.evadeAt || 0)) { v.evadeAt = st.tick + 20; ev({ e: 'dodge', tower: t.id, target: v.id }); t.ready = st.tick + towerCd(t); evadeMove(v); return; }   // an Alfil dodges one tower shot every 5 s and leaps away for free
      const dmg = t.kind === 'fortress' ? K.FORTRESS_DMG : K.BASTION_DMG, dead = dealDamage(v, dmg); ev({ e: 'towerFire', tower: t.id, target: v.id, dmg, left: Math.max(0, v.hp) });
      if (dead) { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', tower: t.id, target: v.id, dmg }); }
      t.ready = st.tick + towerCd(t);
    }
    const BEHAVIOUR = { p: actPawn, [BER]: actBerolina, [ALF]: actAlfil, [WAZ]: actWazir, [NIT]: actNightrider, [CANNON]: actBuilding, [MORTAR]: actBuilding, n: actKnight, b: actBishop, r: actRook, q: actQueen, [CAMEL]: actCamel, k: actKing };
    // The enemy Fortress is gone but their King is still out: pieces that have nothing else to do go after him (pawns keep promoting).
    function huntKing(u) {
      if (enemyFortress(u)) return false; const k = kingUnit(other(u.side)); if (!k) return false;
      const near = unitsOf(reach(u)).filter(v => v.king); if (near.length) return hitUnit(u, near[0]);
      const step = firstStep(u, (x, y) => geom(u.t, x, y).some(q => q.x === k.x && q.y === k.y)); return step ? moveTo(u, step.x, step.y) : false;
    }
    // ---- directives: Move (go to a square) and Focus (prefer these enemies) sit on top of the stance (Attack roams, Hold keeps its post); Promote is the pawn's run
    function endGo(u) { u.go = null; if (u.stance === 'hold' && !isPawnT(u.t)) u.post = { x: u.x, y: u.y }; ev({ e: 'arrive', id: u.id }); }   // a Hold piece's post becomes the square it settled on
    function moveAct(u) {                                                // returns undefined to let the normal behaviour run
      const g = u.go;
      if (u.x === g.x && u.y === g.y || (cheb(u, g) <= 1 && unitAt(g.x, g.y) && unitAt(g.x, g.y) !== u)) { endGo(u); return false; }   // arrived: the next action is the normal behaviour
      if (st.tick >= g.until) { endGo(u); return undefined; }
      const f = fwd(u.side), enemyAhead = u.t === 'p' && !!unitAt(u.x, u.y + f) && unitAt(u.x, u.y + f).side !== u.side;
      if (u.stance !== 'hold' && !enemyAhead) { const us = unitsOf(reach(u)).sort((a, b) => a.hp - b.hp || a.id - b.id); if (us.length) { u.go.wait = 0; return hitUnit(u, us[0]); } }   // Attack stance: fights what is in reach on the way
      let did = false;
      if (u.t === 'p') {
        if (enemyAhead) did = sidestep(u, true, false);
        else if (u.y !== g.y && canStand(u.x, u.y + f)) did = moveTo(u, u.x, u.y + f);
        else if (u.x !== g.x && canStand(u.x + Math.sign(g.x - u.x), u.y)) did = moveTo(u, u.x + Math.sign(g.x - u.x), u.y);   // sideways steps are the last resort
        else if (u.y !== g.y && inB(u.x, u.y + f) && (towerAt(u.x, u.y + f) || barrAt(u.x, u.y + f))) did = walkAround(u, f);
        else if (u.y !== g.y && inB(u.x, u.y + f) && u.y + f === K.RIVER_Y && !isBridge(u.x)) did = sidestep(u, false, true);
      } else { const step = firstStep(u, (x, y) => x === g.x && y === g.y); if (step) did = moveTo(u, step.x, step.y); else { endGo(u); return undefined; } }
      if (did) { g.wait = 0; return true; }
      g.wait = (g.wait || 0) + 1; if (g.wait > 12) { endGo(u); return undefined; }   // stuck for 3 s: give up
      return false;
    }
    const foeOf = (u, id) => (typeof id === 'string' ? st.towers.find(t => t.id === id && t.side !== u.side && t.hp > 0) : st.units.find(v => v.id === id && v.side !== u.side && !v.dead)) || null;
    function focusAct(u) {
      u.focus = u.focus.filter(id => foeOf(u, id)); if (!u.focus.length) { u.focus = null; return undefined; }
      const f = fwd(u.side), enemyAhead = u.t === 'p' && !!unitAt(u.x, u.y + f) && unitAt(u.x, u.y + f).side !== u.side;
      if (enemyAhead) return undefined;                                  // head-on pawns keep their sidestep rule
      const hold = u.stance === 'hold', L = reach(u), inReach = unitsOf(L);
      const pick = inReach.filter(v => u.focus.includes(v.id)).sort((a, b) => a.hp - b.hp || a.id - b.id)[0];
      if (pick) return hitUnit(u, pick, hold);
      if (inReach.length) return undefined;                              // the piece's own doctrine (pieces before towers) is not overridden
      const tw = towersOf(L).find(t => u.focus.includes(t.id)); if (tw) return hitTower(u, tw, hold);
      if (hold) return undefined;
      if (isPawnT(u.t)) {                                                 // a pawn cannot turn back: it drops targets that are level with or behind it
        u.focus = u.focus.filter(id => { const t = foeOf(u, id); const y = t.kind ? (f > 0 ? t.y0 + t.h - 1 : t.y0) : t.y; return f * (y - u.y) > 0; });
        if (!u.focus.length) u.focus = null; return undefined;
      }
      const tgts = u.focus.map(id => foeOf(u, id)).sort((a, b) => cheb(u, a.kind ? { x: a.x0, y: a.y0 } : a) - cheb(u, b.kind ? { x: b.x0, y: b.y0 } : b));
      const t = tgts[0], step = firstStep(u, t.kind ? (x, y) => geomHits(u, x, y, tt => tt === t) : (x, y) => geom(u.t, x, y).some(q => q.x === t.x && q.y === t.y));
      if (!step) { u.focus = u.focus.filter(id => id !== (t.kind ? t.id : t.id)); if (!u.focus.length) u.focus = null; return undefined; }   // cannot be reached (a bishop on the wrong colour): forget it
      return moveTo(u, step.x, step.y);
    }
    const doAct = u => {
      if ((u.tauntUntil || 0) > st.tick && !u.fixed && u.t !== 'k' && u.t !== ALF) { const r = tauntAct(u); if (r !== undefined) return r; }   // Taunt overrides the piece's own plan
      if (u.t !== 'k' && u.go) { const r = moveAct(u); if (r !== undefined) return r; }
      if (u.t !== 'k' && u.focus) { const r = focusAct(u); if (r !== undefined) return r; }
      if (u.stance === 'hold' && u.t !== 'k' && u.dir !== 'promote') return holdAct(u);
      const b = BEHAVIOUR[u.t]; const r = b ? b(u) : false; return r || (!isPawnT(u.t) && u.t !== 'k' && u.t !== NIT && !u.fixed ? huntKing(u) : false); };
    const actNow = u => { if (u.dead || u.idle || st.over || (u.frozenUntil || 0) > st.tick) return; doAct(u); };   // a spell's free action: cooldown untouched

    // ---- commands (validated when issued AND again when applied, so a replay behaves identically)
    const kingUnit = side => st.units.find(u => u.king && u.side === side) || null;
    // ---- royals: powers, overheal, Ward
    const powered = side => !!K.POWERED_ROYALS && st.royal[side] !== 'sovereign';
    const royalDef = side => (K.POWERED_ROYALS ? ROYALS[st.royal[side]] : ROYALS.sovereign);
    const casterAt = side => { const k = kingUnit(side); if (k) return { x: k.x, y: k.y, out: true, u: k }; const F = fortressOf(side); return F && F.hp > 0 && !st.king[side].dead ? { x: F.x0 + (F.w - 1) / 2, y: F.y0 + (F.h - 1) / 2, out: false, u: null } : null; };
    function healEntity(e, n, over) {                                    // heals a unit or tower; with `over`, a full-Health target gains 1 extra Health ONCE EVER (it never raises its maximum, and the extra point cannot be healed back)
      const was = e.hp, base = Math.min(n, Math.max(0, e.maxhp - e.hp)); e.hp += base;
      if (over && !e.king && base < n && e.hp >= e.maxhp && !e.overUsed) { e.hp = e.maxhp + 1; e.overUsed = true; }
      if (e.king && st.king[e.side]) st.king[e.side].hp = Math.min(K.KING_HP, e.hp);
      const gained = e.hp - was; if (gained > 0) ev({ e: 'heal', id: e.id, amount: gained }); return gained;
    }
    const absorbTower = (t, dmg) => { if (t.ward) { t.ward = false; ev({ e: 'ward', id: t.id }); return 0; } if ((st.citadel[t.side] || 0) > st.tick) dmg = Math.max(1, Math.round(dmg * 0.4)); return dmg; };   // Ward cancels a hit; Citadel cuts it by 60%
    const towerCd = t => { const cd = t.kind === 'fortress' ? K.FORTRESS_CD : K.BASTION_CD; return t.kind === 'fortress' && powered(t.side) && st.royal[t.side] === 'warden' ? Math.round(cd * TUNE.drill) : cd; };   // the Warden's Garrison Drill
    function tauntAct(u) {                                               // a taunted piece goes for the King that taunted it: hits him if it can, else walks toward him (pawns only hit him if he is in reach)
      const kk = st.units.find(v => v.id === u.tauntId && !v.dead); if (!kk || cheb(u, kk) > (u.tauntLeash || 5)) { u.tauntUntil = 0; return undefined; }   // the leash: it does not chase half the map
      if (unitsOf(reach(u)).includes(kk)) return hitUnit(u, kk);
      if (isPawnT(u.t)) return undefined;
      const step = firstStep(u, (x, y) => geom(u.t, x, y).some(q => q.x === kk.x && q.y === kk.y)); return step ? moveTo(u, step.x, step.y) : undefined;
    }
    function onKingKill(u) { if (powered(u.side) && st.royal[u.side] === 'warlord') { u.blood = Math.min(3, (u.blood || 0) + 1); u.bloodUntil = st.tick + 32; } }   // Bloodlust
    function strikeAdjacent(u) {                                         // every enemy piece next to u takes u's damage (Last Stand, Leap Strike)
      st.units.filter(v => v.side !== u.side && !v.dead && cheb(u, v) <= 1).sort(initOrder).forEach(v => {
        const dead = dealDamage(v, u.dmg); ev({ e: 'hit', id: u.id, target: v.id, dmg: u.dmg, left: Math.max(0, v.hp) });
        if (dead) { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', id: u.id, target: v.id, dmg: u.dmg }); if (u.king) onKingKill(u); }
      });
    }
    function hurtTower(attSide, t, dmg) {                                // damage a tower from a spell-like source (Meteor)
      const dd = absorbTower(t, dmg); t.hp -= dd; ev({ e: 'towerHit', tower: t.id, dmg: dd, left: Math.max(0, t.hp), spell: 'meteor' });
      if (t.kind === 'fortress') st.king[t.side].hurt = st.tick;
      if (t.hp <= 0) { ev({ e: 'towerDown', tower: t.id }); if (t.kind === 'fortress') fortressFalls(t); }
      if (st.sudden && !st.over) end(attSide, 'sudden death');
    }
    const friendTarget = (side, id) => (typeof id === 'string' ? st.towers.find(t => t.id === id && t.side === side && t.hp > 0) : st.units.find(v => v.id === id && v.side === side && !v.dead)) || null;
    const gapTo = (t, x, y) => Math.max(Math.max(t.x0 - x, 0, x - (t.x0 + t.w - 1)), Math.max(t.y0 - y, 0, y - (t.y0 + t.h - 1)));
    function skillCheck(side, cmd) {
      if (!K.POWERED_ROYALS) return 'royal powers are off in this match';
      const ab = royalDef(side).skills.find(a => a.slot === cmd.slot); if (!ab) return 'that royal has no such ability';
      if (st.king[side].dead) return 'the King has fallen';
      const c = casterAt(side); if (!c) return 'the King has no Fortress to stand in';
      if (ab.where === 'out' && !c.out) return 'the King must be out of his Fortress';
      if (c.u && (c.u.frozenUntil || 0) > st.tick) return 'the King is frozen';
      if (st.tick < (st.skillReady[side][ab.slot - 1] || 0)) return 'still recharging';
      const D = (x, y) => Math.max(Math.abs(x - c.x), Math.abs(y - c.y));
      if (ab.target === 'square') {
        if (!inB(cmd.x, cmd.y)) return 'pick a square'; if (D(cmd.x, cmd.y) > ab.range) return 'too far away';
        if ((ab.id === 'leap' || ab.id === 'blink') && (D(cmd.x, cmd.y) === 0 || !canStand(cmd.x, cmd.y))) return 'that square is not free';
      } else if (ab.target === 'enemy') {
        const v = st.units.find(w => w.id === cmd.target && w.side !== side && !w.dead); if (!v) return 'pick an enemy piece'; if (D(v.x, v.y) > ab.range) return 'too far away';
      } else if (ab.target === 'pieceOpt') {
        if (cmd.target == null) { if (!c.out) return 'the King is at home: pick a friendly piece'; }
        else { const e = st.units.find(w => w.id === cmd.target && w.side === side && !w.dead); if (!e) return 'pick a friendly piece'; if (D(e.x, e.y) > ab.range) return 'too far away'; }
      } else if (ab.target === 'friend') {
        const e = friendTarget(side, cmd.target); if (!e) return ab.towersOnly ? 'pick a friendly tower' : 'pick a friendly piece or tower'; if (ab.towersOnly && !e.kind) return 'pick a friendly tower'; if (ab.noTowers && e.kind) return 'pick a friendly piece (this ability does not work on towers)'; if ((e.kind ? gapTo(e, c.x, c.y) : D(e.x, e.y)) > ab.range) return 'too far away';
      }
      return '';
    }
    function doSkill(side, cmd) {
      const ab = royalDef(side).skills.find(a => a.slot === cmd.slot), c = casterAt(side), k = c.u;
      st.skillReady[side][ab.slot - 1] = st.tick + ab.cd; ev({ e: 'skill', side, slot: ab.slot, skill: ab.id, x: cmd.x, y: cmd.y, target: cmd.target });
      const kill = (att, v) => { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', id: att ? att.id : undefined, target: v.id, dmg: 0, spell: ab.id }); };
      if (ab.id === 'leap') { moveTo(k, cmd.x, cmd.y); k.dmg = kingDmg(k); strikeAdjacent(k); }
      else if (ab.id === 'rally') st.units.filter(u => u.side === side && !u.king && !u.dead && cheb(k, u) <= ab.range).sort(initOrder).forEach(actNow);
      else if (ab.id === 'shield') k.shieldUntil = st.tick + 16;
      else if (ab.id === 'laststand') { k.lastStandUntil = st.tick + 24; k.dmg = kingDmg(k); }
      else if (ab.id === 'mend') { const tg = friendTarget(side, cmd.target); healEntity(tg, tg.kind ? ab.towerHeal : ab.heal, true); }
      else if (ab.id === 'bless') st.units.filter(u => u.side === side && !u.dead && cheb(c, u) <= ab.range).forEach(u => { u.hasteUntil = Math.max(u.hasteUntil || 0, st.tick + 16); u.hasteAcc = 0; });
      else if (ab.id === 'ward') friendTarget(side, cmd.target).ward = true;
      else if (ab.id === 'pulse') { st.units.filter(u => u.side === side && !u.dead).sort(initOrder).forEach(u => healEntity(u, ab.heal, true)); st.towers.filter(t => t.side === side && t.hp > 0).forEach(t => healEntity(t, ab.heal, true)); }
      else if (ab.id === 'barrline') dropBarricades(cmd.x, cmd.y, ab.life);
      else if (ab.id === 'repair') healEntity(friendTarget(side, cmd.target), ab.heal, true);
      else if (ab.id === 'taunt') { const tg = cmd.target != null ? st.units.find(w => w.id === cmd.target) : k; tg.shieldUntil = Math.max(tg.shieldUntil || 0, st.tick + ab.dur); st.units.filter(u => u.side !== side && !u.dead && !u.fixed && u.t !== 'k' && u.t !== ALF && cheb(tg, u) <= ab.pull).forEach(u => { u.tauntUntil = st.tick + ab.dur; u.tauntId = tg.id; u.tauntLeash = ab.leash; }); }   // a tank: half damage while it draws their attacks
      else if (ab.id === 'citadel') st.citadel[side] = st.tick + ab.dur;
      else if (ab.id === 'bolt') { const v = st.units.find(w => w.id === cmd.target); const dead = dealDamage(v, ab.dmg); ev({ e: 'hit', id: k.id, target: v.id, dmg: ab.dmg, left: Math.max(0, v.hp), ranged: true, spell: 'bolt' }); if (dead) kill(k, v); }
      else if (ab.id === 'blink') moveTo(k, cmd.x, cmd.y);
      else if (ab.id === 'freeze') st.units.filter(u => u.side !== side && !u.dead && Math.max(Math.abs(u.x - cmd.x), Math.abs(u.y - cmd.y)) <= 1).forEach(u => { u.ready = st.tick + ab.freeze + Math.max(0, u.ready - st.tick); u.frozenUntil = st.tick + ab.freeze; });
      else if (ab.id === 'meteor') st.meteors.push({ side, x: cmd.x, y: cmd.y, at: st.tick + ab.delay });
    }
    const kingDmg = u => { let d = KING.dmg; if ((u.bloodUntil || 0) > st.tick) d += u.blood || 0; else u.blood = 0; if ((u.lastStandUntil || 0) > st.tick) d += 2; return d; };
    function royalTick() {                                               // every tick: King damage bonuses, the Cleric's aura, Meteors landing
      st.units.forEach(u => { if (u.king) u.dmg = kingDmg(u); });
      if (!K.POWERED_ROYALS) return;
      if (st.tick % TUNE.auraEvery === 0) ['w', 'b'].forEach(sd => {
        if (st.royal[sd] !== 'cleric' || st.king[sd].dead) return; const c = casterAt(sd); if (!c) return;
        if (c.out) st.units.filter(u => u.side === sd && !u.king && !u.dead && cheb(c.u, u) <= 2).sort(initOrder).forEach(u => healEntity(u, TUNE.auraPieces, false));
        else { const F = fortressOf(sd); if (TUNE.auraFortress && st.tick % (TUNE.auraEvery * 2) === 0) healEntity(F, TUNE.auraFortress, false); st.units.filter(u => u.side === sd && !u.king && !u.dead && gapTo(F, u.x, u.y) <= 2).sort(initOrder).forEach(u => healEntity(u, TUNE.auraPieces, false)); }
      });
      st.meteors = st.meteors.filter(m => {
        if (m.at > st.tick) return true; const ab = ROYALS.mage.skills[3];
        ev({ e: 'meteor', side: m.side, x: m.x, y: m.y });
        st.units.filter(v => v.side !== m.side && !v.dead && Math.max(Math.abs(v.x - m.x), Math.abs(v.y - m.y)) <= 1).sort(initOrder).forEach(v => {
          const dead = dealDamage(v, ab.dmg); ev({ e: 'hit', target: v.id, dmg: ab.dmg, left: Math.max(0, v.hp), spell: 'meteor' }); if (dead && !st.over) { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', target: v.id, dmg: ab.dmg, spell: 'meteor' }); }
        });
        st.towers.filter(t => t.side !== m.side && t.hp > 0 && Math.max(Math.abs(Math.max(t.x0 - m.x, 0, m.x - (t.x0 + t.w - 1))), Math.abs(Math.max(t.y0 - m.y, 0, m.y - (t.y0 + t.h - 1)))) <= 1).forEach(t => hurtTower(m.side, t, ab.towerDmg));
        return false;
      });
    }
    const mine = (side, ids) => st.units.filter(u => u.side === side && !u.dead && Array.isArray(ids) && ids.includes(u.id));
    function squareOk(side, x, y) {
      if (!zoneOk(side, x, y)) return 'not in your deploy zone';
      if (towerAt(x, y)) return 'tower square'; if (barrAt(x, y)) return 'blocked'; if (unitAt(x, y)) return 'square taken';
      return '';
    }
    // The Phalanx is 3 pawns side by side. If the square you pick would put one of them out of bounds or on a bad square, the formation slides one square over so all three fit.
    function phalanxX(side, x, y, allowTaken) {
      for (const sh of [0, -1, 1]) { const cx = x + sh; if (cx < 1 || cx > K.W - 2) continue; let ok = true; for (let d = -1; d <= 1; d++) { const why = squareOk(side, cx + d, y); if (why && !(allowTaken && why === 'square taken')) ok = false; } if (ok) return cx; }
      return null;
    }
    // Move: which of the chosen pieces can go, and to which square each one settles. The centre square comes first; if it is taken the next ring (3x3), then wider.
    // Pieces get different squares, nearest piece first. Pawns never go backwards; a Bishop keeps its colour.
    function planMove(side, ids, cx, cy) {
      if (!inB(cx, cy)) return [];
      const us = mine(side, ids).filter(u => u.king || (MOVE_TYPES.includes(u.t) && st.tick >= (u.orderReady || 0) && !(u.t === 'p' && fwd(u.side) * (cy - u.y) < 0))), group = new Set(us.map(u => u.id));
      const sqs = []; for (let r = 0; r <= 4; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) {
        const x = cx + dx, y = cy + dy, o = inB(x, y) ? unitAt(x, y) : null; if (walkable(x, y) && (!o || group.has(o.id))) sqs.push({ x, y, r });
      }
      const taken = new Set(), out = [];
      us.slice().sort((a, b) => cheb(a, { x: cx, y: cy }) - cheb(b, { x: cx, y: cy }) || a.id - b.id).forEach(u => {
        let best = null;
        sqs.forEach(q => {
          if (taken.has(q.x + ',' + q.y)) return;
          if (u.t === 'p' && fwd(u.side) * (q.y - u.y) < 0) return; if (u.t === 'b' && (q.x + q.y) % 2 !== (u.x + u.y) % 2) return;
          if (!best || q.r < best.r || (q.r === best.r && cheb(u, q) < cheb(u, best))) best = q;
        });
        if (best) { taken.add(best.x + ',' + best.y); out.push({ u, x: best.x, y: best.y }); }
      });
      return out;
    }
    const focusTargets = (side, ids) => (Array.isArray(ids) ? ids : []).filter(id => (typeof id === 'string' ? st.towers.some(t => t.id === id && t.side !== side && t.hp > 0) : st.units.some(v => v.id === id && v.side !== side && !v.dead)));
    function dropBarricades(cx, cy, life) { [-1, 0, 1].forEach(d => { const x = cx + d; if (!walkable(x, cy)) return; if (!unitAt(x, cy)) st.barr.push({ x, y: cy, until: st.tick + life }); else st.barrWait.push({ x, y: cy, until: st.tick + K.BARR_GRACE, life }); }); }   // a piece on the square: wait 1 s for it to leave
    function checkDeploy(side, slot, x, y, allowWait) {
      if (st.over) return 'game over';
      if (side !== 'w' && side !== 'b') return 'bad side';
      const hand = st.hands[side].hand; if (!(slot >= 0 && slot < hand.length)) return 'bad slot';
      const c = CARDS[hand[slot]]; if (st.mat[side] < c.cost * K.MAT_PTS) return 'not enough Material';
      if (c.kind === 'spell') { if (!inB(x, y)) return 'off the board'; if (hand[slot] === 'barr') { if (side === 'w' ? y > K.RIVER_Y : y < K.RIVER_Y) return 'only on your side of the river'; if (!walkable(x, y)) return 'blocked'; } return ''; }
      if (allowWait && st.premoves.some(p => p.side === side && p.card === hand[slot])) return 'that card is already waiting to be placed';
      if (c.kind === 'phalanx') { if (phalanxX(side, x, y) != null) return ''; return allowWait && phalanxX(side, x, y, true) != null ? '' : 'needs 3 free squares in a row'; }
      const why = squareOk(side, x, y); return allowWait && why === 'square taken' ? '' : why;
    }
    function validate(side, cmd) {
      if (st.over) return 'game over'; if (!cmd) return 'unknown command';
      switch (cmd.type) {
        case 'deploy': return checkDeploy(side, cmd.slot, cmd.x, cmd.y, true);
        case 'kingOut': { const k = st.king[side], F = fortressOf(side); if (k.dead) return 'the King has fallen'; if (k.out) return 'the King is already out'; if (st.tick < k.cd) return 'the King is still recovering'; if (!F || F.hp <= 0) return 'no Fortress'; return squareOk(side, cmd.x, cmd.y); }
        case 'kingOrder': return kingUnit(side) && inB(cmd.x, cmd.y) ? '' : 'the King is not out';
        case 'recall': { const k = kingUnit(side), F = fortressOf(side); if (!k) return 'the King is not out'; if (k.recallAt) return 'already recalling'; if (!F || F.hp <= 0) return 'there is no Fortress to return to'; const ks = st.king[side]; if (st.tick < ks.lock) return 'the King only just left: recall in ' + Math.ceil((ks.lock - st.tick) * K.TICK_MS / 1000) + ' s'; return ''; }
        case 'order': return mine(side, cmd.ids).some(u => ORDERS[u.t] && ORDERS[u.t].includes(cmd.order) && st.tick >= (u.orderReady || 0)) ? '' : 'no selected piece can take that order';
        case 'move': return planMove(side, cmd.ids, cmd.x, cmd.y).length ? '' : 'no selected piece can go there';
        case 'focus': return !focusTargets(side, cmd.targets).length ? 'pick an enemy first' : mine(side, cmd.ids).some(u => FOCUS_TYPES.includes(u.t) && st.tick >= (u.orderReady || 0)) ? '' : 'no selected piece takes that order';
        case 'skill': return skillCheck(side, cmd);
        case 'deployStance': return cmd.stance === 'attack' || cmd.stance === 'hold' ? '' : 'unknown stance';
        case 'promoteTo': return ['n', 'b', 'r', 'q', 'auto'].includes(cmd.piece) && mine(side, cmd.ids).some(u => isPawnT(u.t)) ? '' : 'select pawns first';
        default: return 'unknown command';
      }
    }
    function command(side, cmd) {
      const why = validate(side, cmd); if (why) return { ok: false, reason: why };
      const c = { tick: st.tick, side, cmd: JSON.parse(JSON.stringify(cmd)) };
      log.push(c); pending.push(c); return { ok: true };
    }
    function place(side, t, x, y, extra) {                               // used by deploy and by tests
      const d = DEFS[t] || KING, u = Object.assign({ id: nextId++, born: nextBorn++, side, t, x, y, hp: d.hp, maxhp: d.hp, dmg: d.dmg, cd: d.cd, cdMove: d.cdMove, cdAtk: d.cdAtk, init: d.init, ready: st.tick + d.delay, evade: d.evade, fixed: d.fixed, range: d.range, minRange: d.minRange, goal: d.goal, life: d.life, expire: d.life ? st.tick + d.delay + d.life : undefined }, extra || {}); u.dep = st.tick; u.arrive = u.ready;
      if (!u.king && !(extra && extra.stance) && ORDERS[t] && st.deployStance && st.deployStance[side] === 'hold') { u.stance = 'hold'; if (!isPawnT(t)) u.post = { x, y }; }   // new pieces start in the stance you last chose
      st.units.push(u); return u;
    }
    function applyDeploy(side, cmd) {
      const h = st.hands[side], card = h.hand[cmd.slot], info = CARDS[card];
      st.mat[side] -= info.cost * K.MAT_PTS; h.hand[cmd.slot] = h.queue.shift(); h.queue.push(card); ev({ e: 'play', side, card, cost: info.cost });
      if (info.kind === 'piece') { const u = place(side, card, cmd.x, cmd.y); ev({ e: 'deploy', id: u.id, side, t: card, x: cmd.x, y: cmd.y }); }
      else if (info.kind === 'phalanx') { const cx = phalanxX(side, cmd.x, cmd.y); [-1, 0, 1].forEach(d => { const u = place(side, info.piece || 'p', cx + d, cmd.y, { ready: st.tick + info.delay }); ev({ e: 'deploy', id: u.id, side, t: info.piece || 'p', x: u.x, y: u.y }); }); }
      else { st.spells.push({ id: nextId++, side, card, x: cmd.x, y: cmd.y, at: st.tick + (powered(side) && st.royal[side] === 'mage' ? foresightDelay(info.delay) : info.delay) }); ev({ e: 'cast', side, card, x: cmd.x, y: cmd.y }); }
    }
    function applyCommand(c) {
      const { side, cmd } = c; if (validate(side, cmd)) return;       // state changed since it was issued: silently dropped
      switch (cmd.type) {
        case 'deploy': {
          if (!checkDeploy(side, cmd.slot, cmd.x, cmd.y, false)) return applyDeploy(side, cmd);
          const card = st.hands[side].hand[cmd.slot]; st.premoves.push({ id: nextId++, side, card, x: cmd.x, y: cmd.y, until: st.tick + K.PREMOVE_TICKS }); return ev({ e: 'premove', side, card, x: cmd.x, y: cmd.y });   // the square is taken: wait for it
        }
        case 'kingOut': { const ks = st.king[side], u = place(side, 'k', cmd.x, cmd.y, { king: true, hp: ks.hp, maxhp: K.KING_HP, ready: st.tick + K.KING_DELAY }); ks.out = true; ks.lock = st.tick + K.KING_OUT_LOCK; return ev({ e: 'kingOut', id: u.id, side, x: cmd.x, y: cmd.y }); }
        case 'kingOrder': kingUnit(side).goal = { x: cmd.x, y: cmd.y }; return ev({ e: 'order', side, order: 'move' });
        case 'recall': kingUnit(side).recallAt = st.tick + K.KING_RECALL; return ev({ e: 'recallStart', side });
        case 'order': mine(side, cmd.ids).forEach(u => {
          if (!(ORDERS[u.t] && ORDERS[u.t].includes(cmd.order) && st.tick >= (u.orderReady || 0))) return;
          if (cmd.order === 'promote') { u.dir = 'promote'; u.go = null; u.focus = null; }                     // the run: replaces Move / Focus, keeps the stance
          else if (cmd.order === 'hold') { u.stance = 'hold'; u.post = isPawnT(u.t) ? null : { x: u.x, y: u.y }; }
          else { u.stance = 'attack'; u.post = null; if (u.dir === 'promote') u.dir = null; }                   // Attack ends a Promote run; Move / Focus carry on
          u.orderReady = st.tick + K.ORDER_COOLDOWN;
        }); return ev({ e: 'order', side, order: cmd.order });
        case 'move': planMove(side, cmd.ids, cmd.x, cmd.y).forEach(m => {
          if (m.u.king) { m.u.goal = { x: m.x, y: m.y }; return; }
          m.u.go = { x: m.x, y: m.y, until: st.tick + GO_TICKS, wait: 0 }; m.u.focus = null; if (m.u.dir === 'promote') m.u.dir = null; m.u.orderReady = st.tick + K.ORDER_COOLDOWN;
        }); return ev({ e: 'order', side, order: 'move' });
        case 'focus': { const tg = focusTargets(side, cmd.targets); mine(side, cmd.ids).forEach(u => { if (FOCUS_TYPES.includes(u.t) && st.tick >= (u.orderReady || 0)) { u.focus = tg.slice(); u.go = null; if (u.dir === 'promote') u.dir = null; u.orderReady = st.tick + K.ORDER_COOLDOWN; } }); return ev({ e: 'order', side, order: 'focus' }); }
        case 'skill': doSkill(side, cmd); return;
        case 'deployStance': st.deployStance[side] = cmd.stance; return;
        case 'promoteTo': return mine(side, cmd.ids).forEach(u => { if (isPawnT(u.t)) u.promoteTo = cmd.piece === 'auto' ? null : cmd.piece; });
      }
    }
    // A placement that was waiting for its square: the card and the Material are only taken when it is really deployed; after 3 s without a free square it is cancelled and nothing was spent.
    function processPremoves() {
      st.premoves = st.premoves.filter(p => {
        const slot = st.hands[p.side].hand.indexOf(p.card);
        if (slot < 0 || st.tick > p.until) { ev({ e: 'premoveCancel', side: p.side, card: p.card, x: p.x, y: p.y }); return false; }
        if (!checkDeploy(p.side, slot, p.x, p.y, false)) { applyDeploy(p.side, { slot, x: p.x, y: p.y }); ev({ e: 'premoveDone', side: p.side, card: p.card, x: p.x, y: p.y }); return false; }
        return true;
      });
    }
    function castSpell(sp) {
      const info = SPELLS[sp.card], inArea = u => Math.max(Math.abs(u.x - sp.x), Math.abs(u.y - sp.y)) <= info.r;
      ev({ e: 'spell', card: sp.card, side: sp.side, x: sp.x, y: sp.y });
      if (sp.card === 'surge' || sp.card === 'stampede') st.units.filter(u => u.side === sp.side && inArea(u)).sort(initOrder).forEach(u => actNow(u));
      else if (sp.card === 'haste') st.units.filter(u => u.side === sp.side && inArea(u)).forEach(u => { u.hasteUntil = Math.max(u.hasteUntil || 0, st.tick + info.dur); u.hasteAcc = 0; });   // friendly pieces in the area act 1.5x as often for 6 s
      else if (sp.card === 'skewer') { const h = (info.len - 1) / 2; st.zones.push({ side: sp.side, x: sp.x, y0: Math.max(0, sp.y - h), y1: Math.min(K.H - 1, sp.y + h), until: st.tick + info.linger, dmg: info.dmg, hit: [] }); }   // a file strip centred on the square: 3 each way. Lives 1 s, hits each enemy piece once
      else if (sp.card === 'sanct') st.units.filter(u => u.side === sp.side && !u.king && inArea(u) && u.hp < u.maxhp).sort(initOrder).forEach(u => { const n = Math.min(info.heal, u.maxhp - u.hp); u.hp += n; ev({ e: 'heal', id: u.id, amount: n }); });
      else if (sp.card === 'zug') st.units.filter(u => u.side !== sp.side && inArea(u)).forEach(u => { u.ready = st.tick + info.freeze + Math.max(0, u.ready - st.tick); u.frozenUntil = st.tick + info.freeze; });   // freeze pauses the timer: it resumes where it left off
      else if (sp.card === 'barr') dropBarricades(sp.x, sp.y, info.life);
    }

    const matRate = tick => { let r = K.REGEN; (K.MAT_RATE || []).forEach(p => { if (tick >= p[0]) r = p[1]; }); return r; };
    function score(s) { const ts = st.towers.filter(t => t.side === s && t.hp > 0); return [ts.length, ts.reduce((a, t) => a + t.hp, 0)]; }
    function timeUp() {
      const a = score('w'), b = score('b');
      if (a[0] !== b[0]) return end(a[0] > b[0] ? 'w' : 'b', 'more towers standing');
      if (a[1] !== b[1]) return end(a[1] > b[1] ? 'w' : 'b', 'more tower HP');
      st.sudden = true; ev({ e: 'overtime' });
    }

    function step() {
      events = [];
      if (st.over) return events;
      const q = pending; pending = []; q.forEach(applyCommand);
      st.barr = st.barr.filter(b => b.until > st.tick);
      st.barrWait = st.barrWait.filter(w => { if (st.tick > w.until) return false; if (walkable(w.x, w.y) && !unitAt(w.x, w.y)) { st.barr.push({ x: w.x, y: w.y, until: st.tick + w.life }); return false; } return true; });
      processPremoves();
      const due = st.spells.filter(sp => sp.at <= st.tick); st.spells = st.spells.filter(sp => sp.at > st.tick); due.forEach(castSpell);
      royalTick();
      st.zones = (st.zones || []).filter(z => {                          // Skewer strips: every enemy piece standing on (or stepping onto) the strip while it is live is hit once
        const lo = Math.min(z.y0, z.y1), hi = Math.max(z.y0, z.y1);
        st.units.filter(v => v.side !== z.side && !v.dead && v.x === z.x && v.y >= lo && v.y <= hi && !z.hit.includes(v.id)).sort(initOrder).forEach(v => {
          z.hit.push(v.id); const dead = dealDamage(v, z.dmg); ev({ e: 'hit', target: v.id, dmg: z.dmg, left: Math.max(0, v.hp), spell: 'skewer' });
          if (dead) { v.dead = true; st.units = st.units.filter(w => w !== v); ev({ e: 'kill', target: v.id, dmg: z.dmg, spell: 'skewer' }); }
        });
        return z.until > st.tick;
      });
      ['w', 'b'].forEach(sd => {                                          // a King at home heals while his Fortress has been left alone
        const ks = st.king[sd], F = fortressOf(sd); if (ks.out || ks.dead || !F || F.hp <= 0 || !K.KING_REGEN || ks.hp >= K.KING_HP) return;
        if (st.tick - ks.hurt >= K.KING_REGEN_IDLE && st.tick % K.KING_REGEN_CD === 0) { ks.hp = Math.min(K.KING_HP, ks.hp + K.KING_REGEN); ev({ e: 'kingHeal', side: sd, hp: ks.hp }); }
      });
      st.units.filter(u => u.king).forEach(k => {
        if (k.recallAt && st.tick >= k.recallAt) { k.dead = true; st.units = st.units.filter(w => w !== k); Object.assign(st.king[k.side], { out: false, cd: st.tick + K.KING_COOLDOWN, hp: k.hp }); ev({ e: 'kingHome', side: k.side }); }
      });
      const order = st.units.filter(u => u.ready <= st.tick).sort((a, b) => b.init - a.init || a.cd - b.cd || a.born - b.born);
      for (const u of order) {
        if (st.over) break; if (u.dead || u.ready > st.tick) continue;
        lastKind = null; if (!u.idle && doAct(u)) { u.cdUsed = interval(u); u.ready = st.tick + u.cdUsed; }
      }
      st.units = st.units.filter(u => { if (u.expire != null && st.tick >= u.expire) { ev({ e: 'expire', id: u.id }); return false; } return true; });   // buildings run out
      if (K.TOWERS_FIRE) for (const t of st.towers) towerFire(t);
      const rate = matRate(st.tick);
      ['w', 'b'].forEach(s => { st.mat[s] = Math.min(K.MAT_MAX * K.MAT_PTS, st.mat[s] + rate); });
      st.tick++;
      if (!st.over && st.tick === K.REGULAR) timeUp();
      if (!st.over && st.tick >= K.REGULAR + K.OVERTIME) end(null, 'draw');
      return events;
    }

    const snapshot = () => ({
      tick: st.tick, citadel: Object.assign({}, st.citadel), royal: Object.assign({}, st.royal), powered: !!K.POWERED_ROYALS, skillReady: { w: st.skillReady.w.slice(), b: st.skillReady.b.slice() }, meteors: st.meteors.map(m => ({ side: m.side, x: m.x, y: m.y, at: m.at })), deployStance: Object.assign({ w: 'attack', b: 'attack' }, st.deployStance), over: st.over, winner: st.winner, reason: st.reason, sudden: st.sudden,
      mat: { w: Math.floor(st.mat.w / K.MAT_PTS), b: Math.floor(st.mat.b / K.MAT_PTS) }, matPts: { w: st.mat.w, b: st.mat.b },
      hands: { w: { hand: st.hands.w.hand.slice(), next: st.hands.w.queue[0] }, b: { hand: st.hands.b.hand.slice(), next: st.hands.b.queue[0] } },
      units: st.units.map(u => ({ id: u.id, side: u.side, t: u.t, x: u.x, y: u.y, hp: u.hp, maxhp: u.maxhp, ready: u.ready, cd: u.cdUsed || u.cd, stance: u.stance || 'attack', hasteUntil: u.hasteUntil || 0, taunt: (u.tauntUntil || 0) > st.tick ? 1 : undefined, ward: u.ward || undefined, fx: u.king ? { shield: u.shieldUntil || 0, last: u.lastStandUntil || 0, blood: (u.bloodUntil || 0) > st.tick ? (u.blood || 0) : 0 } : undefined, evadeAt: u.evade ? (u.evadeAt || 0) : undefined, fixed: u.fixed || undefined, range: u.range, expire: u.expire, life: u.life, dir: u.dir || null, go: u.go ? { x: u.go.x, y: u.go.y } : null, focus: u.focus ? u.focus.slice() : null, post: u.post || null, king: !!u.king, promoted: !!u.promoted, promoteTo: u.promoteTo || null, frozen: (u.frozenUntil || 0) > st.tick, recalling: !!u.recallAt, goal: u.goal || null, dep: u.dep, arrive: u.arrive })),
      premoves: st.premoves.map(p => ({ side: p.side, card: p.card, x: p.x, y: p.y, until: p.until })), spells: st.spells.map(p => ({ side: p.side, card: p.card, x: p.x, y: p.y, at: p.at })), zones: (st.zones || []).map(z => ({ side: z.side, x: z.x, y0: z.y0, y1: z.y1, until: z.until })), barr: st.barr.map(b => ({ x: b.x, y: b.y, until: b.until })), king: { w: Object.assign({ maxhp: K.KING_HP }, st.king.w), b: Object.assign({ maxhp: K.KING_HP }, st.king.b) },
      towers: st.towers.map(t => ({ id: t.id, side: t.side, kind: t.kind, x0: t.x0, y0: t.y0, w: t.w, h: t.h, hp: t.hp, maxhp: t.maxhp, ward: t.ward || undefined }))
    });
    // Network play: the host runs the sim and sends view(side) every tick; the guest's copy never steps, it only loads those states (so can/check/snapshot work there).
    const loadState = o => { Object.keys(st).forEach(k => { delete st[k]; }); Object.assign(st, JSON.parse(JSON.stringify(o))); };
    const view = side => { const c = JSON.parse(JSON.stringify(st)); ['w', 'b'].forEach(x => { if (x !== side) c.hands[x] = { hand: [], queue: [] }; }); return c; };   // hands other than your own stay hidden (a spectator sees none)
    const record = () => ({ v: 1, seed, decks, royals: Object.assign({}, st.royal), cfg: opts.cfg || {}, shuffle: doShuffle, ticks: st.tick, commands: log.map(c => ({ tick: c.tick, side: c.side, cmd: Object.assign({}, c.cmd) })) });
    return { K, st, step, loadState, view, command, check: checkDeploy, can: validate, snapshot, record, status: () => ({ over: st.over, winner: st.winner, reason: st.reason }),
             events: () => events, phalanxX, matRate, _: { place, unitAt, towerAt, walkable, attackSquares } };
  }

  // Re-simulate a record exactly (same commands on the same ticks).
  function replay(rec, upTo) {
    const sim = create({ seed: rec.seed, decks: rec.decks, royals: rec.royals, cfg: rec.cfg, shuffle: rec.shuffle });
    const end = upTo == null ? rec.ticks : Math.min(upTo, rec.ticks); let i = 0;
    for (let t = 0; t < end; t++) { while (i < rec.commands.length && rec.commands[i].tick === t) { const c = rec.commands[i++]; sim.command(c.side, c.cmd); } sim.step(); }
    return sim;
  }

  // ---- Bot (R2): fills a side by calling sim.command like a player would. Easy thinks every ~2-3 s and sometimes sits on its Material; Normal thinks every
  // second and always spends. Both defend the lane an enemy piece is in. It only plays cards that have a behaviour yet (IMPLEMENTED).
  const IMPLEMENTED = ['p', 'n', 'b', 'r', 'q', CAMEL, BER, ALF, WAZ, NIT, CANNON, MORTAR, 'ph', 'phb', 'surge', 'stampede', 'haste', 'skewer', 'sanct', 'zug'];   // the bot never plays Barricade
  // ---- bot decks: a random deck per match (Easy: loose, no spells; Normal / Hard: a themed archetype)
  const BOT_ARCHETYPES = {
    swarm:    ['p', 'ph', BER, 'phb', ALF, 'b', 'q', 'haste'],
    siege:    ['p', 'r', WAZ, MORTAR, 'ph', 'b', 'n', 'sanct'],
    hunters:  [BER, 'b', NIT, ALF, 'q', CAMEL, 'ph', 'skewer'],
    balanced: DEFAULT_DECK,
    control:  ['p', 'ph', CANNON, NIT, 'q', WAZ, 'zug', 'skewer'],
    push:     ['n', CAMEL, 'r', WAZ, 'q', 'p', 'surge', 'sanct']
  };
  function botDeck(level, seed) {
    const r = rng((seed || 1) * 104729 + 7);
    if (level !== 'easy') { const names = Object.keys(BOT_ARCHETYPES); return BOT_ARCHETYPES[names[Math.floor(r() * names.length)]].slice(); }
    const pool = CARD_IDS.filter(c => CARDS[c].kind !== 'spell'), cheap = ['p', 'ph', BER, 'phb'], towerHitters = ['n', 'r', WAZ, MORTAR, ALF, CAMEL];
    for (let tries = 0; tries < 60; tries++) {
      const a = pool.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
      const d = a.slice(0, 8); if (!d.some(c => cheap.includes(c)) || !d.some(c => towerHitters.includes(c)) || d.reduce((x, c) => x + CARDS[c].cost, 0) > 30) continue;
      return d;
    }
    return DEFAULT_DECK.map(c => (CARDS[c].kind === 'spell' ? BER : c));
  }
  function botRoyal(level, seed) {                                      // Easy plays the plain King; Normal and Hard get a seeded royal (it only matters when the Royal powers rule is on)
    if (level === 'easy') return 'sovereign'; const ids = ROYAL_IDS.filter(id => id !== 'sovereign'), r = rng((seed || 1) * 31337 + 5); return ids[Math.floor(r() * ids.length)];
  }
  function bot(level, seed) {
    const r = rng((seed || 1) * 7919 + 13), lv = level === 'hard' ? 'hard' : level === 'normal' ? 'normal' : 'easy', every = lv === 'hard' ? 3 : lv === 'normal' ? 6 : 8, B = { level: lv, next: 0, failed: 0, played: 0 };
    const LANES = { left: [2, 3], right: [7, 8], mid: [4, 5, 6] }, costT = t => (DEFS[t] || { cost: 9 }).cost;
    B.stats = { skills: {}, kingOut: 0, recalls: 0 };                    // what the royal logic did (for balance runs)
    B.royalThink = (sim, side) => {                                      // royal abilities and King management; returns the command result when it acted
      const st = sim.st, K = sim.K; if (!K.POWERED_ROYALS || lv === 'easy' || st.tick < 80 || st.over) return null;
      const rid = st.royal[side], R = ROYALS[rid]; if (!R || !R.skills.length || st.king[side].dead) return null;
      const hard = lv === 'hard', D = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), RV = K.RIVER_Y;
      const kU = st.units.find(u => u.king && u.side === side), F = st.towers.find(t => t.kind === 'fortress' && t.side === side && t.hp > 0);
      const caster = kU ? { x: kU.x, y: kU.y } : F ? { x: F.x0 + 1, y: F.y0 + 1 } : null; if (!caster) return null;
      const foes = st.units.filter(u => u.side !== side && !u.dead), mine = st.units.filter(u => u.side === side && !u.dead && !u.king);
      const onMyHalf = u => (side === 'w' ? u.y < RV : u.y > RV), forward = mine.filter(u => (side === 'w' ? u.y > RV : u.y < RV));
      const gapT = (t, p) => Math.max(Math.max(t.x0 - p.x, 0, p.x - (t.x0 + t.w - 1)), Math.max(t.y0 - p.y, 0, p.y - (t.y0 + t.h - 1)));
      const myTowers = st.towers.filter(t => t.side === side && t.hp > 0), enemyTowers = st.towers.filter(t => t.side !== side && t.hp > 0);
      const cost = t => (DEFS[t] || { cost: 1 }).cost;
      const cast = (slot, extra) => { if ((st.skillReady[side][slot - 1] || 0) > st.tick) return null; const cmd = Object.assign({ type: 'skill', slot }, extra || {}); const res = sim.command(side, cmd); if (res.ok) { const id = R.skills[slot - 1].id; B.stats.skills[id] = (B.stats.skills[id] || 0) + 1; return res; } return null; };
      const skipSome = () => lv === 'normal' && r() < 0.4;                // Normal reacts late and misses chances
      // ---- the King: send him out (only for royals whose abilities need it), steer him, bring him home
      if (R.skills.some(a => a.where === 'out')) {
        if (!kU) {
          if (st.tick >= 120 && forward.length >= 3 && !foes.some(onMyHalf) && !skipSome() && (st.skillReady[side].some(x => (x || 0) <= st.tick))) {
            const ax = Math.round(forward.reduce((t, u) => t + u.x, 0) / forward.length), y = side === 'w' ? RV - 1 : RV + 1;
            for (const x of [ax, ax - 1, ax + 1, ax - 2, ax + 2, 5]) { const res = sim.command(side, { type: 'kingOut', x: Math.max(0, Math.min(K.W - 1, x)), y }); if (res.ok) { B.stats.kingOut++; return res; } }
          }
        } else {
          const adj = foes.filter(e => D(e, kU) <= 1).length;
          if (kU.hp <= 8 || (kU.hp <= 12 && adj >= 2)) { const res = sim.command(side, { type: 'recall' }); if (res.ok) { B.stats.recalls++; return res; } }
        }
      }
      let act = null;
      const kAdj = kU ? foes.filter(e => D(e, kU) <= 1) : [];
      if (rid === 'warlord' && kU) {
        if (kAdj.length >= 2 || (kU.hp <= 10 && kAdj.length >= 1)) act = cast(4);
        if (!act && kAdj.length >= 1 && kU.hp <= (hard ? 14 : 12)) act = cast(3);
        if (!act && mine.filter(u => D(u, kU) <= 3).length >= 3 && foes.some(e => D(e, kU) <= 4)) act = cast(2);
        if (!act) { let best = null, bs = 1; for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) { const sq = { x: kU.x + dx, y: kU.y + dy }; if (!(dx || dy) || sim.can(side, { type: 'skill', slot: 1, x: sq.x, y: sq.y })) continue; const n = foes.filter(e => D(e, sq) <= 1).length; if (n > bs) { bs = n; best = sq; } } if (best) act = cast(1, { x: best.x, y: best.y }); }
      } else if (rid === 'mage' && kU) {
        const grid = (rng2, minN, slot, extraScore) => { let best = null, bs = 0; for (let dx = -rng2; dx <= rng2; dx++) for (let dy = -rng2; dy <= rng2; dy++) { const sq = { x: kU.x + dx, y: kU.y + dy }; if (sq.x < 0 || sq.y < 0 || sq.x >= K.W || sq.y >= K.H) continue; const n = foes.filter(e => D(e, sq) <= 1).length * 2 + (extraScore ? extraScore(sq) : 0); if (n > bs) { bs = n; best = sq; } } return bs >= minN ? best : null; };
        const towerHit = sq => enemyTowers.filter(t => gapT(t, sq) <= 1).length * 3;
        let m = grid(8, hard ? 6 : 8, 4, towerHit); if (m) act = cast(4, { x: m.x, y: m.y });
        if (!act) { m = grid(5, 6, 3); if (m) act = cast(3, { x: m.x, y: m.y }); }
        if (!act) { const inR = foes.filter(e => D(e, kU) <= 6), kills = inR.filter(e => e.hp <= 4).sort((a, b) => cost(b.t) - cost(a.t))[0], dear = inR.filter(e => cost(e.t) >= 4).sort((a, b) => cost(b.t) - cost(a.t))[0], tgt = kills || (hard ? dear : null); if (tgt) act = cast(1, { target: tgt.id }); }
        if (!act && kAdj.length >= 2 && kU.hp <= 12) { let best = null, bs = -1; for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) { const sq = { x: kU.x + dx, y: kU.y + dy }; if (sim.can(side, { type: 'skill', slot: 2, x: sq.x, y: sq.y })) continue; const sc = Math.min.apply(null, foes.map(e => D(e, sq)).concat([9])) * 2 + (side === 'w' ? -sq.y : sq.y) * 0.1; if (sc > bs) { bs = sc; best = sq; } } if (best) act = cast(2, { x: best.x, y: best.y }); }
      } else if (rid === 'cleric') {
        const missing = e => e.maxhp - e.hp, pool = mine.concat(myTowers), poolMend = R.skills[0].noTowers ? mine : pool, poolWard = R.skills[2].noTowers ? mine : pool, inR = e => (e.kind ? gapT(e, caster) : D(e, caster)) <= 5;
        const miss = pool.reduce((t, e) => t + Math.max(0, missing(e)), 0); if (miss >= (hard ? 10 : 14)) act = cast(4);
        if (!act) { const tgt = poolMend.filter(e => inR(e) && missing(e) >= 3).sort((a, b) => missing(b) - missing(a))[0]; if (tgt) act = cast(1, { target: tgt.id }); }
        if (!act) { const hot = poolWard.filter(e => inR(e) && (e.kind ? foes.some(f => gapT(e, f) <= 3) : cost(e.t) >= 4 && foes.some(f => D(f, e) <= 1))).sort((a, b) => (b.kind ? 1 : 0) - (a.kind ? 1 : 0))[0]; if (hot) act = cast(3, { target: hot.id }); }
        if (!act && mine.filter(u => D(u, caster) <= 2).length >= 3 && foes.some(e => D(e, caster) <= 5)) act = cast(2);
      } else if (rid === 'warden') {
        const hurtT = myTowers.filter(t => gapT(t, caster) <= 5 && t.maxhp - t.hp >= 4).sort((a, b) => (b.maxhp - b.hp) - (a.maxhp - a.hp))[0];
        const sieged = myTowers.filter(t => foes.filter(f => gapT(t, f) <= 2 && !f.fixed).length >= 2 || (t.kind === 'fortress' && t.hp < t.maxhp * 0.6 && foes.some(f => gapT(t, f) <= 3)));
        if (sieged.length) act = cast(4);
        if (!act && hurtT) act = cast(2, { target: hurtT.id });
        if (!act) { const tank = mine.filter(u => D(u, caster) <= 5 && cost(u.t) >= 4 && foes.filter(f => D(f, u) <= 3 && !f.fixed).length >= 2).sort((a, b) => cost(b.t) - cost(a.t))[0]; if (tank) act = cast(3, { target: tank.id }); else if (kU && foes.filter(f => D(f, kU) <= 3).length >= 2) act = cast(3); }
        if (!act) { const th = foes.filter(u => onMyHalf(u) && !u.fixed && D(u, caster) <= 8).sort((a, b) => D(a, caster) - D(b, caster))[0]; if (th) { const y0 = th.y + (side === 'w' ? -2 : 2); for (const yy of [y0, y0 + (side === 'w' ? 1 : -1), th.y + (side === 'w' ? -1 : 1)]) { const sq = { x: th.x, y: yy }; if (!sim.can(side, { type: 'skill', slot: 1, x: sq.x, y: sq.y })) { act = cast(1, { x: sq.x, y: sq.y }); break; } } } }
      }
      if (act) return act;
      if (kU && R.skills.some(a => a.where === 'out') && (st.tick - (B.lastOrder || 0) >= 6)) {   // steer the King: at the nearest enemy piece, else with his army
        const near = foes.filter(e => !e.fixed && D(e, kU) <= 7).sort((a, b) => D(a, kU) - D(b, kU))[0], cx = forward.length ? Math.round(forward.reduce((t, u) => t + u.x, 0) / forward.length) : kU.x, cy = forward.length ? Math.round(forward.reduce((t, u) => t + u.y, 0) / forward.length) : kU.y;
        const goal = near ? { x: near.x, y: near.y } : { x: cx, y: cy }; if (!kU.goal || kU.goal.x !== goal.x || kU.goal.y !== goal.y) { B.lastOrder = st.tick; const res = sim.command(side, { type: 'kingOrder', x: goal.x, y: goal.y }); if (res.ok) return res; }
      }
      return null;
    };
    B.think = (sim, side) => {
      const st = sim.st, K = sim.K; if (st.over || st.tick < B.next) return null;
      B.next = st.tick + every + (lv === 'hard' ? 0 : Math.floor(r() * 4));
      if (K.POWERED_ROYALS && lv !== 'easy') { const rr = B.royalThink(sim, side); if (rr) return rr; }
      const mat = st.mat[side] / K.MAT_PTS, reserve = lv === 'easy' ? Math.floor(r() * 3) : lv === 'hard' ? 0 : lv === 'normal' ? Math.floor(r() * 3) : Math.floor(r() * 2), hard = lv === 'hard';
      const mine = u => u.side === side && !u.king, foe = u => u.side !== side;
      const spot = (rad, pred) => { let best = null, bc = 0; for (let x = 0; x < K.W; x++) for (let y = 0; y < K.H; y++) { const c = st.units.filter(u => pred(u) && Math.max(Math.abs(u.x - x), Math.abs(u.y - y)) <= rad).length; if (c > bc) { bc = c; best = [x, y]; } } return { best, count: bc }; };
      const bestCell = score => { let best = null, bs = 0; for (let x = 0; x < K.W; x++) for (let y = 0; y < K.H; y++) { const v = score(x, y); if (v > bs) { bs = v; best = [x, y]; } } return { best, score: bs }; };
      const engaged = u => st.units.some(v => v.side !== side && Math.max(Math.abs(v.x - u.x), Math.abs(v.y - u.y)) <= 3) || st.towers.some(t => t.side !== side && t.hp > 0 && Math.max(Math.max(t.x0 - u.x, 0, u.x - (t.x0 + t.w - 1)), Math.max(t.y0 - u.y, 0, u.y - (t.y0 + t.h - 1))) <= 3);
      const inFight = u => mine(u) && engaged(u);                          // support spells are only worth it for pieces that are actually fighting
      const spellSpot = (c, info) => {
        if (lv === 'normal' && r() < 0.4) return null;                          // Normal reacts a little late; Hard does not
        if (c === 'surge') { const sp = spot(info.r, inFight); return sp.count >= (hard ? 4 : 3) ? sp.best : null; }
        if (c === 'stampede') { const sp = spot(info.r, inFight); return sp.count >= (hard ? 6 : 5) ? sp.best : null; }
        if (c === 'haste') { const sp = spot(info.r, inFight); return sp.count >= (hard ? 5 : 4) ? sp.best : null; }
        if (c === 'zug') { const sp = spot(info.r, foe); return sp.count >= (hard ? 4 : 3) ? sp.best : null; }
        if (c === 'sanct') { const q = bestCell((x, y) => { const g = st.units.filter(u => mine(u) && u.hp < u.maxhp && Math.max(Math.abs(u.x - x), Math.abs(u.y - y)) <= 1); return g.length >= 2 ? g.reduce((t, u) => t + Math.min(info.heal, u.maxhp - u.hp), 0) : 0; }); return q.score >= (hard ? 4 : 5) ? q.best : null; }
        if (c === 'skewer') {
          const q = bestCell((x, y) => { const lo = y - (info.len - 1) / 2, hi = y + (info.len - 1) / 2, g = st.units.filter(u => foe(u) && u.x === x && u.y >= lo && u.y <= hi); return g.length >= 2 ? g.reduce((t, u) => t + (u.hp <= info.dmg ? costT(u.t) : 1), 0) : 0; });
          return q.score >= (hard ? 4 : 5) ? q.best : null;
        }
        return null;
      };
      const opts = [];
      st.hands[side].hand.forEach((c, i) => {
        const info = CARDS[c]; if (st.premoves.some(p => p.side === side && p.card === c)) return;       // that card is already waiting for its square
        if (!IMPLEMENTED.includes(c) || !(info.cost + reserve <= mat || (mat >= K.MAT_MAX && info.cost <= mat))) return;
        if (info.kind === 'spell') { if (lv === 'easy') return; const at = spellSpot(c, info); if (at) opts.push({ c, i, at }); }
        else opts.push({ c, i });
      });
      const threat0 = st.units.some(u => u.side !== side && (side === 'w' ? u.y < K.RIVER_Y : u.y > K.RIVER_Y));
      if ((hard || (lv === 'normal' && r() < 0.7)) && !threat0) {            // Hard (and Normal, half the time) saves for the best card instead of spending on whatever is cheap
        const WIN = ['n', 'r', WAZ, MORTAR, ALF, CAMEL], wish = st.hands[side].hand.filter(c => IMPLEMENTED.includes(c) && CARDS[c].kind !== 'spell').sort((a, b) => (WIN.includes(b) ? 1 : 0) - (WIN.includes(a) ? 1 : 0) || CARDS[b].cost - CARDS[a].cost)[0];
        if (wish && CARDS[wish].cost > mat && mat < K.MAT_MAX - 1) { const keep = opts.filter(o => o.at); if (!keep.length) return null; opts.length = 0; keep.forEach(o => opts.push(o)); }
      }
      if (!opts.length) return null;
      const threat = st.units.filter(u => u.side !== side && (side === 'w' ? u.y < K.RIVER_Y : u.y > K.RIVER_Y)).sort((a, b) => Math.abs(a.y - (side === 'w' ? 0 : K.H - 1)) - Math.abs(b.y - (side === 'w' ? 0 : K.H - 1)))[0];
      const DEFENDERS = ['p', 'ph', BER, 'phb', CANNON, NIT, 'q', WAZ], WINCONS = ['n', 'r', WAZ, MORTAR, ALF, CAMEL];
      const weight = o => { if (o.at) return 3; if (!hard) return lv === 'normal' ? 1 + CARDS[o.c].cost : 1; return threat ? (DEFENDERS.includes(o.c) ? (o.c === CANNON || o.c === NIT ? 3 : 2) : 0.5) : (WINCONS.includes(o.c) ? 2.5 : 1); };   // Hard plays to the situation: defenders when pressed, win conditions when not
      const total = opts.reduce((t, o) => t + weight(o), 0); let roll = r() * total, pick = opts[opts.length - 1]; for (const o of opts) { roll -= weight(o); if (roll < 0) { pick = o; break; } }
      if (pick.at) { const res = sim.command(side, { type: 'deploy', slot: pick.i, x: pick.at[0], y: pick.at[1] }); if (res.ok) { B.played++; return res; } B.failed++; return null; }
      const laneOf = x => (x <= 3 ? 'left' : x >= 7 ? 'right' : 'mid');
      const lane = threat ? laneOf(threat.x) : ['left', 'right', 'mid'][Math.floor(r() * 3)];
      const front = ['p', 'ph', BER, 'phb', CANNON, MORTAR].includes(pick.c), dir = side === 'w' ? 1 : -1, base = side === 'w' ? 0 : K.H - 1;
      const rows = []; for (let k = 0; k < K.RIVER_Y; k++) rows.push(front ? base + dir * (K.RIVER_Y - 1 - k) : base + dir * (1 + k));   // pawns and buildings start nearest the river, others from the back
      const xs = LANES[pick.c === MORTAR ? (r() < 0.5 ? 'left' : 'right') : lane].slice().sort(() => r() - 0.5).concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      if (lv === 'easy' && r() < 0.35) { xs.length = 0; for (let k = 0; k < 11; k++) xs.push(Math.floor(r() * K.W)); rows.sort(() => r() - 0.5); }   // Easy sometimes just drops a card anywhere
      for (const y of rows) for (const x of xs) {
        if (!(y >= 0 && y < K.H) || (side === 'w' ? y >= K.RIVER_Y : y <= K.RIVER_Y)) continue;
        const res = sim.command(side, { type: 'deploy', slot: pick.i, x, y }); if (res.ok) { B.played++; return res; }
      }
      B.failed++; return null;
    };
    return B;
  }
  return { create, replay, bot, botDeck, botRoyal, TUNE, ROYALS, ROYAL_IDS, foresightDelay, IMPLEMENTED, CONSTANTS: K0, DEFS, KING, MOVES_INFO: { b: 'diag', r: 'orth', q: 'all', n: 'knight', [CAMEL]: 'camel' }, CARDS, CARD_IDS, ORDERS, isPawnT, MOVE_TYPES, FOCUS_TYPES, SPELLS, DEFAULT_DECK, KN };
})();
if (typeof module !== 'undefined') module.exports = Royale;
