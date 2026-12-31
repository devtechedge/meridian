import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RANGE_DRILL_DURATIONS, RangeMode } from './RangeMode';

describe('RangeMode drills', () => {
  it('configures timed durations for flick, tracking, and recoil drills', () => {
    const rm = new RangeMode();
    assert.equal(rm.getDrillId(), 'free');
    rm.setDrill('flick');
    assert.equal(rm.getStats().drillTimeRemainingSec, RANGE_DRILL_DURATIONS.flick);
    rm.setDrill('tracking');
    assert.equal(rm.getStats().drillTimeRemainingSec, RANGE_DRILL_DURATIONS.tracking);
    rm.setDrill('recoil');
    assert.equal(rm.getStats().drillTimeRemainingSec, RANGE_DRILL_DURATIONS.recoil);
  });

  it('scores flick combos, headshot bonuses, and resets combo on miss', () => {
    const rm = new RangeMode();
    rm.setDrill('flick');
    rm.recordShot();
    rm.recordHit(40, 'upper_torso', 15, false);
    rm.recordShot();
    rm.recordHit(75, 'head', 25, true);
    const s1 = rm.getStats();
    assert.equal(s1.drillCombo, 2);
    assert.equal(s1.drillTargetsHit, 1);
    assert.equal(s1.drillAccuracyPct, 100);
    assert.ok((s1.drillScore ?? 0) > 100);

    rm.recordShot();
    rm.recordMiss();
    const s2 = rm.getStats();
    assert.equal(s2.drillCombo, 0);
    assert.equal(s2.drillShots, 3);
    assert.equal(s2.drillAccuracyPct, 67);
  });

  it('accumulates tracking drill score and hold accuracy percentage', () => {
    const rm = new RangeMode();
    rm.setDrill('tracking');
    for (let i = 0; i < 10; i++) {
      rm.recordTrackingFrame(0.1, true);
    }
    for (let i = 0; i < 10; i++) {
      rm.recordTrackingFrame(0.1, false);
    }
    const stats = rm.getStats();
    assert.equal(stats.drillAccuracyPct, 50);
    assert.ok((stats.drillScore ?? 0) >= 100);
  });

  it('records recoil dispersion plot capped at 40 samples and ignores non-finite values', () => {
    const rm = new RangeMode();
    rm.setDrill('recoil');
    rm.recordRecoilSample(Number.NaN, 1);
    rm.recordRecoilSample(0.2, Number.POSITIVE_INFINITY);
    for (let i = 0; i < 45; i++) {
      rm.recordRecoilSample(0.1, 0.2);
    }
    const stats = rm.getStats();
    assert.equal(stats.recoilPlot?.length, 40);
    assert.ok((stats.drillScore ?? 0) > 0);
    assert.ok((stats.drillAccuracyPct ?? 0) > 50);
  });

  it('marks drill finished when timer expires and ignores subsequent shots', () => {
    const rm = new RangeMode();
    rm.setDrill('flick');
    rm.recordShot();
    rm.recordHit(50, 'upper_torso', 10, false);
    rm.step(RANGE_DRILL_DURATIONS.flick + 1);
    assert.equal(rm.isDrillFinished(), true);
    const before = rm.getStats().drillShots;
    rm.recordShot();
    assert.equal(rm.getStats().drillShots, before);
    assert.deepEqual(rm.checkVictory(), { ended: false, winner: null });
  });

  it('reset clears drill score, combo, plot, and restores timer', () => {
    const rm = new RangeMode();
    rm.setDrill('recoil');
    rm.recordRecoilSample(0.3, 0.4);
    rm.step(10);
    rm.reset();
    const s = rm.getStats();
    assert.equal(s.drillScore, 0);
    assert.equal(s.drillCombo, 0);
    assert.equal(s.recoilPlot?.length, 0);
    assert.equal(s.drillTimeRemainingSec, RANGE_DRILL_DURATIONS.recoil);
  });
});
