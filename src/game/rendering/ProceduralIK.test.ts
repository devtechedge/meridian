import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFootGroundOffset,
  computeUpperBodyAimOffset,
  createRagdollState,
  solveTwoBoneIK,
  stepRagdollState,
} from './ProceduralIK';

test('solveTwoBoneIK clamps unreachable distances cleanly without NaN', () => {
  const reachable = solveTwoBoneIK(0.7, 0.45, 0.45, 1);
  assert.equal(reachable.reachable, true);
  assert.ok(Number.isFinite(reachable.hipAngleX));
  assert.ok(Number.isFinite(reachable.kneeAngleX));

  const tooFar = solveTwoBoneIK(2.5, 0.45, 0.45, 1);
  assert.equal(tooFar.reachable, false);
  assert.ok(tooFar.clampedDistance < 0.9);
  assert.ok(Number.isFinite(tooFar.hipAngleX));
});

test('foot grounding, upper body aim split, and ragdoll settlement behave cleanly', () => {
  assert.equal(computeFootGroundOffset(0, 1.2, 0.42), 0.42);
  const aim = computeUpperBodyAimOffset(0.8, 0.5);
  assert.ok(Math.abs(aim.spinePitch + aim.headPitch - 0.8) < 1e-6);

  const rag = createRagdollState({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, 6, true);
  for (let i = 0; i < 120; i++) {
    stepRagdollState(rag, 0, 1 / 60);
  }
  assert.ok(rag.pos.y >= 0.17);
  assert.equal(rag.settled, true);
});
