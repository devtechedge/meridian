import assert from 'node:assert/strict';
import test from 'node:test';
import { FactionBlackboard } from './BotController';
import { dampBotYawToward, pickFlankNode, selectSquadTactic } from './AISystem';
import { NavNode } from '../types';

const NODES: NavNode[] = [
  { id: 'n1', x: 0, y: 0, z: 0, neighbors: ['n2'], isCover: true },
  { id: 'n2', x: 14, y: 0, z: 0, neighbors: ['n1'], isCover: true },
  { id: 'n3', x: 0, y: 3, z: -12, neighbors: ['n1'], isHighGround: true },
];

test('selectSquadTactic prioritizes danger evasion, marksman overwatch, and flank/suppress roles', () => {
  const bb = new FactionBlackboard();
  bb.reportEnemy('e1', { x: 0, y: 0, z: 0 }, 1.0);

  const evade = selectSquadTactic({
    archetype: 'breacher',
    pos: { x: 2, y: 0, z: 2 },
    hasActiveTarget: false,
    blackboard: bb,
    dangerZones: [{ x: 3, y: 0, z: 2 }],
    navNodes: NODES,
  });
  assert.equal(evade.tactic, 'evade_danger');

  const overwatch = selectSquadTactic({
    archetype: 'marksman',
    pos: { x: 5, y: 0, z: 5 },
    hasActiveTarget: false,
    blackboard: bb,
    dangerZones: [],
    navNodes: NODES,
  });
  assert.equal(overwatch.tactic, 'overwatch');

  const flank = selectSquadTactic({
    archetype: 'breacher',
    pos: { x: 0, y: 0, z: 10 },
    hasActiveTarget: false,
    blackboard: bb,
    dangerZones: [],
    navNodes: NODES,
  });
  assert.equal(flank.tactic, 'flank');

  const suppress = selectSquadTactic({
    archetype: 'anchor',
    pos: { x: 0, y: 0, z: 10 },
    hasActiveTarget: false,
    blackboard: bb,
    dangerZones: [],
    navNodes: NODES,
  });
  assert.equal(suppress.tactic, 'suppress');
});

test('dampBotYawToward wraps across PI boundary and scales by difficulty', () => {
  const rec = dampBotYawToward(-Math.PI + 0.1, Math.PI - 0.1, 0.05, 'recruit');
  const apex = dampBotYawToward(-Math.PI + 0.1, Math.PI - 0.1, 0.05, 'apex');
  // Shortest arc goes negative past -PI
  assert.ok(rec < -Math.PI + 0.1);
  assert.ok(apex < rec);
});

test('pickFlankNode prefers perpendicular cover nodes', () => {
  const chosen = pickFlankNode(
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 15 },
    NODES
  );
  assert.equal(chosen?.id, 'n2');
});
