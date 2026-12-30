import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRING_RANGE_MAP, MAPS, MAP_LIST } from './maps';
import { boxDefToAABB } from '../core/Physics';
import { AABB, MapDefinition, Vec3 } from '../types';

function isPointInsideSolid(pt: Vec3, solids: AABB[], footClearance = 0.05): boolean {
  for (const s of solids) {
    if (s.isRamp) continue;
    const insideX = pt.x > s.minX + 0.05 && pt.x < s.maxX - 0.05;
    const insideZ = pt.z > s.minZ + 0.05 && pt.z < s.maxZ - 0.05;
    const insideY = pt.y + footClearance > s.minY && pt.y < s.maxY - 0.05;
    if (insideX && insideZ && insideY) return true;
  }
  return false;
}

const ALL_MAPS: MapDefinition[] = [...MAP_LIST, FIRING_RANGE_MAP];

test('maps have distinct canonical IDs including dedicated range map', () => {
  const ids = ALL_MAPS.map((m) => m.id);
  assert.equal(new Set(ids).size, ALL_MAPS.length);
  assert.equal(FIRING_RANGE_MAP.id, 'range');
  assert.equal(FIRING_RANGE_MAP.mysteryCratePos, undefined);
  assert.ok(MAPS.drydock && MAPS.relay && MAPS.iron_crossing && MAPS.breakwater);
});

test('all solid, destructible, and nav node IDs are unique per map', () => {
  for (const map of ALL_MAPS) {
    const solidIds = new Set(map.solids.map((s) => s.id));
    assert.equal(solidIds.size, map.solids.length, `Duplicate solid id in ${map.id}`);

    const destIds = new Set(map.destructibles.map((d) => d.id));
    assert.equal(destIds.size, map.destructibles.length, `Duplicate destructible id in ${map.id}`);

    const navIds = new Set(map.navNodes.map((n) => n.id));
    assert.equal(navIds.size, map.navNodes.length, `Duplicate nav node id in ${map.id}`);
  }
});

test('spawns, nav nodes, and objectives do not overlap solid geometry', () => {
  for (const map of ALL_MAPS) {
    const solids = map.solids.map(boxDefToAABB);

    for (const sp of [...map.spawnsHelio, ...map.spawnsBrine]) {
      assert.equal(
        isPointInsideSolid(sp, solids),
        false,
        `Spawn (${sp.x}, ${sp.y}, ${sp.z}) inside solid on ${map.id}`
      );
    }

    for (const node of map.navNodes) {
      assert.equal(
        isPointInsideSolid(node, solids),
        false,
        `Nav node ${node.id} (${node.x}, ${node.y}, ${node.z}) inside solid on ${map.id}`
      );
    }

    for (const flag of map.domFlags) {
      assert.equal(
        isPointInsideSolid(flag, solids),
        false,
        `DOM flag ${flag.id} inside solid on ${map.id}`
      );
    }

    for (const hp of map.hardpoints) {
      assert.equal(
        isPointInsideSolid(hp, solids),
        false,
        `Hardpoint ${hp.id} inside solid on ${map.id}`
      );
    }
  }
});

test('all ramps connect flush to their adjacent elevated platforms', () => {
  for (const map of MAP_LIST) {
    const ramps = map.solids.filter((s) => s.isRamp);
    const platforms = map.solids.filter((s) => !s.isRamp && s.y >= 2.0 && s.h <= 0.6);

    for (const r of ramps) {
      const rampTopY = r.y + r.h;
      const touching = platforms.find((p) => {
        const sameX = Math.abs(p.x - r.x) < (p.w + r.w) * 0.5;
        const pMinZ = p.z - p.d * 0.5;
        const pMaxZ = p.z + p.d * 0.5;
        const rMinZ = r.z - r.d * 0.5;
        const rMaxZ = r.z + r.d * 0.5;
        const zTouch = Math.abs(rMinZ - pMaxZ) < 0.05 || Math.abs(rMaxZ - pMinZ) < 0.05;
        return sameX && zTouch;
      });
      assert.ok(touching, `Ramp ${r.id} on ${map.id} does not touch an elevated platform`);
      const platTopY = touching.y + touching.h;
      assert.ok(
        Math.abs(rampTopY - platTopY) < 0.01,
        `Ramp ${r.id} top (${rampTopY}) != platform ${touching.id} top (${platTopY}) on ${map.id}`
      );
    }
  }
});

test('nav node graphs are fully connected on every combat map', () => {
  for (const map of MAP_LIST) {
    assert.ok(map.navNodes.length > 0, `${map.id} should have nav nodes`);
    const byId = new Map(map.navNodes.map((n) => [n.id, n]));
    const visited = new Set<string>();
    const queue = [map.navNodes[0].id];
    visited.add(map.navNodes[0].id);

    while (queue.length > 0) {
      const id = queue.shift()!;
      const node = byId.get(id);
      assert.ok(node, `Missing node ${id} in ${map.id}`);
      for (const nb of node.neighbors) {
        assert.ok(byId.has(nb), `Node ${id} references unknown neighbor ${nb} in ${map.id}`);
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    assert.equal(
      visited.size,
      map.navNodes.length,
      `Disconnected nav graph on ${map.id}: reached ${visited.size}/${map.navNodes.length}`
    );
  }
});
