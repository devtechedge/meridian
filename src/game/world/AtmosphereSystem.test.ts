import assert from 'node:assert/strict';
import test from 'node:test';
import { AtmosphereSystem } from './AtmosphereSystem';

test('AtmosphereSystem ramps storm blend, wetness, rain density, and dries afterward', () => {
  const atmo = new AtmosphereSystem();
  let last = atmo.step(0.05, false);
  assert.equal(last.stormBlend, 0);
  assert.equal(last.wetness, 0);
  assert.equal(last.rainDensity, 0);

  for (let i = 0; i < 40; i++) {
    last = atmo.step(0.15, true);
  }
  assert.ok(last.stormBlend > 0.9);
  assert.ok(last.wetness > 0.5);
  assert.ok(last.rainDensity > 0.9);
  assert.ok(last.windStrength > 0.4);

  const wetPeak = last.wetness;
  for (let i = 0; i < 30; i++) {
    last = atmo.step(0.15, false);
  }
  assert.ok(last.stormBlend < wetPeak);
  assert.ok(last.wetness < wetPeak);

  atmo.reset();
  assert.equal(atmo.getWetness(), 0);
  assert.equal(atmo.getStormBlend(), 0);
});
