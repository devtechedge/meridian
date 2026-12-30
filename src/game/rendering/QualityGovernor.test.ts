import assert from 'node:assert/strict';
import test from 'node:test';
import { QualityGovernor } from './QualityGovernor';

test('QualityGovernor leaves software WebGL and low tier untouched', () => {
  const gov = new QualityGovernor();
  const sw = gov.recordFrame(60, 0.05, 'ultra', true);
  assert.equal(sw.pixelRatioScale, 1.0);
  const low = gov.recordFrame(60, 0.05, 'low', false);
  assert.equal(low.pixelRatioScale, 1.0);
  assert.equal(low.rainDensityScale, 0.5);
  assert.equal(low.particleBudgetScale, 0.6);
});

test('QualityGovernor steps down under sustained slow frames and recovers when fast', () => {
  const gov = new QualityGovernor();
  for (let i = 0; i < 16; i++) {
    gov.recordFrame(34, 0.25, 'ultra', false);
  }
  const lowered = gov.getSnapshot();
  assert.ok(lowered.pixelRatioScale < 1.0);
  assert.ok(lowered.rainDensityScale < 1.0);
  assert.ok(lowered.particleBudgetScale < 1.0);

  // Flush the 24-sample window with fast frames, then allow recovery cooldown steps
  for (let i = 0; i < 60; i++) {
    gov.recordFrame(10, 0.5, 'ultra', false);
  }
  const recovered = gov.getSnapshot();
  assert.ok(recovered.pixelRatioScale > lowered.pixelRatioScale);
  assert.equal(recovered.pixelRatioScale, 1.0);
});

test('QualityGovernor reset restores full scales', () => {
  const gov = new QualityGovernor();
  for (let i = 0; i < 16; i++) {
    gov.recordFrame(42, 0.1, 'balanced', false);
  }
  assert.ok(gov.getSnapshot().pixelRatioScale < 1.0);
  gov.reset();
  assert.equal(gov.getSnapshot().pixelRatioScale, 1.0);
});
