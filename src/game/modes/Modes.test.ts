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
  // 90 damage over clamped minimum 0.25s burst window = 360 DPS
  assert.equal(range.getStats().dps, 360);

  // After 1s, rolling denominator widens to 1.0s => 90 DPS
  range.step(1.0);
  assert.equal(range.getStats().dps, 90);

  // Advance past 3s rolling window
  range.step(2.5);
  assert.equal(range.getStats().dps, 0);
  assert.equal(range.checkVictory().ended, false);
});

test('DominationMode neutralizes at 0, decays partial progress, clamps score, and returns draw on tie', () => {
  const dom = new DominationMode([{ id: 'A', x: 0, y: 0, z: 0, radius: 5 }], 5, 10);
  const helio = [{ id: 'p', faction: 'helio' as const, x: 0, z: 0, alive: true, isPlayer: true }];
  const brine = [{ id: 'b', faction: 'brine' as const, x: 0, z: 0, alive: true, isPlayer: false }];

  // Capture to helio
  for (let i = 0; i < 6; i++) dom.step(1.0, helio);
  assert.equal(dom.step(0, helio).objectives[0].owner, 'helio');

  // Brine pushes progress down to <= 0 -> neutralizes flag!
  let neutralSeen = false;
  for (let i = 0; i < 10; i++) {
    const snap = dom.step(0.6, brine);
    if (snap.objectives[0].owner === 'neutral') neutralSeen = true;
  }
  assert.equal(neutralSeen, true);

  // Score clamps to targetScore even with large dt
  const domClamp = new DominationMode([{ id: 'A', x: 0, y: 0, z: 0, radius: 5 }], 5, 10);
  for (let i = 0; i < 5; i++) domClamp.step(1.0, helio);
  const snapClamp = domClamp.step(30, helio);
  assert.equal(snapClamp.scoreHelio, 5);

  // Timeout tie returns explicit 'draw'
  const domTie = new DominationMode([{ id: 'A', x: 0, y: 0, z: 0, radius: 5 }], 50, 1);
  domTie.step(2, []);
  assert.deepEqual(domTie.checkVictory(), { ended: true, winner: 'draw' });

  // Abandoned partial progress decays toward 0
  const domDecay = new DominationMode([{ id: 'A', x: 0, y: 0, z: 0, radius: 5 }], 50, 60);
  domDecay.step(1.0, helio);
  const partialBefore = domDecay.step(0, []).objectives[0].progress;
  domDecay.step(2.0, []);
  const partialAfter = domDecay.step(0, []).objectives[0].progress;
  assert.ok(partialBefore > 0 && partialAfter < partialBefore);
});

test('HardpointMode pauses match clock when occupied or contested and returns draw on timeout tie', () => {
  const hp = new HardpointMode(
    [{ id: 'hp1', label: 'P1', x: 0, y: 0, z: 0, radius: 6 }],
    50,
    10
  );
  const helio = [{ id: 'p', faction: 'helio' as const, x: 0, z: 0, alive: true, isPlayer: true }];
  const both = [
    ...helio,
    { id: 'b', faction: 'brine' as const, x: 1, z: 0, alive: true, isPlayer: false },
  ];

  const t0 = hp.step(2.0, helio).timeRemainingSec;
  assert.equal(t0, 10);
  const t1 = hp.step(2.0, both).timeRemainingSec;
  assert.equal(t1, 10);

  // Timeout tie when empty returns explicit 'draw'
  const hpTie = new HardpointMode([{ id: 'hp1', label: 'P1', x: 0, y: 0, z: 0, radius: 6 }], 50, 1);
  hpTie.step(2.0, []);
  assert.deepEqual(hpTie.checkVictory(), { ended: true, winner: 'draw' });
});

test('TdmMode returns explicit draw on timeout tie and clamps target score', () => {
  const tdmTie = new TdmMode(10, 1);
  tdmTie.step(2.0);
  assert.deepEqual(tdmTie.checkVictory(), { ended: true, winner: 'draw' });

  const tdmClamp = new TdmMode(1, 60);
  tdmClamp.onKill({ killerFaction: 'helio', victimFaction: 'brine', killerIsPlayer: true, isHeadshot: false });
  tdmClamp.onKill({ killerFaction: 'helio', victimFaction: 'brine', killerIsPlayer: true, isHeadshot: false });
  assert.equal(tdmClamp.step(0).scoreHelio, 1);
});

test('SurvivalMode awards archetype rewards, rejects invalid spendCredits, and syncs playerAlive from actors', () => {
  const surv = new SurvivalMode();
  const baseCredits = surv.step().credits ?? 0;
  surv.onKill({
    killerFaction: 'helio',
    victimFaction: 'brine',
    killerIsPlayer: true,
    isHeadshot: true,
    infectedType: 'brute',
  });
  const bruteReward = Math.round(getInfectedProfile('brute', 1).creditReward * 1.3);
  assert.equal(surv.step().credits, baseCredits + bruteReward);

  assert.equal(surv.spendCredits(-100), false);
  assert.equal(surv.spendCredits(0), false);
  assert.equal(surv.spendCredits(Number.NaN), false);
  assert.equal(surv.step().credits, baseCredits + bruteReward);

  surv.step(0.1, [{ id: 'p', faction: 'helio', x: 0, z: 0, alive: false, isPlayer: true }]);
  assert.deepEqual(surv.checkVictory(), { ended: true, winner: 'brine' });
});

