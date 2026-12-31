import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NavNode } from '../types';
import { FactionBlackboard } from './BotController';
import {
  collectRelevantDangerZones,
  computeAudibleReportRange,
  evaluateBotTactics,
  shouldBotThrowGrenade,
} from './BotTactics';

const TEST_NODES: NavNode[] = [
  { id: 'c1', x: 10, y: 0, z: 0, neighbors: ['h1'], isCover: true },
  { id: 'c2', x: 15, y: 0, z: 12, neighbors: ['h1'], isCover: true },
  { id: 'h1', x: 2, y: 3, z: 10, neighbors: ['c1', 'c2'], isHighGround: true },
];

describe('BotTactics', () => {
  it('filters friendly turrets and orbitals from danger zones but keeps frags', () => {
    const zones = collectRelevantDangerZones({ x: 0, y: 0, z: 0 }, 'helio', [
      { kind: 'turret', pos: { x: 3, y: 0, z: 0 }, faction: 'helio', radius: 10 },
      { kind: 'orbital', pos: { x: 2, y: 0, z: 0 }, faction: 'helio', radius: 10 },
      { kind: 'frag', pos: { x: 4, y: 0, z: 0 }, faction: 'helio', radius: 8 },
      { kind: 'turret', pos: { x: 5, y: 0, z: 0 }, faction: 'brine', radius: 10 },
      { kind: 'frag', pos: { x: 30, y: 0, z: 0 }, faction: 'brine', radius: 8 },
    ]);
    assert.equal(zones.length, 2);
  });

  it('evades nearby enemy danger and computes unit evade direction away from hazard', () => {
    const bb = new FactionBlackboard();
    const decision = evaluateBotTactics({
      archetype: 'rusher',
      pos: { x: 4, y: 0, z: 0 },
      faction: 'helio',
      hasActiveTarget: true,
      hpRatio: 1,
      reloading: false,
      blackboard: bb,
      dangerSources: [{ kind: 'frag', pos: { x: 0, y: 0, z: 0 }, faction: 'brine', radius: 9 }],
      navNodes: TEST_NODES,
    });
    assert.equal(decision.tactic, 'evade_danger');
    assert.ok(decision.evadeDir !== null);
    assert.ok(decision.evadeDir.x > 0.99);
    assert.equal(decision.shouldRetreat, false);
  });

  it('flags shouldRetreat when reloading or low HP', () => {
    const bb = new FactionBlackboard();
    const lowHp = evaluateBotTactics({
      archetype: 'anchor',
      pos: { x: 0, y: 0, z: 0 },
      faction: 'helio',
      hasActiveTarget: false,
      hpRatio: 0.25,
      reloading: false,
      blackboard: bb,
      dangerSources: [],
      navNodes: TEST_NODES,
    });
    assert.equal(lowHp.shouldRetreat, true);

    const reloading = evaluateBotTactics({
      archetype: 'anchor',
      pos: { x: 0, y: 0, z: 0 },
      faction: 'helio',
      hasActiveTarget: false,
      hpRatio: 0.9,
      reloading: true,
      blackboard: bb,
      dangerSources: [],
      navNodes: TEST_NODES,
    });
    assert.equal(reloading.shouldRetreat, true);
  });

  it('shouldBotThrowGrenade enforces cooldown, range, friendly safety, and roll', () => {
    const botPos = { x: 0, y: 0, z: 0 };
    const enemy = { x: 14, y: 0, z: 0 };
    assert.equal(
      shouldBotThrowGrenade({ cooldownSec: 2, knownEnemyPos: enemy, botPos, alliesPositions: [], roll: 0.1 }),
      null
    );
    assert.equal(
      shouldBotThrowGrenade({ cooldownSec: 0, knownEnemyPos: { x: 3, y: 0, z: 0 }, botPos, alliesPositions: [], roll: 0.1 }),
      null
    );
    assert.equal(
      shouldBotThrowGrenade({ cooldownSec: 0, knownEnemyPos: enemy, botPos, alliesPositions: [{ x: 12, y: 0, z: 1 }], roll: 0.1 }),
      null
    );
    assert.equal(
      shouldBotThrowGrenade({ cooldownSec: 0, knownEnemyPos: enemy, botPos, alliesPositions: [], roll: 0.8 }),
      null
    );
    assert.deepEqual(
      shouldBotThrowGrenade({ cooldownSec: 0, knownEnemyPos: enemy, botPos, alliesPositions: [{ x: -5, y: 0, z: 0 }], roll: 0.2 }),
      enemy
    );
  });

  it('reduces audible report range for suppressed fire and occluded walls', () => {
    const loudOpen = computeAudibleReportRange(false, 1);
    const loudWall = computeAudibleReportRange(false, 0.4);
    const suppOpen = computeAudibleReportRange(true, 1);
    assert.ok(loudOpen > loudWall);
    assert.ok(loudOpen > suppOpen);
    assert.ok(computeAudibleReportRange(true, 0) > 0);
  });
});
