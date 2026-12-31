import assert from 'node:assert/strict';
import test from 'node:test';
import { SimulationKernel } from './SimulationKernel';

test('SimulationKernel is byte-identical across 1,800 ticks for identical seed and input stream', () => {
  const run = (seed: number) => {
    const k = new SimulationKernel(seed, 'iron_crossing');
    k.addBarrel({
      id: 'b1',
      pos: { x: 0, y: 0, z: 5 },
      hp: 60,
      maxHp: 100,
      punctured: true,
      fuseSec: 1.5,
      exploded: false,
      jetDir: { x: 1, y: 0.2, z: 0 },
    });
    let snap = k.getSnapshot();
    for (let t = 0; t < 1800; t++) {
      snap = k.step({
        tick: t,
        moveForward: t % 200 < 140 ? 1 : -0.5,
        moveRight: Math.sin(t * 0.05) > 0 ? 0.5 : -0.5,
        yawDelta: t % 30 === 0 ? 0.08 : 0,
        pitchDelta: 0,
        firing: t % 90 < 18,
        jumping: t % 300 === 10,
        crouching: t % 240 > 180,
        sprinting: t % 200 < 80,
      });
    }
    return JSON.stringify(snap);
  };

  const a = run(202607);
  const b = run(202607);
  const c = run(999999);
  assert.equal(a, b);
  assert.notEqual(a, c);
});
