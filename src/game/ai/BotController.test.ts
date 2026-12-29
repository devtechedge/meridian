import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOT_CALLSIGNS_BRINE,
  BOT_DIFFICULTIES,
  FactionBlackboard,
  clearPathCache,
  computeAStarPath,
  computeReactionDelay,
  findNearestNode,
  scoreCoverNode,
  smoothPathWithLOS,
} from './BotController';
import { MAPS } from '../data/maps';
import type { NavNode } from '../types';

test('A* finds connected path across Drydock 09 nav graph', () => {
  clearPathCache();
  const path = computeAStarPath(MAPS.drydock.navNodes, 's_a2', 's_b2', true);
  assert.ok(path.length >= 4);
  assert.equal(path[0].id, 's_a2');
  assert.equal(path[path.length - 1].id, 's_b2');

  // Cached lookup returns identical route
  const cached = computeAStarPath(MAPS.drydock.navNodes, 's_a2', 's_b2', true);
  assert.deepEqual(
    cached.map((n) => n.id),
    path.map((n) => n.id)
  );
  // Returned array is a defensive copy
  cached.pop();
  const again = computeAStarPath(MAPS.drydock.navNodes, 's_a2', 's_b2', true);
  assert.equal(again.length, path.length);
});

test('A* returns empty array for unknown goal node', () => {
  const path = computeAStarPath(MAPS.drydock.navNodes, 's_a1', 'does_not_exist');
  assert.equal(path.length, 0);
});

test('findNearestNode applies vertical penalty to stay on the current floor', () => {
  const nodes: NavNode[] = [
    { id: 'upper', x: 0, y: 4.5, z: 0, neighbors: [] },
    { id: 'ground', x: 5.0, y: 0, z: 0, neighbors: [] },
  ];
  const onGround = findNearestNode(nodes, { x: 0, y: 0, z: 0 });
  assert.equal(onGround?.id, 'ground');

  const onUpper = findNearestNode(nodes, { x: 0, y: 4.4, z: 0 });
  assert.equal(onUpper?.id, 'upper');
});

test('smoothPathWithLOS removes redundant collinear waypoints when sightline is clear', () => {
  const line: NavNode[] = [
    { id: 'n0', x: 0, y: 0, z: 0, neighbors: ['n1'] },
    { id: 'n1', x: 5, y: 0, z: 0, neighbors: ['n0', 'n2'] },
    { id: 'n2', x: 10, y: 0, z: 0, neighbors: ['n1', 'n3'] },
    { id: 'n3', x: 15, y: 0, z: 0, neighbors: ['n2'] },
  ];
  const open = smoothPathWithLOS(line, () => true);
  assert.deepEqual(
    open.map((n) => n.id),
    ['n0', 'n3']
  );

  const blocked = smoothPathWithLOS(line, () => false);
  assert.equal(blocked.length, 4);
});

test('scoreCoverNode favors cover for anchors and high ground for marksmen', () => {
  const coverNode: NavNode = { id: 'c', x: 12, y: 0, z: 0, neighbors: [], isCover: true };
  const highNode: NavNode = { id: 'h', x: 24, y: 5, z: 0, neighbors: [], isHighGround: true };
  const threat = { x: 0, y: 0, z: 0 };
  const bot = { x: 10, y: 0, z: 0 };

  assert.ok(scoreCoverNode(coverNode, bot, threat, 'anchor') > scoreCoverNode(highNode, bot, threat, 'anchor'));
  assert.ok(scoreCoverNode(highNode, bot, threat, 'marksman') > scoreCoverNode(coverNode, bot, threat, 'marksman'));
});

test('computeReactionDelay scales with angle offset and crouching stance', () => {
  const headOn = computeReactionDelay(0.4, 0, false);
  const flanked = computeReactionDelay(0.4, Math.PI * 0.75, false);
  const flankedCrouch = computeReactionDelay(0.4, Math.PI * 0.75, true);
  assert.ok(flanked > headOn);
  assert.ok(flankedCrouch > flanked);
});

test('FactionBlackboard tracks callouts, prunes stale entries, and computes separation', () => {
  const bb = new FactionBlackboard();
  bb.reportEnemy('e1', { x: 10, y: 0, z: 5 }, 10);
  bb.addSuppression({ x: 8, y: 0, z: 4 }, 10, 2);
  assert.deepEqual(bb.getClosestKnownEnemy({ x: 9, y: 0, z: 5 }), { x: 10, y: 0, z: 5 });

  bb.prune(17, 6);
  assert.equal(bb.getClosestKnownEnemy({ x: 9, y: 0, z: 5 }), null);
  assert.equal(bb.suppressionZones.length, 0);

  const sep = FactionBlackboard.computeSeparationVector(
    { x: 0, y: 0, z: 0 },
    [{ x: 1, y: 0, z: 0 }],
    2.2
  );
  assert.ok(sep.x < 0);
  assert.equal(sep.z, 0);
});

test('BOT_CALLSIGNS_BRINE includes corrected SQUALL-07 spelling and grenade chances', () => {
  assert.ok(BOT_CALLSIGNS_BRINE.includes('SQUALL-07'));
  assert.ok(!BOT_CALLSIGNS_BRINE.includes('SQUAL-07'));
  assert.ok(BOT_DIFFICULTIES.apex.grenadeChance > BOT_DIFFICULTIES.recruit.grenadeChance);
});

