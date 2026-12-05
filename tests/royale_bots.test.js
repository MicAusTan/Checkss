// Chess Royale bots: random decks per match, spells by level, buildings near the river, Hard mode.
const Royale = require('../royale.js');
exports.name = 'royale bots: random decks, spells by level, building placement, Hard mode';
exports.run = async t => {
  const BER = '\u03c1', CANNON = '\u03c0', MORTAR = '\u03c5';
  const mk = (decks, seed) => Royale.create({ seed: seed || 1, decks, shuffle: false, cfg: { TOWERS_FIRE: false } });
  const D = Royale.DEFAULT_DECK;

  // ---- decks
  let bad = 0, spellsInEasy = 0, noCheap = 0, noHitter = 0; const seen = new Set(), seenHard = new Set();
  for (let seed = 1; seed <= 150; seed++) ['easy', 'normal', 'hard'].forEach(lv => {
    const d = Royale.botDeck(lv, seed);
    if (d.length !== 8 || new Set(d).size !== 8 || !d.every(c => Royale.CARDS[c])) bad++;
    try { Royale.create({ decks: { w: d, b: D } }); } catch (e) { bad++; }
    if (lv === 'easy') { if (d.some(c => Royale.CARDS[c].kind === 'spell')) spellsInEasy++; if (!d.some(c => ['p', 'ph', BER, 'phb'].includes(c))) noCheap++; if (!d.some(c => ['n', 'r', '\u03c8', MORTAR, '\u03be', '\u03b3'].includes(c))) noHitter++; seen.add(d.join()); }
    if (lv === 'hard') seenHard.add(d.join());
  });
  t.eq(bad, 0, 'every bot deck is 8 different known cards the sim accepts'); t.eq(spellsInEasy, 0, 'Easy decks carry no spells (Easy never casts them)');
  t.eq([noCheap, noHitter], [0, 0], 'Easy decks always have a cheap pawn card and a piece that can hit towers'); t.ok(seen.size > 30, 'Easy decks vary a lot from match to match'); t.ok(seenHard.size >= 4, 'Normal / Hard use several themed archetypes');
  t.eq(Royale.botDeck('easy', 7).join(), Royale.botDeck('easy', 7).join(), 'a seed always gives the same deck (replays and netplay stay in sync)');

  // ---- spells by level
  const withHand = (card, mine) => { const s = mk({ w: D, b: D }); s.st.hands.b.hand = [card, card, card, card]; s.st.mat.b = 99999; (mine || []).forEach(m => s._.place(m[0], m[1], m[2], m[3], { idle: true })); return s; };
  const think = (lv, s, tries) => { const b = Royale.bot(lv, 5); for (let i = 0; i < (tries || 40); i++) { b.think(s, 'b'); s.step(); } return s.st.spells.length + s.st.zones.length; };
  const column = [['w', 'n', 5, 5], ['w', 'n', 5, 8], ['w', 'n', 5, 11]];   // Knights (Health 2): a Skewer kills them
  { const s = withHand('skewer', column); think('hard', s, 60); t.ok(s.st.units.filter(u => u.side === 'w').length < 3, 'Hard casts a Skewer along a file with several enemy pieces on it, and it lands'); }
  { const s = withHand('skewer', column); think('easy', s, 200); t.ok(s.st.units.filter(u => u.side === 'w').length === 3, 'Easy never casts spells'); }
  { const s = withHand('skewer', column); think('normal', s, 200); t.ok(s.st.units.filter(u => u.side === 'w').length < 3, 'Normal casts it too (after a short delay)'); }
  // Surge/Haste only for pieces that are actually fighting
  const idleFour = [['b', 'q', 2, 14], ['b', 'q', 3, 14], ['b', 'r', 2, 15], ['b', 'b', 3, 15]];
  { const s = withHand('surge', idleFour); const b = Royale.bot('hard', 3); for (let i = 0; i < 30; i++) { b.think(s, 'b'); s.step(); } t.eq(s.st.spells.length, 0, 'Surge is not wasted on a cluster that is not fighting'); }
  { const s = withHand('surge', idleFour.concat([['w', 'p', 2, 12]])); const b = Royale.bot('hard', 3); let cast = false; for (let i = 0; i < 30; i++) { b.think(s, 'b'); if (s.st.spells.length) cast = true; s.step(); } t.ok(cast || s.st.hands.b.hand[0] !== 'surge', 'but is cast once they are in a fight'); }
  // Sanctuary needs hurt pieces
  { const s = withHand('sanct', idleFour); s.st.units.filter(u => u.side === 'b').forEach(u => { u.hp = 1; }); const b = Royale.bot('hard', 3); let cast = false; for (let i = 0; i < 30; i++) { b.think(s, 'b'); if (s.st.spells.length) cast = true; s.step(); } t.ok(cast || s.st.hands.b.hand[0] !== 'sanct', 'Sanctuary is cast on a hurt cluster'); }

  // ---- buildings near the river
  { const s = mk({ w: D, b: D }); s.st.hands.b.hand = [CANNON, CANNON, CANNON, CANNON]; s.st.mat.b = 99999; const b = Royale.bot('hard', 2); for (let i = 0; i < 300 && !s.st.units.some(u => u.t === CANNON); i++) { b.think(s, 'b'); s.step(); }
    const c = s.st.units.find(u => u.t === CANNON); t.ok(!!c && c.side === 'b' && c.y > 9 && c.y <= 12, 'a bot puts a Cannon on its own side of the river, close to it'); }
  { const s = mk({ w: D, b: D }); s.st.hands.b.hand = [MORTAR, MORTAR, MORTAR, MORTAR]; s.st.mat.b = 99999; const b = Royale.bot('normal', 2); for (let i = 0; i < 60 && !s.st.units.some(u => u.t === MORTAR); i++) { b.think(s, 'b'); s.step(); }
    const m = s.st.units.find(u => u.t === MORTAR); t.ok(!!m && (m.x <= 3 || m.x >= 7), 'a bot puts a Mortar on a flank, where the Bastions are'); }

  // ---- whole matches finish with random decks at every level
  const lvls = ['easy', 'normal', 'hard']; let finished = 0, failedPlays = 0, total = 0;
  for (let i = 0; i < 9; i++) { const lw = lvls[i % 3], lb = lvls[Math.floor(i / 3)], seed = 40 + i; const s = Royale.create({ seed, decks: { w: Royale.botDeck(lw, seed + 2), b: Royale.botDeck(lb, seed + 3) } }); const bw = Royale.bot(lw, seed + 1), bb = Royale.bot(lb, seed + 101); let n = 0; while (!s.st.over && n < 9000) { bw.think(s, 'w'); bb.think(s, 'b'); s.step(); n++; } total++; if (s.st.over) finished++; failedPlays += bw.failed + bb.failed; }
  t.eq(finished, total, 'bot-vs-bot matches between every pair of levels finish');
  // ---- Hard is stronger than Easy and Normal (same deck for both, sides alternated)
  const play = (a, b, seed) => { const s = Royale.create({ seed, decks: { w: D, b: D } }); const bw = Royale.bot(a, seed + 1), bb = Royale.bot(b, seed + 101); let n = 0; while (!s.st.over && n < 9000) { bw.think(s, 'w'); bb.think(s, 'b'); s.step(); n++; } return s.st.winner; };
  [['hard', 'easy'], ['hard', 'normal']].forEach(([a, b]) => { let aw = 0, g = 0; for (let seed = 1; seed <= 20; seed++) { if (play(a, b, seed) === 'w') aw++; if (play(b, a, seed + 500) === 'b') aw++; g += 2; } t.ok(aw / g >= 0.6, a + ' beats ' + b + ' clearly with the same deck (' + aw + ' of ' + g + ')'); });
};
