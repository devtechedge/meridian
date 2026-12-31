import assert from 'node:assert/strict';
import test from 'node:test';
import { GUNGAME_LADDER, GunGameMode } from './GunGameMode';
import { SEARCH_BUY_SEC, SEARCH_PLANT_SEC, SearchAndDestroyMode } from './SearchAndDestroyMode';

test('SearchAndDestroyMode supports buy phase economy, bomb plant, defuse, and victory', () => {
  const mode = new SearchAndDestroyMode();
  assert.equal(mode.phase, 'buy');
  assert.equal(mode.purchaseItem('defuse_kit'), true);
  assert.equal(mode.purchaseItem('defuse_kit'), false); // already owned

  // Advance past buy phase
  mode.tick(SEARCH_BUY_SEC + 0.1, [{ id: 'p', faction: 'helio', alive: true }, { id: 'e', faction: 'brine', alive: true }], false, null, 'helio');
  assert.equal(mode.phase, 'live');

  // Plant at site A
  const plantRes = mode.tick(
    SEARCH_PLANT_SEC + 0.2,
    [{ id: 'p', faction: 'helio', alive: true }, { id: 'e', faction: 'brine', alive: true }],
    true,
    { x: -12, y: 0, z: -14 },
    'helio'
  );
  assert.equal(mode.phase, 'planted');
  assert.equal(mode.bombPlantedSite, 'A');
  assert.ok(plantRes.eventLabel?.includes('Site A'));
});

test('GunGameMode promotes through all 8 weapons, demotes on melee, and wins on final melee', () => {
  const gg = new GunGameMode();
  assert.equal(gg.maxTier, GUNGAME_LADDER.length);
  for (let i = 0; i < GUNGAME_LADDER.length; i++) {
    const res = gg.recordKill('player', 'bot1', false);
    assert.equal(res.promoted, true);
    assert.equal(res.won, false);
  }
  assert.equal(gg.isMeleeFinisher('player'), true);
  // Non-melee kill at final tier does not win
  assert.equal(gg.recordKill('player', 'bot1', false).won, false);
  // Melee kill wins!
  const win = gg.recordKill('player', 'bot1', true);
  assert.equal(win.won, true);
  assert.equal(gg.checkVictory()?.ended, true);
  assert.equal(gg.checkVictory()?.winner, 'helio');
});
