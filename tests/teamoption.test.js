exports.name = 'team trait option card: shown only for team games in modes that support it';
exports.run = async t => {
  const p = await t.open(), pg = p.pg;
  const vis = (mode, teams, t8) => pg.evaluate(([m, tm, t8]) => {
    $('modeSel').value = m; $('modeSel').dispatchEvent(new Event('change')); $('teamsChk').checked = tm; $('teamsChk').dispatchEvent(new Event('change'));
    if (t8) { $('teams8Sel').value = t8; $('teams8Sel').dispatchEvent(new Event('change')); }
    return !$('gsTeamTrait').classList.contains('hidden'); }, [mode, teams, t8]);
  t.eq(await vis('fourplayer', false), false, '4-player without teams: no team trait card'); t.eq(await vis('fourplayer', true), true, '4-player with 2v2 teams: the card shows');
  t.eq(await vis('fourcrazy', true), true, '4-player Crazyhouse with teams: shows'); t.eq(await vis('fouralice', true), false, 'Alice 4-player: not supported, hidden');
  t.eq(await vis('standard', false), false, 'two-player chess: hidden'); t.eq(await vis('eight', false, 'ffa'), false, '8-player free-for-all: hidden');
  t.eq(await vis('eight', false, 'sides'), true, '8-player with teams: shows'); t.eq(await vis('bughouse', false), false, 'Bughouse: not supported yet, hidden');
  const gs = await pg.evaluate(() => { $('modeSel').value = 'fourplayer'; $('modeSel').dispatchEvent(new Event('change')); $('teamTraitChk').checked = true; return readGS().teamTrait; }); t.eq(gs, true, 'the choice is part of the game settings');
  t.eq(p.errs, [], 'no errors'); await p.close();
};
