import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAStarPath } from './BotController';
import { MAPS } from '../data/maps';

test('A* finds connected path across Drydock 09 nav graph', () => {
  const path = computeAStarPath(MAPS.drydock.navNodes, 's_a2', 's_b2');
  assert.ok(path.length >= 4);
  assert.equal(path[0].id, 's_a2');
  assert.equal(path[path.length - 1].id, 's_b2');
});

test('A* returns empty array for unknown goal node', () => {
  const path = computeAStarPath(MAPS.drydock.navNodes, 's_a1', 'does_not_exist');
  assert.equal(path.length, 0);
});
