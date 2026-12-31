import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyFuelBarrelDamage,
  applyJunctionBoxDamage,
  computeGlassCrackStage,
  createBlastDoorState,
  getBlastDoorCurrentCenter,
  stepBlastDoors,
  stepDestructionWorld,
  toggleBlastDoor,
} from './DestructionRuntime';

test('fuel barrel puncture triggers timed detonation, oil pool, and chain explosion', () => {
  const b1 = {
    id: 'b1',
    pos: { x: 0, y: 0, z: 0 },
    hp: 100,
    maxHp: 100,
    punctured: false,
    fuseSec: 0,
    exploded: false,
    jetDir: { x: 0, y: 1, z: 0 },
  };
  const b2 = {
    id: 'b2',
    pos: { x: 3, y: 0, z: 0 },
    hp: 100,
    maxHp: 100,
    punctured: false,
    fuseSec: 0,
    exploded: false,
    jetDir: { x: 0, y: 1, z: 0 },
  };
  const hit = applyFuelBarrelDamage(b1, 40, { x: 1, y: 0, z: 0 });
  assert.equal(hit.newlyPunctured, true);
  assert.equal(hit.triggeredExplosion, false);

  const pools = [] as Array<{ id: string; pos: { x: number; y: number; z: number }; radius: number; remainingSec: number; dps: number }>;
  const events = stepDestructionWorld([b1, b2], pools, [], 3.0);
  assert.equal(events.explodedBarrels.length, 1);
  assert.deepEqual(events.chainTriggeredIds, ['b2']);
  assert.equal(b2.punctured, true);
  assert.equal(pools.length, 1);
});

test('junction box EMP, glass crack stages, and blast doors animate cleanly', () => {
  assert.equal(computeGlassCrackStage(100, 100), 0);
  assert.equal(computeGlassCrackStage(70, 100), 1);
  assert.equal(computeGlassCrackStage(30, 100), 2);
  assert.equal(computeGlassCrackStage(0, 100), 3);

  const jb = { id: 'j1', pos: { x: 0, y: 1, z: 0 }, hp: 25, destroyed: false, empRadius: 8, arcRemainingSec: 0 };
  assert.equal(applyJunctionBoxDamage(jb, 30), true);
  assert.equal(jb.destroyed, true);

  const door = createBlastDoorState({
    id: 'd1',
    x: 0,
    y: 0,
    z: 0,
    w: 3,
    h: 3,
    d: 0.4,
    slideAxis: 'x',
    slideDistance: 3.0,
    breachable: true,
  });
  toggleBlastDoor(door);
  stepBlastDoors([door], 1.0);
  assert.equal(door.openProgress, 1);
  assert.equal(getBlastDoorCurrentCenter(door).x, 3.0);
});
