import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canActivateScorestreak,
  getNextScorestreakProgress,
  getScorestreakReadiness,
} from '../combat/ScorestreakRuntime';
import { MAP_LIST } from '../data/maps';
import {
  SurvivalMode,
  TURRET_REPAIR_COST,
  isOutageWave,
} from '../modes/SurvivalMode';
import {
  applyMatchToProfile,
  createDefaultProfile,
  upsertRangeBestScore,
  validateAndMigrateProfile,
} from '../storage/Persistence';
import { Vec3 } from '../types';
import { boxDefToAABB, destructibleToAABB, resolvePlayerPhysics, sampleFloorHeight } from './Physics';

function assertFiniteVec(v: Vec3, label: string): void {
  assert.ok(Number.isFinite(v.x), `${label}.x must be finite`);
  assert.ok(Number.isFinite(v.y), `${label}.y must be finite`);
  assert.ok(Number.isFinite(v.z), `${label}.z must be finite`);
}

describe('SimulationSoak & Cross-System Integration', () => {
  it('runs a deterministic 300-tick headless physics soak across all 4 combat maps without NaN or bounds escape', () => {
    const dt = 1 / 60;
    for (const mapDef of MAP_LIST) {
      const colliders = [
        ...mapDef.solids.map((s) => boxDefToAABB(s)),
        ...mapDef.destructibles.map((d) => destructibleToAABB(d)),
      ];
      assert.ok(mapDef.spawnsHelio.length > 0, `${mapDef.id} needs Helio spawns`);
      assert.ok(mapDef.spawnsBrine.length > 0, `${mapDef.id} needs Brine spawns`);

      // Verify every spawn rests on finite, non-NaN floor height inside map bounds
      for (const sp of [...mapDef.spawnsHelio, ...mapDef.spawnsBrine]) {
        assertFiniteVec(sp, `${mapDef.id} spawn`);
        assert.ok(sp.x >= mapDef.bounds.minX - 0.1 && sp.x <= mapDef.bounds.maxX + 0.1, `${mapDef.id} spawn X out of bounds`);
        assert.ok(sp.z >= mapDef.bounds.minZ - 0.1 && sp.z <= mapDef.bounds.maxZ + 0.1, `${mapDef.id} spawn Z out of bounds`);
        const floorY = sampleFloorHeight(sp.x, sp.z, sp.y + 0.5, colliders);
        assert.ok(Number.isFinite(floorY), `${mapDef.id} spawn floor must be finite`);
      }

      // 300-tick movement soak from first Helio spawn
      const pos: Vec3 = { ...mapDef.spawnsHelio[0] };
      let vy = 0;

      for (let tick = 0; tick < 300; tick++) {
        const angle = tick * 0.08;
        const dx = Math.cos(angle) * 5.8 * dt;
        const dz = Math.sin(angle) * 5.8 * dt;
        const res = resolvePlayerPhysics(
          pos,
          tick % 90 === 0 ? 7.2 : vy,
          dx,
          dz,
          0.38,
          1.75,
          dt,
          colliders,
          mapDef.bounds
        );
        pos.x = res.x;
        pos.y = res.y;
        pos.z = res.z;
        vy = res.vy;

        assertFiniteVec(pos, `${mapDef.id} tick ${tick} pos`);
        assert.ok(Number.isFinite(vy), `${mapDef.id} tick ${tick} vy finite`);
        assert.ok(pos.y >= -5 && pos.y <= 30, `${mapDef.id} tick ${tick} y escaped (${pos.y})`);
        assert.ok(
          pos.x >= mapDef.bounds.minX - 0.5 && pos.x <= mapDef.bounds.maxX + 0.5,
          `${mapDef.id} tick ${tick} x escaped (${pos.x})`
        );
        assert.ok(
          pos.z >= mapDef.bounds.minZ - 0.5 && pos.z <= mapDef.bounds.maxZ + 0.5,
          `${mapDef.id} tick ${tick} z escaped (${pos.z})`
        );
      }
    }
  });

  it('SurvivalMode unifies credits ledger, hit credits, turret repair cost, and outage waves', () => {
    const sm = new SurvivalMode();
    assert.equal(sm.getCredits(), 500);
    assert.equal(isOutageWave(1), false);
    assert.equal(isOutageWave(3), true);
    assert.equal(isOutageWave(6), true);

    assert.equal(sm.awardHitCredits(), 515);
    assert.equal(sm.spendCredits(TURRET_REPAIR_COST), true);
    assert.equal(sm.getCredits(), 365);
    assert.equal(sm.spendCredits(9999), false);
    assert.equal(sm.getCredits(), 365);

    sm.onKill({ killerIsPlayer: true, killerFaction: 'helio', victimFaction: 'brine', isHeadshot: true, infectedType: 'brute' });
    assert.ok(sm.getCredits() > 365);
    assert.equal(sm.advanceWave(), 2);
    assert.equal(sm.getWave(), 2);
  });

  it('Persistence preserves accessibility defaults, clamps weaponStatsDelta, and upserts range PB', () => {
    const migrated = validateAndMigrateProfile({
      settings: { captionsEnabled: true, highContrastOutlines: 'bad', reducedMotion: true },
      career: {
        weaponStats: {
          ar41_vexor: { shots: 10, hits: 99, headshots: 50 },
        },
      },
    });
    assert.equal(migrated.settings.captionsEnabled, true);
    assert.equal(migrated.settings.highContrastOutlines, false);
    assert.equal(migrated.settings.reducedMotion, true);
    assert.deepEqual(migrated.career.weaponStats?.ar41_vexor, {
      shots: 10,
      hits: 10,
      headshots: 10,
    });

    const base = createDefaultProfile();
    const { profile: afterMatch } = applyMatchToProfile(
      base,
      {
        victory: true,
        mode: 'KC',
        mapId: 'breakwater',
        playerKills: 12,
        playerDeaths: 4,
        playerHeadshots: 5,
        playerLongestStreak: 6,
        waveReached: 0,
        xpEarned: 1200,
      },
      { ar41_vexor: 12 },
      { ar41_vexor: { shots: 20, hits: 30, headshots: 40 } }
    );
    assert.deepEqual(afterMatch.career.weaponStats?.ar41_vexor, {
      shots: 20,
      hits: 20,
      headshots: 20,
    });

    const r1 = upsertRangeBestScore(afterMatch, {
      drillId: 'flick',
      score: 1200,
      accuracyPct: 80,
      dateIso: '2026-12-30',
    });
    assert.equal(r1.isNewBest, true);
    const r2 = upsertRangeBestScore(r1.profile, {
      drillId: 'flick',
      score: 1100,
      accuracyPct: 95,
      dateIso: '2026-12-30',
    });
    assert.equal(r2.isNewBest, false);
    const r3 = upsertRangeBestScore(r1.profile, {
      drillId: 'flick',
      score: 1200,
      accuracyPct: 88,
      dateIso: '2026-12-30',
    });
    assert.equal(r3.isNewBest, true);
    assert.equal(r3.profile.career.rangeBestScores?.[0]?.accuracyPct, 88);
  });

  it('ScorestreakRuntime merged helpers report readiness and next streak progress', () => {
    assert.equal(canActivateScorestreak(0, 'recon_drone'), false);
    assert.equal(canActivateScorestreak(400, 'recon_drone'), true);
    const ready = getScorestreakReadiness(650);
    assert.equal(ready.recon_drone, true);
    assert.equal(ready.auto_turret, true);
    assert.equal(ready.orbital_strike, false);
    const next = getNextScorestreakProgress(650);
    assert.equal(next.nextId, 'orbital_strike');
    assert.ok(next.remaining > 0 && next.ratio > 0 && next.ratio < 1);
    const maxed = getNextScorestreakProgress(9999);
    assert.equal(maxed.nextId, null);
    assert.equal(maxed.ratio, 1);
  });
});
