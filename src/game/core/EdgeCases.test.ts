import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeAudioOcclusion } from '../audio/occlusion';
import {
  addShotBarrelHeat,
  computeReloadChoreography,
  stepBarrelHeat,
} from '../combat/WeaponRigController';
import { DEFAULT_KEYBINDS, findKeybindConflicts } from './InputManager';
import { clampScreenWarning, ndcToWorldMarker } from './HudProjector';
import { boxDefToAABB } from './Physics';
import { KillConfirmedMode } from '../modes/KillConfirmedMode';
import { RangeMode } from '../modes/RangeMode';
import { validateAndMigrateProfile } from '../storage/Persistence';

describe('Core & Edge-Case Regression Suite', () => {
  it('audio occlusion keeps unobstructed line-of-sight at full clarity', () => {
    const wall = boxDefToAABB({
      id: 'w1',
      x: 20,
      y: 0,
      z: 0,
      w: 2,
      h: 4,
      d: 4,
      material: 'concrete',
    });
    const occ = computeAudioOcclusion({ x: 0, y: 1.5, z: 0 }, { x: 8, y: 1.5, z: 0 }, [wall]);
    assert.equal(occ.gainScale, 1);
    assert.ok(occ.lowPassHz >= 16000);
  });

  it('audio occlusion muffles sound traversing solid concrete walls', () => {
    const wall = boxDefToAABB({
      id: 'w1',
      x: 5,
      y: 0,
      z: 0,
      w: 2,
      h: 5,
      d: 8,
      material: 'concrete',
    });
    const occ = computeAudioOcclusion({ x: 0, y: 1.5, z: 0 }, { x: 10, y: 1.5, z: 0 }, [wall]);
    assert.ok(occ.gainScale < 0.8);
    assert.ok(occ.lowPassHz < 8000);
  });

  it('default keybinds ship with zero conflicts', () => {
    const conflicts = findKeybindConflicts(DEFAULT_KEYBINDS);
    const conflictingActions = Object.values(conflicts).filter((list) => list && list.length > 0);
    assert.equal(conflictingActions.length, 0);
  });

  it('detects duplicate keybind assignments accurately', () => {
    const custom = { ...DEFAULT_KEYBINDS, melee: DEFAULT_KEYBINDS.reload };
    const conflicts = findKeybindConflicts(custom);
    assert.ok(conflicts.melee?.includes('reload'));
    assert.ok(conflicts.reload?.includes('melee'));
  });

  it('KillConfirmedMode clamps team score cleanly at target score', () => {
    const kc = new KillConfirmedMode(10, 120);
    for (let i = 0; i < 15; i++) {
      const t = kc.spawnTag('brine', { x: i, y: 0, z: 0 });
      kc.collectTag(t.id, 'helio', true);
    }
    const snap = kc.step(0);
    assert.equal(snap.scoreHelio, 10);
    assert.equal(kc.getPlayerTagCounts().confirmed, 15);
  });

  it('KillConfirmedMode ignores negative/zero tag TTL after step', () => {
    const kc = new KillConfirmedMode(20, 120);
    kc.spawnTag('brine', { x: 0, y: 0, z: 0 }, 0.05);
    kc.step(0.1);
    assert.equal(kc.getTags().length, 0);
  });

  it('RangeMode free mode ignores drill shots and tracking updates', () => {
    const rm = new RangeMode();
    rm.recordShot();
    rm.recordTrackingFrame(0.5, true);
    rm.recordRecoilSample(0.2, 0.2);
    const s = rm.getStats();
    assert.equal(s.drillShots, 0);
    assert.equal(s.drillScore, 0);
    assert.equal(s.recoilPlot, undefined);
  });

  it('RangeMode handles empty recoil/tracking accuracy cleanly without NaN', () => {
    const rm = new RangeMode();
    rm.setDrill('tracking');
    assert.equal(rm.getAccuracyPct(), 0);
    rm.setDrill('recoil');
    assert.equal(rm.getAccuracyPct(), 0);
    rm.setDrill('flick');
    assert.equal(rm.getAccuracyPct(), 0);
  });

  it('HudProjector handles exact viewport boundary edge cleanly', () => {
    const m = ndcToWorldMarker('edge', { x: 1, y: -1, z: 0 }, { x: 6, y: 0, z: 8 }, { x: 0, y: 0, z: 0 }, 'E', 'white');
    assert.ok(m !== null);
    assert.equal(m.sx, 1);
    assert.equal(m.sy, 1);
    assert.equal(m.distance, 10);
    const clamped = clampScreenWarning({ x: -1, y: 1, z: 0 }, 3.4);
    assert.equal(clamped.sx, 0.12);
    assert.equal(clamped.sy, 0.15);
    assert.equal(clamped.distance, 3);
  });

  it('WeaponRigController choreography keeps SR/SG/LMG/PISTOL values finite across full sweep', () => {
    for (const cls of ['AR', 'BR', 'SMG', 'SG', 'LMG', 'SR', 'PISTOL'] as const) {
      for (let i = 0; i <= 10; i++) {
        const pose = computeReloadChoreography(cls, i / 10);
        assert.ok(Number.isFinite(pose.tiltZ) && Number.isFinite(pose.tiltX));
        assert.ok(Number.isFinite(pose.dropY) && Number.isFinite(pose.boltOffsetZ));
      }
    }
  });

  it('barrel heat handles negative dt safely without increasing heat', () => {
    const h = addShotBarrelHeat(0.2, 'LMG');
    assert.ok(h > 0.2);
    assert.equal(stepBarrelHeat(h, -1), h);
    assert.equal(stepBarrelHeat(h, 0), h);
  });

  it('Persistence sanitizes negative/overflow weaponStats and rangeBestScores', () => {
    const p = validateAndMigrateProfile({
      career: {
        weaponStats: {
          ar41_vexor: { shots: -10, hits: 5, headshots: 2 },
        },
        rangeBestScores: [
          { drillId: 'invalid', score: 9999, accuracyPct: 90, dateIso: '2026-01-01' },
          { drillId: 'flick', score: 500, accuracyPct: 180, dateIso: '2026-12-01' },
        ],
      },
    });
    assert.deepEqual(p.career.weaponStats?.ar41_vexor, { shots: 0, hits: 0, headshots: 0 });
    assert.equal(p.career.rangeBestScores?.length, 1);
    assert.equal(p.career.rangeBestScores?.[0]?.accuracyPct, 100);
  });
});
