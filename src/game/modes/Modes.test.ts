import assert from 'node:assert/strict';
import test from 'node:test';
import { DominationMode } from './DominationMode';
import { HardpointMode } from './HardpointMode';
import { RangeMode } from './RangeMode';
import {
  SurvivalMode,
  computeWaveSpawnQuota,
  getInfectedProfile,
  rollInfectedType,
} from './SurvivalMode';
import { TdmMode } from './TdmMode';

test('TdmMode increments scores on opposing faction kills and ends at target score', () => {
  const tdm = new TdmMode(2, 60);
  tdm.onKill({ killerFaction: 'helio', victimFaction: 'helio', killerIsPlayer: true, isHeadshot: false });
  assert.equal(tdm.step(1).scoreHelio, 0);

  tdm.onKill({ killerFaction: 'helio', victimFaction: 'brine', killerIsPlayer: true, isHeadshot: true });
  assert.equal(tdm.checkVictory().ended, false);

  tdm.onKill({ killerFaction: 'helio', victimFaction: 'brine', killerIsPlayer: false, isHeadshot: false });
  assert.deepEqual(tdm.checkVictory(), { ended: true, winner: 'helio' });
});

test('DominationMode captures flags, detects contested state, and awards tick points', () => {
  const dom = new DominationMode([{ id: 'A', x: 0, y: 0, z: 0, radius: 5 }], 10, 120);
  const helio = [{ id: 'p', faction: 'helio' as const, x: 0, z: 0, alive: true, isPlayer: true }];
  for (let i = 0; i < 6; i++) dom.step(1.0, helio);
  const snap = dom.step(0, helio);
  assert.equal(snap.objectives[0].owner, 'helio');
  assert.ok(snap.scoreHelio >= 1);

  const contested = [
    ...helio,
    { id: 'b', faction: 'brine' as const, x: 1, z: 0, alive: true, isPlayer: false },
  ];
  assert.equal(dom.step(0.5, contested).objectives[0].owner, 'contested');
});

test('HardpointMode awards active hill points and rotates after 45 seconds', () => {
  const hp = new HardpointMode(
    [
      { id: 'hp1', label: 'P1', x: 0, y: 0, z: 0, radius: 6 },
      { id: 'hp2', label: 'P2', x: 20, y: 0, z: 0, radius: 6 },
    ],
    20,
    180
  );
  const actor = [{ id: 'p', faction: 'helio' as const, x: 0, z: 0, alive: true, isPlayer: true }];
  const s1 = hp.step(1.1, actor);
  assert.equal(s1.scoreHelio, 1);
  assert.equal(s1.objectives[0].active, true);
  assert.equal(s1.objectives[1].next, true);

  // Advance past rotation window
  const s2 = hp.step(45, []);
  assert.equal(s2.objectives[1].active, true);
});

test('SurvivalMode rolls infected archetypes by wave and scales spawn quota/HP', () => {
  assert.equal(rollInfectedType(1, 0.99), 'runner');
  assert.equal(rollInfectedType(2, 0.7), 'crawler');
  assert.equal(rollInfectedType(3, 0.9), 'brute');
  assert.ok(getInfectedProfile('brute', 4).hp > getInfectedProfile('brute', 1).hp);
  assert.ok(computeWaveSpawnQuota(5) > computeWaveSpawnQuota(1));
  assert.equal(computeWaveSpawnQuota(20), 36);

  const surv = new SurvivalMode();
  surv.onKill({ killerFaction: 'helio', victimFaction: 'brine', killerIsPlayer: true, isHeadshot: true });
  assert.equal(surv.step().credits, 630);
  assert.equal(surv.spendCredits(200), true);
  assert.equal(surv.spendCredits(900), false);
  surv.setPlayerAlive(false);
  assert.deepEqual(surv.checkVictory(), { ended: true, winner: 'brine' });
});

test('RangeMode tracks rolling 3-second DPS window and headshots', () => {
  const range = new RangeMode();
  range.recordHit(60, 'head', 15);
  range.recordHit(30, 'upper_torso', 20);
  assert.equal(range.getStats().hits, 2);
  assert.equal(range.getStats().headshots, 1);
  assert.equal(range.getStats().dps, 30);

  // Advance past 3s rolling window
  range.step(3.5);
  assert.equal(range.getStats().dps, 0);
  assert.equal(range.checkVictory().ended, false);
});
