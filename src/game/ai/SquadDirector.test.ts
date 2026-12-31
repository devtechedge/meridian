import assert from 'node:assert/strict';
import test from 'node:test';
import { SquadDirector } from './SquadDirector';

test('SquadDirector reassigns roles, tracks decaying death heatmaps, and handles overrides', () => {
  const sd = new SquadDirector();
  sd.reassignRoles(
    [
      { id: 'b1', faction: 'helio', alive: true, pos: { x: 0, y: 0, z: 0 }, suppression: 0, flashedSec: 0, inSmoke: false, hpRatio: 1 },
      { id: 'b2', faction: 'helio', alive: true, pos: { x: 2, y: 0, z: 0 }, suppression: 0, flashedSec: 0, inSmoke: false, hpRatio: 1 },
    ],
    'helio'
  );
  assert.equal(sd.getRole('b1'), 'pointman');
  assert.equal(sd.getRole('b2'), 'trade_fragger');

  sd.recordDeath('helio', { x: 0, y: 0, z: 0 });
  const threatBefore = sd.getThreatAt('helio', { x: 0, y: 0, z: 0 });
  assert.ok(threatBefore > 0.5);
  sd.decayHeatmap(5);
  assert.ok(sd.getThreatAt('helio', { x: 0, y: 0, z: 0 }) < threatBefore);

  const flashed = sd.evaluateDirective(
    { id: 'b1', faction: 'helio', alive: true, pos: { x: 0, y: 0, z: 0 }, suppression: 0, flashedSec: 1.5, inSmoke: false, hpRatio: 1 },
    [],
    10
  );
  assert.equal(flashed.behaviorOverride, 'blind_retreat');

  const pinned = sd.evaluateDirective(
    { id: 'b1', faction: 'helio', alive: true, pos: { x: 0, y: 0, z: 0 }, suppression: 0.8, flashedSec: 0, inSmoke: false, hpRatio: 1 },
    [{ id: 'c1', x: 5, y: 0, z: 5, neighbors: [], isCover: true }],
    10
  );
  assert.equal(pinned.behaviorOverride, 'pinned_cover');
  assert.ok(pinned.goalPos !== null);

  sd.issueOrder('helio', 'flank_left', { x: 0, y: 0, z: -10 }, 10);
  const ordered = sd.evaluateDirective(
    { id: 'b1', faction: 'helio', alive: true, pos: { x: 0, y: 0, z: 0 }, suppression: 0, flashedSec: 0, inSmoke: false, hpRatio: 1 },
    [],
    12
  );
  assert.equal(ordered.behaviorOverride, 'follow_order');
  assert.equal(ordered.goalPos?.x, -10);
});
