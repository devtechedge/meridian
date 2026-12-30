import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBlastFalloffDamage,
  isSegmentSmokeOccluded,
  stepGrenadeKinematics,
} from './BallisticsRuntime';
import {
  canActivateScorestreak,
  computeReconDronePose,
  selectNearestTurretTarget,
  stepOrbitalRodKinematics,
} from './ScorestreakRuntime';
import { buildSortedScoreboard, yawToCompassDeg } from '../core/HudSnapshotBuilder';
import { KillcamDirector } from '../core/KillcamDirector';

test('stepGrenadeKinematics bounces off floor and walls and triggers detonation on fuse expiry', () => {
  const state = {
    pos: { x: 19.6, y: 0.2, z: 0 },
    vel: { x: 10, y: -5, z: 0 },
    fuse: 0.2,
    bounces: 0,
  };
  const step1 = stepGrenadeKinematics(state, 0.1, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 });
  assert.equal(step1.detonate, false);
  assert.equal(step1.bounced, true);
  assert.ok(state.vel.x < 0);
  assert.ok(state.pos.y >= 0.12);

  const step2 = stepGrenadeKinematics(state, 0.1, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 });
  assert.equal(step2.detonate, true);
});

test('isSegmentSmokeOccluded and computeBlastFalloffDamage compute accurate values', () => {
  const smoke = [{ x: 0, y: 1, z: 0, radius: 3, remaining: 5 }];
  assert.equal(isSegmentSmokeOccluded({ x: -10, y: 1, z: 0 }, { x: 10, y: 1, z: 0 }, smoke), true);
  assert.equal(isSegmentSmokeOccluded({ x: -10, y: 1, z: 8 }, { x: 10, y: 1, z: 8 }, smoke), false);

  assert.equal(computeBlastFalloffDamage(0, 6, 150), 150);
  assert.equal(computeBlastFalloffDamage(6, 6, 150), 0);
  assert.ok(computeBlastFalloffDamage(3, 6, 150) > 0 && computeBlastFalloffDamage(3, 6, 150) < 150);
});

test('ScorestreakRuntime handles recon patrol, turret targeting, orbital impact, and activation threshold', () => {
  const poseA = computeReconDronePose(0, 26, 21);
  assert.equal(Math.round(poseA.pos.x), 26);
  assert.equal(poseA.pos.y, 21);

  const tgt = selectNearestTurretTarget(
    { x: 0, y: 0, z: 0 },
    'helio',
    [
      { id: 'ally', faction: 'helio', alive: true, pos: { x: 2, y: 0, z: 0 } },
      { id: 'dead', faction: 'brine', alive: false, pos: { x: 1, y: 0, z: 0 } },
      { id: 'far', faction: 'brine', alive: true, pos: { x: 18, y: 0, z: 0 } },
      { id: 'near', faction: 'brine', alive: true, pos: { x: 8, y: 0, z: 0 } },
    ],
    26
  );
  assert.equal(tgt?.id, 'near');

  const waiting = stepOrbitalRodKinematics(50, 0.5, 0.2, 80);
  assert.equal(waiting.detonate, false);
  assert.equal(waiting.y, 50);

  const impact = stepOrbitalRodKinematics(5, 0, 0.1, 80);
  assert.equal(impact.detonate, true);
  assert.equal(impact.y, 0.35);

  assert.equal(canActivateScorestreak(100, 'recon_drone'), false);
  assert.equal(canActivateScorestreak(1200, 'orbital_strike'), true);
});

test('KillcamDirector manages playback clock and HUD snapshots', () => {
  const dir = new KillcamDirector();
  assert.equal(
    dir.start({
      frames: [],
      isFinal: false,
      killerId: 'b1',
      killerName: 'KESTREL',
      killerFaction: 'brine',
      weaponName: 'AR-41',
      isHeadshot: true,
    }),
    false
  );

  const ok = dir.start({
    frames: [
      { t: 10, entities: [], shots: [] },
      { t: 12, entities: [], shots: [] },
      { t: 14, entities: [], shots: [] },
    ],
    isFinal: false,
    killerId: 'b1',
    killerName: 'KESTREL',
    killerFaction: 'brine',
    weaponName: 'AR-41',
    isHeadshot: true,
    playbackRate: 1,
  });
  assert.equal(ok, true);
  const hud = dir.getHudState();
  assert.equal(hud.canSkip, true);
  assert.equal(hud.duration, 4);

  const mid = dir.advance(2);
  assert.equal(mid.done, false);
  assert.equal(mid.currentT, 12);
  const end = dir.advance(3);
  assert.equal(end.done, true);
});

test('HudSnapshotBuilder filters infected, sorts scoreboard, and normalizes compass degrees', () => {
  const board = buildSortedScoreboard([
    { id: 'inf1', name: 'INF', faction: 'brine', isPlayer: false, isInfected: true, kills: 99, deaths: 0, assists: 0, score: 9999, captures: 0, headshots: 0, alive: true, streak: 0, archetype: 'rusher' },
    { id: 'b1', name: 'B1', faction: 'brine', isPlayer: false, isInfected: false, kills: 5, deaths: 2, assists: 0, score: 500, captures: 0, headshots: 1, alive: true, streak: 2, archetype: 'anchor' },
    { id: 'p1', name: 'YOU', faction: 'helio', isPlayer: true, isInfected: false, kills: 8, deaths: 1, assists: 1, score: 950, captures: 1, headshots: 3, alive: true, streak: 4, archetype: 'breacher' },
  ]);
  assert.equal(board.length, 2);
  assert.equal(board[0].id, 'p1');
  assert.equal(board[0].archetype, undefined);
  assert.equal(board[1].archetype, 'anchor');
  assert.equal(yawToCompassDeg(0), 0);
  assert.equal(yawToCompassDeg(-Math.PI / 2), 90);
});
