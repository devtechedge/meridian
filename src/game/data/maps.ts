import { MapDefinition, MapId, NavNode } from '../types';

function linkNodes(nodes: NavNode[], pairs: Array<[string, string]>): NavNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const strict = process.env.NODE_ENV !== 'production';
  for (const [a, b] of pairs) {
    const na = byId.get(a);
    const nb = byId.get(b);
    if (!na || !nb) {
      if (strict) {
        throw new Error(`linkNodes: unknown nav node id (${!na ? a : b})`);
      }
      continue;
    }
    if (!na.neighbors.includes(b)) na.neighbors.push(b);
    if (!nb.neighbors.includes(a)) nb.neighbors.push(a);
  }
  return nodes;
}

// ============================================================
// MAP 1: DRYDOCK 09 — Coastal Container Terminal
// 3-lane layout: X in [-34, 34], Z in [-42, 42]
// Helio spawns South (z ~ 33), Brine spawns North (z ~ -33)
// ============================================================
const drydockNodes = linkNodes(
  [
    { id: 's_a1', x: -12, y: 0, z: 32, neighbors: [], tag: 'spawn_a' },
    { id: 's_a2', x: 0, y: 0, z: 34, neighbors: [], tag: 'spawn_a' },
    { id: 's_a3', x: 12, y: 0, z: 32, neighbors: [], tag: 'spawn_a' },
    { id: 's_b1', x: -12, y: 0, z: -32, neighbors: [], tag: 'spawn_b' },
    { id: 's_b2', x: 0, y: 0, z: -34, neighbors: [], tag: 'spawn_b' },
    { id: 's_b3', x: 12, y: 0, z: -32, neighbors: [], tag: 'spawn_b' },

    // Left lane (West)
    { id: 'l1', x: -24, y: 0, z: 22, neighbors: [], tag: 'lane_left' },
    { id: 'l2', x: -20.5, y: 0, z: 8, neighbors: [], tag: 'lane_left', isCover: true },
    { id: 'l3', x: -22, y: 0, z: 0, neighbors: [], tag: 'lane_left' },
    { id: 'l4', x: -24, y: 0, z: -10, neighbors: [], tag: 'lane_left', isCover: true },
    { id: 'l5', x: -24, y: 0, z: -22, neighbors: [], tag: 'lane_left' },
    { id: 'ramp_ws_base', x: -24, y: 0, z: 16.5, neighbors: [], tag: 'lane_left' },
    { id: 'cat_ws', x: -24, y: 3.25, z: 4, neighbors: [], tag: 'lane_left', isHighGround: true },
    { id: 'cat_wn', x: -24, y: 3.25, z: -4, neighbors: [], tag: 'lane_left', isHighGround: true },

    // Mid lane (Central Drydock)
    { id: 'm1', x: 0, y: 0, z: 21, neighbors: [], tag: 'objective' },
    { id: 'm2', x: -7, y: 0, z: 12, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'm3', x: 7, y: 0, z: 12, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'm4', x: 0, y: 0.28, z: 0, neighbors: [], tag: 'objective' },
    { id: 'm5', x: -7, y: 0, z: -12, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'm6', x: 7, y: 0, z: -12, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'm7', x: 0, y: 0, z: -21, neighbors: [], tag: 'objective' },

    // Right lane (East)
    { id: 'r1', x: 24, y: 0, z: 22, neighbors: [], tag: 'lane_right' },
    { id: 'r2', x: 24, y: 0, z: 8, neighbors: [], tag: 'lane_right', isCover: true },
    { id: 'r3', x: 22, y: 0, z: 0, neighbors: [], tag: 'lane_right' },
    { id: 'r4', x: 20.5, y: 0, z: -10, neighbors: [], tag: 'lane_right', isCover: true },
    { id: 'r5', x: 24, y: 0, z: -22, neighbors: [], tag: 'lane_right' },
    { id: 'ramp_en_base', x: 24, y: 0, z: -16.5, neighbors: [], tag: 'lane_right' },
    { id: 'cat_en', x: 24, y: 3.25, z: -4, neighbors: [], tag: 'lane_right', isHighGround: true },
    { id: 'cat_es', x: 24, y: 3.25, z: 4, neighbors: [], tag: 'lane_right', isHighGround: true },

    // Cross connectors
    { id: 'c_sw', x: -15, y: 0, z: 17, neighbors: [] },
    { id: 'c_se', x: 15, y: 0, z: 17, neighbors: [] },
    { id: 'c_nw', x: -15, y: 0, z: -17, neighbors: [] },
    { id: 'c_ne', x: 15, y: 0, z: -17, neighbors: [] },
    { id: 'c_mw', x: -12, y: 0, z: 0, neighbors: [] },
    { id: 'c_me', x: 12, y: 0, z: 0, neighbors: [] },
  ],
  [
    ['s_a1', 's_a2'], ['s_a2', 's_a3'], ['s_a1', 'l1'], ['s_a1', 'm1'], ['s_a2', 'm1'], ['s_a3', 'm1'], ['s_a3', 'r1'],
    ['s_b1', 's_b2'], ['s_b2', 's_b3'], ['s_b1', 'l5'], ['s_b1', 'm7'], ['s_b2', 'm7'], ['s_b3', 'm7'], ['s_b3', 'r5'],
    ['l1', 'l2'], ['l2', 'l3'], ['l3', 'l4'], ['l4', 'l5'],
    ['l1', 'ramp_ws_base'], ['ramp_ws_base', 'cat_ws'], ['cat_ws', 'cat_wn'],
    ['r1', 'r2'], ['r2', 'r3'], ['r3', 'r4'], ['r4', 'r5'],
    ['r5', 'ramp_en_base'], ['ramp_en_base', 'cat_en'], ['cat_en', 'cat_es'],
    ['m1', 'm2'], ['m1', 'm3'], ['m2', 'm3'], ['m2', 'm4'], ['m3', 'm4'],
    ['m4', 'm5'], ['m4', 'm6'], ['m5', 'm6'], ['m5', 'm7'], ['m6', 'm7'],
    ['l1', 'c_sw'], ['c_sw', 'm2'], ['r1', 'c_se'], ['c_se', 'm3'],
    ['l5', 'c_nw'], ['c_nw', 'm5'], ['r5', 'c_ne'], ['c_ne', 'm6'],
    ['l3', 'c_mw'], ['c_mw', 'm4'], ['m4', 'c_me'], ['c_me', 'r3'],
    ['c_mw', 'm2'], ['c_mw', 'm5'], ['c_me', 'm3'], ['c_me', 'm6'],
  ]
);

const DRYDOCK_09: MapDefinition = {
  id: 'drydock',
  name: 'DRYDOCK 09',
  location: 'Pacific Basin Terminal',
  description: 'Stacked maritime containers, central breach pit, and elevated flank crane gantries.',
  bounds: { minX: -34, maxX: 34, minZ: -42, maxZ: 42 },
  floorMaterial: 'concrete',
  skyTopHex: '#285282',
  skyHorizonHex: '#bcc4ca',
  fogHex: '#94a0aa',
  fogDensity: 0.0066,
  surgeFogHex: '#101d28',
  surgeFogDensity: 0.024,
  sunHex: '#ffd79e',
  sunIntensity: 3.1,
  sunPos: { x: 34, y: 28, z: 18 },
  hemiSkyHex: '#a3c8ee',
  hemiGroundHex: '#3f3830',
  hemiIntensity: 1.15,
  hasWaterPit: true,
  waterPitBounds: { x: 0, z: 0, w: 18, d: 14, y: -0.18 },
  solids: [
    // Perimeter seawalls & quay barriers
    { id: 'w_north', x: 0, y: 0, z: -43, w: 72, h: 6, d: 2, material: 'concrete' },
    { id: 'w_south', x: 0, y: 0, z: 43, w: 72, h: 6, d: 2, material: 'concrete' },
    { id: 'w_west', x: -35, y: 0, z: 0, w: 2, h: 6, d: 88, material: 'concrete' },
    { id: 'w_east', x: 35, y: 0, z: 0, w: 2, h: 6, d: 88, material: 'concrete' },

    // Caution strips flanking the central road
    { id: 'curb_c1', x: -10.5, y: 0, z: 0, w: 0.6, h: 0.14, d: 28, material: 'caution' },
    { id: 'curb_c2', x: 10.5, y: 0, z: 0, w: 0.6, h: 0.14, d: 28, material: 'caution' },

    // West stacked shipping containers
    { id: 'cont_w1', x: -17, y: 0, z: 10, w: 3.4, h: 2.9, d: 11, material: 'container_teal' },
    { id: 'cont_w2', x: -17, y: 2.9, z: 10.8, w: 3.4, h: 2.9, d: 10.2, material: 'container_amber' },
    { id: 'cont_w3', x: -17, y: 0, z: -10, w: 3.4, h: 2.9, d: 11, material: 'container_slate' },
    { id: 'cont_w4', x: -29.5, y: 0, z: 0, w: 3.4, h: 2.9, d: 12, material: 'container_amber' },
    { id: 'cont_w5', x: -29.5, y: 2.9, z: 0, w: 3.4, h: 2.9, d: 11.4, material: 'container_teal' },

    // East stacked shipping containers
    { id: 'cont_e1', x: 17, y: 0, z: 10, w: 3.4, h: 2.9, d: 11, material: 'container_amber' },
    { id: 'cont_e2', x: 17, y: 0, z: -10, w: 3.4, h: 2.9, d: 11, material: 'container_teal' },
    { id: 'cont_e3', x: 17, y: 2.9, z: -10.5, w: 3.4, h: 2.9, d: 10.5, material: 'container_slate' },
    { id: 'cont_e4', x: 29.5, y: 0, z: 0, w: 3.4, h: 2.9, d: 12, material: 'container_slate' },
    { id: 'cont_e5', x: 29.5, y: 2.9, z: 0, w: 3.4, h: 2.9, d: 11.4, material: 'container_amber' },

    // North & South spawn protective bunkers (clear sightlines out!)
    { id: 'sp_cov_s1', x: -9, y: 0, z: 26, w: 5.5, h: 1.25, d: 1.2, material: 'concrete', mantleable: true },
    { id: 'sp_cov_s2', x: 9, y: 0, z: 26, w: 5.5, h: 1.25, d: 1.2, material: 'concrete', mantleable: true },
    { id: 'sp_cov_n1', x: -9, y: 0, z: -26, w: 5.5, h: 1.25, d: 1.2, material: 'concrete', mantleable: true },
    { id: 'sp_cov_n2', x: 9, y: 0, z: -26, w: 5.5, h: 1.25, d: 1.2, material: 'concrete', mantleable: true },

    // Center drydock low cover islands
    { id: 'mid_b1', x: -3.2, y: 0, z: 5.5, w: 3.2, h: 1.15, d: 1.1, material: 'concrete', mantleable: true },
    { id: 'mid_b2', x: 3.2, y: 0, z: -5.5, w: 3.2, h: 1.15, d: 1.1, material: 'concrete', mantleable: true },
    { id: 'mid_blk_w', x: -10.5, y: 0, z: 16, w: 2.4, h: 1.25, d: 2.4, material: 'metal', mantleable: true },
    { id: 'mid_blk_e', x: 10.5, y: 0, z: -16, w: 2.4, h: 1.25, d: 2.4, material: 'metal', mantleable: true },

    // Spawn side warehouses (framing sightlines cleanly)
    { id: 'wh_sw', x: -24, y: 0, z: 33, w: 8, h: 5.2, d: 6, material: 'container_slate' },
    { id: 'wh_se', x: 24, y: 0, z: 33, w: 8, h: 5.2, d: 6, material: 'container_teal' },
    { id: 'wh_nw', x: -24, y: 0, z: -33, w: 8, h: 5.2, d: 6, material: 'container_teal' },
    { id: 'wh_ne', x: 24, y: 0, z: -33, w: 8, h: 5.2, d: 6, material: 'container_slate' },

    // Overhead crane gantry towers (tall skyline landmarks!)
    { id: 'crane_w1', x: -31, y: 0, z: -18, w: 1.8, h: 17, d: 1.8, material: 'caution' },
    { id: 'crane_w2', x: -31, y: 0, z: 18, w: 1.8, h: 17, d: 1.8, material: 'caution' },
    { id: 'crane_wbeam', x: -24, y: 15.8, z: 0, w: 16, h: 1.4, d: 38, material: 'metal', castShadow: false },
    { id: 'crane_e1', x: 31, y: 0, z: -18, w: 1.8, h: 17, d: 1.8, material: 'caution' },
    { id: 'crane_e2', x: 31, y: 0, z: 18, w: 1.8, h: 17, d: 1.8, material: 'caution' },
    { id: 'crane_ebeam', x: 24, y: 15.8, z: 0, w: 16, h: 1.4, d: 38, material: 'metal', castShadow: false },

    // Elevated sniper catwalk platforms + flush ramps
    { id: 'cat_w', x: -24, y: 2.9, z: 0, w: 4.5, h: 0.35, d: 14, material: 'metal' },
    { id: 'ramp_ws', x: -24, y: 0, z: 11, w: 3.4, h: 3.25, d: 8, material: 'metal', isRamp: true, rampDir: 'nz' },
    { id: 'cat_e', x: 24, y: 2.9, z: 0, w: 4.5, h: 0.35, d: 14, material: 'metal' },
    { id: 'ramp_en', x: 24, y: 0, z: -11, w: 3.4, h: 3.25, d: 8, material: 'metal', isRamp: true, rampDir: 'pz' },

    // Central raised bridge pad
    { id: 'center_deck', x: 0, y: 0, z: 0, w: 6.5, h: 0.28, d: 4.2, material: 'tile' },

    // Additional flank low cover
    { id: 'flank_c_w', x: -23, y: 0, z: -16, w: 3.0, h: 1.2, d: 1.0, material: 'concrete', mantleable: true },
    { id: 'flank_c_e', x: 23, y: 0, z: 16, w: 3.0, h: 1.2, d: 1.0, material: 'concrete', mantleable: true },
  ],
  destructibles: [
    { id: 'd_crate_1', kind: 'crate', x: -4.5, y: 0, z: 16, w: 1.35, h: 1.25, d: 1.35, hp: 55 },
    { id: 'd_crate_2', kind: 'crate', x: 4.5, y: 0, z: -16, w: 1.35, h: 1.25, d: 1.35, hp: 55 },
    { id: 'd_crate_3', kind: 'crate', x: -21, y: 0, z: 18, w: 1.35, h: 1.25, d: 1.35, hp: 55 },
    { id: 'd_crate_4', kind: 'crate', x: 21, y: 0, z: -18, w: 1.35, h: 1.25, d: 1.35, hp: 55 },
    { id: 'd_conduit_1', kind: 'conduit', x: -12.5, y: 0, z: 5, w: 0.9, h: 2.2, d: 0.9, hp: 40 },
    { id: 'd_conduit_2', kind: 'conduit', x: 12.5, y: 0, z: -5, w: 0.9, h: 2.2, d: 0.9, hp: 40 },
    { id: 'd_barrier_1', kind: 'barrier', x: 0, y: 0, z: 12.5, w: 3.2, h: 1.15, d: 0.65, hp: 85 },
    { id: 'd_barrier_2', kind: 'barrier', x: 0, y: 0, z: -12.5, w: 3.2, h: 1.15, d: 0.65, hp: 85 },
    { id: 'd_glass_1', kind: 'glass', x: -13, y: 0.2, z: 0, w: 0.25, h: 2.6, d: 4.2, hp: 20 },
    { id: 'd_glass_2', kind: 'glass', x: 13, y: 0.2, z: 0, w: 0.25, h: 2.6, d: 4.2, hp: 20 },
  ],
  navNodes: drydockNodes,
  spawnsHelio: [
    { x: -10, y: 0, z: 33 }, { x: -4, y: 0, z: 35 }, { x: 0, y: 0, z: 32 },
    { x: 5, y: 0, z: 35 }, { x: 11, y: 0, z: 33 }, { x: -15, y: 0, z: 30 },
    { x: 15, y: 0, z: 30 },
  ],
  spawnsBrine: [
    { x: -10, y: 0, z: -33 }, { x: -4, y: 0, z: -35 }, { x: 0, y: 0, z: -32 },
    { x: 5, y: 0, z: -35 }, { x: 11, y: 0, z: -33 }, { x: -15, y: 0, z: -30 },
    { x: 15, y: 0, z: -30 },
  ],
  domFlags: [
    { id: 'A', x: 0, y: 0, z: 22, radius: 4.0 },
    { id: 'B', x: 0, y: 0.28, z: 0, radius: 4.2 },
    { id: 'C', x: 0, y: 0, z: -22, radius: 4.0 },
  ],
  hardpoints: [
    { id: 'hp1', label: 'CENTER DOCK', x: 0, y: 0.28, z: 0, radius: 4.6 },
    { id: 'hp2', label: 'WEST GANTRY', x: -24, y: 0, z: 20, radius: 4.6 },
    { id: 'hp3', label: 'NORTH APRON', x: 0, y: 0, z: -22, radius: 4.6 },
    { id: 'hp4', label: 'EAST LANE', x: 24, y: 0, z: 20, radius: 4.6 },
    { id: 'hp5', label: 'SOUTH APRON', x: 0, y: 0, z: 22, radius: 4.6 },
  ],
  wallBuys: [
    { id: 'wb1', weaponId: 'smg7_whisper', cost: 1000, x: -14.8, y: 1.5, z: 10, rotY: Math.PI / 2, label: 'SMG-7 WHISPER' },
    { id: 'wb2', weaponId: 'sg12_breaker', cost: 950, x: 14.8, y: 1.5, z: 10, rotY: -Math.PI / 2, label: 'SG-12 BREAKER' },
    { id: 'wb3', weaponId: 'ar41_vexor', cost: 1200, x: -14.8, y: 1.5, z: -10, rotY: Math.PI / 2, label: 'AR-41 VEXOR' },
    { id: 'wb4', weaponId: 'lmg6_bastion', cost: 2200, x: 14.8, y: 1.5, z: -10, rotY: -Math.PI / 2, label: 'LMG-6 BASTION' },
  ],
  mysteryCratePos: { x: 0, y: 0, z: 29 },
  perkTerminals: [
    { id: 'pt1', perkId: 'rapid_rig', cost: 1500, x: -20, y: 0, z: 26, label: 'RAPID RIG' },
    { id: 'pt2', perkId: 'reactive_weave', cost: 1800, x: 20, y: 0, z: 26, label: 'REACTIVE WEAVE' },
  ],
  accentLights: [
    { x: 0, y: 5.5, z: 0, color: '#f59e0b', intensity: 14, distance: 26, emergency: true },
    { x: -24, y: 7, z: 0, color: '#22d3ee', intensity: 10, distance: 22, emergency: true },
    { x: 24, y: 7, z: 0, color: '#f59e0b', intensity: 10, distance: 22, emergency: true },
    { x: 0, y: 5, z: 24, color: '#38bdf8', intensity: 10, distance: 22 },
    { x: 0, y: 5, z: -24, color: '#ef4444', intensity: 10, distance: 22 },
  ],
  showcaseCamPos: { x: 4.4, y: 1.95, z: 29.4 },
  showcaseTarget: { x: -0.6, y: 1.25, z: 24.4 },
  showcaseOperatorPos: { x: 1.15, y: 0, z: 25.4 },
  showcaseOperatorYaw: 0.72,
  indoorZones: [
    { minX: -28, maxX: -20, minZ: 30, maxZ: 36, maxY: 5.2 },
    { minX: 20, maxX: 28, minZ: 30, maxZ: 36, maxY: 5.2 },
  ],
};

// ============================================================
// MAP 2: RELAY SPIRE — Brutalist Comms Facility
// Sunken glass server atrium with wrap-around balconies
// ============================================================
const relayNodes = linkNodes(
  [
    { id: 's_a1', x: -10, y: 0, z: 30, neighbors: [], tag: 'spawn_a' },
    { id: 's_a2', x: 0, y: 0, z: 32, neighbors: [], tag: 'spawn_a' },
    { id: 's_a3', x: 10, y: 0, z: 30, neighbors: [], tag: 'spawn_a' },
    { id: 's_b1', x: -10, y: 0, z: -30, neighbors: [], tag: 'spawn_b' },
    { id: 's_b2', x: 0, y: 0, z: -32, neighbors: [], tag: 'spawn_b' },
    { id: 's_b3', x: 10, y: 0, z: -30, neighbors: [], tag: 'spawn_b' },
    { id: 'w1', x: -22, y: 0, z: 20, neighbors: [], tag: 'lane_left' },
    { id: 'w2', x: -22, y: 0, z: 0, neighbors: [], tag: 'lane_left' },
    { id: 'w3', x: -22, y: 0, z: -20, neighbors: [], tag: 'lane_left' },
    { id: 'e1', x: 22, y: 0, z: 20, neighbors: [], tag: 'lane_right' },
    { id: 'e2', x: 22, y: 0, z: 0, neighbors: [], tag: 'lane_right' },
    { id: 'e3', x: 22, y: 0, z: -20, neighbors: [], tag: 'lane_right' },
    { id: 'rws_base', x: -27.5, y: 0, z: 22.5, neighbors: [], tag: 'lane_left' },
    { id: 'bal_ws', x: -27.5, y: 3.55, z: 10, neighbors: [], tag: 'lane_left', isHighGround: true },
    { id: 'bal_wm', x: -27.5, y: 3.55, z: 0, neighbors: [], tag: 'lane_left', isHighGround: true },
    { id: 'bal_wn', x: -27.5, y: 3.55, z: -10, neighbors: [], tag: 'lane_left', isHighGround: true },
    { id: 'ren_base', x: 27.5, y: 0, z: -22.5, neighbors: [], tag: 'lane_right' },
    { id: 'bal_en', x: 27.5, y: 3.55, z: -10, neighbors: [], tag: 'lane_right', isHighGround: true },
    { id: 'bal_em', x: 27.5, y: 3.55, z: 0, neighbors: [], tag: 'lane_right', isHighGround: true },
    { id: 'bal_es', x: 27.5, y: 3.55, z: 10, neighbors: [], tag: 'lane_right', isHighGround: true },
    { id: 'm1', x: 0, y: 0, z: 18, neighbors: [], tag: 'objective' },
    { id: 'm2', x: -10, y: 0, z: 9, neighbors: [], tag: 'lane_mid' },
    { id: 'm3', x: 10, y: 0, z: 9, neighbors: [], tag: 'lane_mid' },
    { id: 'mc', x: 0, y: 0, z: 5.2, neighbors: [], tag: 'objective' },
    { id: 'm4', x: -10, y: 0, z: -9, neighbors: [], tag: 'lane_mid' },
    { id: 'm5', x: 10, y: 0, z: -9, neighbors: [], tag: 'lane_mid' },
    { id: 'm6', x: 0, y: 0, z: -18, neighbors: [], tag: 'objective' },
  ],
  [
    ['s_a1', 's_a2'], ['s_a2', 's_a3'], ['s_a1', 'w1'], ['s_a2', 'm1'], ['s_a3', 'e1'],
    ['s_b1', 's_b2'], ['s_b2', 's_b3'], ['s_b1', 'w3'], ['s_b2', 'm6'], ['s_b3', 'e3'],
    ['w1', 'w2'], ['w2', 'w3'], ['e1', 'e2'], ['e2', 'e3'],
    ['w1', 'rws_base'], ['rws_base', 'bal_ws'], ['bal_ws', 'bal_wm'], ['bal_wm', 'bal_wn'],
    ['e3', 'ren_base'], ['ren_base', 'bal_en'], ['bal_en', 'bal_em'], ['bal_em', 'bal_es'],
    ['m1', 'm2'], ['m1', 'm3'], ['m2', 'mc'], ['m3', 'mc'],
    ['mc', 'm4'], ['mc', 'm5'], ['m4', 'm6'], ['m5', 'm6'],
    ['w1', 'm2'], ['w2', 'mc'], ['w3', 'm4'],
    ['e1', 'm3'], ['e2', 'mc'], ['e3', 'm5'],
  ]
);

const RELAY_SPIRE: MapDefinition = {
  id: 'relay',
  name: 'RELAY SPIRE',
  location: 'Nordic Signal Ridge',
  description: 'Brutalist server atrium with shatterable glass partitions and cantilevered walkways.',
  bounds: { minX: -32, maxX: 32, minZ: -40, maxZ: 40 },
  floorMaterial: 'tile',
  skyTopHex: '#0b1829',
  skyHorizonHex: '#526d82',
  fogHex: '#43586b',
  fogDensity: 0.0092,
  surgeFogHex: '#0d1624',
  surgeFogDensity: 0.024,
  sunHex: '#d7ebff',
  sunIntensity: 2.35,
  sunPos: { x: -28, y: 34, z: 22 },
  hemiSkyHex: '#6daae0',
  hemiGroundHex: '#1f2630',
  hemiIntensity: 0.96,
  solids: [
    // Perimeter brutalist concrete walls
    { id: 'rw_n', x: 0, y: 0, z: -41, w: 66, h: 7, d: 2, material: 'concrete' },
    { id: 'rw_s', x: 0, y: 0, z: 41, w: 66, h: 7, d: 2, material: 'concrete' },
    { id: 'rw_w', x: -33, y: 0, z: 0, w: 2, h: 7, d: 84, material: 'concrete' },
    { id: 'rw_e', x: 33, y: 0, z: 0, w: 2, h: 7, d: 84, material: 'concrete' },

    // Central orbital relay spire pillar (iconic vertical landmark!)
    { id: 'spire_core', x: 0, y: 0, z: 0, w: 3.4, h: 19, d: 3.4, material: 'metal' },
    { id: 'spire_base', x: 0, y: 0, z: 0, w: 6.2, h: 0.4, d: 6.2, material: 'caution' },

    // Server rack banks flanking center atrium
    { id: 'srv_nw', x: -15, y: 0, z: -13, w: 2.8, h: 3.4, d: 8.5, material: 'metal' },
    { id: 'srv_sw', x: -15, y: 0, z: 13, w: 2.8, h: 3.4, d: 8.5, material: 'metal' },
    { id: 'srv_ne', x: 15, y: 0, z: -13, w: 2.8, h: 3.4, d: 8.5, material: 'metal' },
    { id: 'srv_se', x: 15, y: 0, z: 13, w: 2.8, h: 3.4, d: 8.5, material: 'metal' },

    // Cantilevered upper walkways on W and E + flush ramps
    { id: 'bal_w', x: -27.5, y: 3.2, z: 0, w: 4.5, h: 0.35, d: 26, material: 'metal' },
    { id: 'ramp_rws', x: -27.5, y: 0, z: 17, w: 3.6, h: 3.55, d: 8, material: 'metal', isRamp: true, rampDir: 'nz' },
    { id: 'bal_e', x: 27.5, y: 3.2, z: 0, w: 4.5, h: 0.35, d: 26, material: 'metal' },
    { id: 'ramp_ren', x: 27.5, y: 0, z: -17, w: 3.6, h: 3.55, d: 8, material: 'metal', isRamp: true, rampDir: 'pz' },

    // Atrium low cover desks
    { id: 'desk_s', x: 0, y: 0, z: 14, w: 6.5, h: 1.15, d: 1.4, material: 'concrete', mantleable: true },
    { id: 'desk_n', x: 0, y: 0, z: -14, w: 6.5, h: 1.15, d: 1.4, material: 'concrete', mantleable: true },
    { id: 'desk_w', x: -8.5, y: 0, z: 0, w: 1.3, h: 1.15, d: 5.5, material: 'concrete', mantleable: true },
    { id: 'desk_e', x: 8.5, y: 0, z: 0, w: 1.3, h: 1.15, d: 5.5, material: 'concrete', mantleable: true },

    // Spawn framing blocks
    { id: 'sp_r1', x: -8, y: 0, z: 24, w: 4.8, h: 2.2, d: 1.5, material: 'container_slate' },
    { id: 'sp_r2', x: 8, y: 0, z: 24, w: 4.8, h: 2.2, d: 1.5, material: 'container_slate' },
    { id: 'sp_r3', x: -8, y: 0, z: -24, w: 4.8, h: 2.2, d: 1.5, material: 'container_slate' },
    { id: 'sp_r4', x: 8, y: 0, z: -24, w: 4.8, h: 2.2, d: 1.5, material: 'container_slate' },
  ],
  destructibles: [
    { id: 'rg1', kind: 'glass', x: -7, y: 0.2, z: 9, w: 4.8, h: 2.8, d: 0.24, hp: 18 },
    { id: 'rg2', kind: 'glass', x: 7, y: 0.2, z: 9, w: 4.8, h: 2.8, d: 0.24, hp: 18 },
    { id: 'rg3', kind: 'glass', x: -7, y: 0.2, z: -9, w: 4.8, h: 2.8, d: 0.24, hp: 18 },
    { id: 'rg4', kind: 'glass', x: 7, y: 0.2, z: -9, w: 4.8, h: 2.8, d: 0.24, hp: 18 },
    { id: 'rc1', kind: 'conduit', x: -12, y: 0, z: 0, w: 0.9, h: 2.4, d: 0.9, hp: 35 },
    { id: 'rc2', kind: 'conduit', x: 12, y: 0, z: 0, w: 0.9, h: 2.4, d: 0.9, hp: 35 },
    { id: 'rb1', kind: 'crate', x: -21, y: 0, z: 10, w: 1.3, h: 1.2, d: 1.3, hp: 50 },
    { id: 'rb2', kind: 'crate', x: 21, y: 0, z: -10, w: 1.3, h: 1.2, d: 1.3, hp: 50 },
  ],
  navNodes: relayNodes,
  spawnsHelio: [
    { x: -10, y: 0, z: 31 }, { x: -4, y: 0, z: 33 }, { x: 0, y: 0, z: 30 },
    { x: 5, y: 0, z: 33 }, { x: 10, y: 0, z: 31 },
  ],
  spawnsBrine: [
    { x: -10, y: 0, z: -31 }, { x: -4, y: 0, z: -33 }, { x: 0, y: 0, z: -30 },
    { x: 5, y: 0, z: -33 }, { x: 10, y: 0, z: -31 },
  ],
  domFlags: [
    { id: 'A', x: 0, y: 0, z: 20, radius: 4.0 },
    { id: 'B', x: 0, y: 0, z: 5.2, radius: 3.8 },
    { id: 'C', x: 0, y: 0, z: -20, radius: 4.0 },
  ],
  hardpoints: [
    { id: 'rhp1', label: 'SPIRE ATRIUM', x: 0, y: 0, z: 7, radius: 4.5 },
    { id: 'rhp2', label: 'WEST SERVER', x: -22, y: 0, z: 0, radius: 4.5 },
    { id: 'rhp3', label: 'NORTH LINK', x: 0, y: 0, z: -20, radius: 4.5 },
    { id: 'rhp4', label: 'EAST SERVER', x: 22, y: 0, z: 0, radius: 4.5 },
    { id: 'rhp5', label: 'SOUTH LINK', x: 0, y: 0, z: 20, radius: 4.5 },
  ],
  wallBuys: [
    { id: 'rwb1', weaponId: 'br19_halcyon', cost: 1400, x: -13.4, y: 1.5, z: 13, rotY: Math.PI / 2, label: 'BR-19 HALCYON' },
    { id: 'rwb2', weaponId: 'smg9_scorch', cost: 1350, x: 13.4, y: 1.5, z: 13, rotY: -Math.PI / 2, label: 'SMG-9 SCORCH' },
    { id: 'rwb3', weaponId: 'sr_monolith8', cost: 2500, x: -13.4, y: 1.5, z: -13, rotY: Math.PI / 2, label: 'MONOLITH-8' },
  ],
  mysteryCratePos: { x: 0, y: 0, z: 27 },
  perkTerminals: [
    { id: 'rpt1', perkId: 'rapid_rig', cost: 1500, x: -18, y: 0, z: 26, label: 'RAPID RIG' },
    { id: 'rpt2', perkId: 'perimeter_pulse', cost: 1600, x: 18, y: 0, z: 26, label: 'PERIMETER PULSE' },
  ],
  accentLights: [
    { x: 0, y: 6, z: 4, color: '#22d3ee', intensity: 16, distance: 26, emergency: true },
    { x: 0, y: 6, z: -4, color: '#ef4444', intensity: 14, distance: 24, emergency: true },
    { x: -22, y: 5, z: 0, color: '#f59e0b', intensity: 10, distance: 22 },
    { x: 22, y: 5, z: 0, color: '#22d3ee', intensity: 10, distance: 22 },
  ],
  showcaseCamPos: { x: 7.5, y: 2.5, z: 28 },
  showcaseTarget: { x: 0, y: 1.5, z: 18 },
  showcaseOperatorPos: { x: 1.5, y: 0, z: 22.8 },
  showcaseOperatorYaw: 0.4,
  indoorZones: [{ minX: -32, maxX: 32, minZ: -40, maxZ: 40, maxY: 12 }],
};

// ============================================================
// MAP 3: IRON CROSSING — Shattered Rail Arcade
// Compact CQB freight cars & mezzanine pillars
// ============================================================
const ironNodes = linkNodes(
  [
    { id: 's_a1', x: -9, y: 0, z: 27, neighbors: [], tag: 'spawn_a' },
    { id: 's_a2', x: 0, y: 0, z: 29, neighbors: [], tag: 'spawn_a' },
    { id: 's_a3', x: 9, y: 0, z: 27, neighbors: [], tag: 'spawn_a' },
    { id: 's_b1', x: -9, y: 0, z: -27, neighbors: [], tag: 'spawn_b' },
    { id: 's_b2', x: 0, y: 0, z: -29, neighbors: [], tag: 'spawn_b' },
    { id: 's_b3', x: 9, y: 0, z: -27, neighbors: [], tag: 'spawn_b' },
    { id: 'l1', x: -19, y: 0, z: 17, neighbors: [], tag: 'lane_left' },
    { id: 'l2', x: -19, y: 0, z: 0, neighbors: [], tag: 'lane_left' },
    { id: 'l3', x: -19, y: 0, z: -17, neighbors: [], tag: 'lane_left' },
    { id: 'r1', x: 19, y: 0, z: 17, neighbors: [], tag: 'lane_right' },
    { id: 'r2', x: 19, y: 0, z: 0, neighbors: [], tag: 'lane_right' },
    { id: 'r3', x: 19, y: 0, z: -17, neighbors: [], tag: 'lane_right' },
    { id: 'm1', x: 0, y: 0, z: 16, neighbors: [], tag: 'objective' },
    { id: 'm2', x: -6, y: 0, z: 9.5, neighbors: [], tag: 'lane_mid' },
    { id: 'm3', x: 6, y: 0, z: 9.5, neighbors: [], tag: 'lane_mid' },
    { id: 'mc', x: 0, y: 0, z: 2.8, neighbors: [], tag: 'objective' },
    { id: 'm4', x: -6, y: 0, z: -9.5, neighbors: [], tag: 'lane_mid' },
    { id: 'm5', x: 6, y: 0, z: -9.5, neighbors: [], tag: 'lane_mid' },
    { id: 'm6', x: 0, y: 0, z: -16, neighbors: [], tag: 'objective' },
  ],
  [
    ['s_a1', 's_a2'], ['s_a2', 's_a3'], ['s_a1', 'l1'], ['s_a2', 'm1'], ['s_a3', 'r1'],
    ['s_b1', 's_b2'], ['s_b2', 's_b3'], ['s_b1', 'l3'], ['s_b2', 'm6'], ['s_b3', 'r3'],
    ['l1', 'l2'], ['l2', 'l3'], ['r1', 'r2'], ['r2', 'r3'],
    ['m1', 'm2'], ['m1', 'm3'], ['m2', 'mc'], ['m3', 'mc'],
    ['mc', 'm4'], ['mc', 'm5'], ['m4', 'm6'], ['m5', 'm6'],
    ['l1', 'm2'], ['l2', 'mc'], ['l3', 'm4'],
    ['r1', 'm3'], ['r2', 'mc'], ['r3', 'm5'],
  ]
);

const IRON_CROSSING: MapDefinition = {
  id: 'iron_crossing',
  name: 'IRON CROSSING',
  location: 'Old Freight Concourse',
  description: 'Compact close-quarters rail station split by derailed freight cars and shattered pillars.',
  bounds: { minX: -28, maxX: 28, minZ: -35, maxZ: 35 },
  floorMaterial: 'asphalt',
  skyTopHex: '#191b26',
  skyHorizonHex: '#8c6f5a',
  fogHex: '#6e5c50',
  fogDensity: 0.0112,
  surgeFogHex: '#181110',
  surgeFogDensity: 0.026,
  sunHex: '#ffb977',
  sunIntensity: 2.55,
  sunPos: { x: 24, y: 26, z: -16 },
  hemiSkyHex: '#8295b0',
  hemiGroundHex: '#332820',
  hemiIntensity: 0.88,
  solids: [
    // Station retaining walls
    { id: 'iw_n', x: 0, y: 0, z: -36, w: 58, h: 6.5, d: 2, material: 'brick' },
    { id: 'iw_s', x: 0, y: 0, z: 36, w: 58, h: 6.5, d: 2, material: 'brick' },
    { id: 'iw_w', x: -29, y: 0, z: 0, w: 2, h: 6.5, d: 74, material: 'brick' },
    { id: 'iw_e', x: 29, y: 0, z: 0, w: 2, h: 6.5, d: 74, material: 'brick' },

    // Derailed freight cars cutting mid
    { id: 'train_w', x: -9.5, y: 0, z: 1.5, w: 3.3, h: 3.1, d: 13.5, material: 'container_amber' },
    { id: 'train_e', x: 9.5, y: 0, z: -1.5, w: 3.3, h: 3.1, d: 13.5, material: 'container_slate' },

    // Station structural arch columns
    { id: 'pil_1', x: -16, y: 0, z: 14, w: 1.8, h: 8, d: 1.8, material: 'concrete' },
    { id: 'pil_2', x: 16, y: 0, z: 14, w: 1.8, h: 8, d: 1.8, material: 'concrete' },
    { id: 'pil_3', x: -16, y: 0, z: -14, w: 1.8, h: 8, d: 1.8, material: 'concrete' },
    { id: 'pil_4', x: 16, y: 0, z: -14, w: 1.8, h: 8, d: 1.8, material: 'concrete' },

    // Overhead signal gantry
    { id: 'gantry', x: 0, y: 7.4, z: 0, w: 56, h: 1.0, d: 2.4, material: 'metal', castShadow: false },

    // Ticket kiosks / market stalls
    { id: 'stall_sw', x: -21, y: 0, z: 22, w: 4.2, h: 2.5, d: 3.2, material: 'container_teal' },
    { id: 'stall_ne', x: 21, y: 0, z: -22, w: 4.2, h: 2.5, d: 3.2, material: 'container_teal' },

    // Low concrete crossing barriers
    { id: 'bar_s1', x: -4.5, y: 0, z: 19, w: 4.2, h: 1.1, d: 0.9, material: 'caution', mantleable: true },
    { id: 'bar_s2', x: 4.5, y: 0, z: 19, w: 4.2, h: 1.1, d: 0.9, material: 'caution', mantleable: true },
    { id: 'bar_n1', x: -4.5, y: 0, z: -19, w: 4.2, h: 1.1, d: 0.9, material: 'caution', mantleable: true },
    { id: 'bar_n2', x: 4.5, y: 0, z: -19, w: 4.2, h: 1.1, d: 0.9, material: 'caution', mantleable: true },
    { id: 'bar_mid', x: 0, y: 0, z: 0, w: 3.6, h: 1.1, d: 1.1, material: 'concrete', mantleable: true },
  ],
  destructibles: [
    { id: 'ic1', kind: 'crate', x: -3.5, y: 0, z: 10, w: 1.3, h: 1.2, d: 1.3, hp: 50 },
    { id: 'ic2', kind: 'crate', x: 3.5, y: 0, z: -10, w: 1.3, h: 1.2, d: 1.3, hp: 50 },
    { id: 'ic3', kind: 'barrier', x: -16, y: 0, z: 0, w: 3.0, h: 1.15, d: 0.65, hp: 80 },
    { id: 'ic4', kind: 'barrier', x: 16, y: 0, z: 0, w: 3.0, h: 1.15, d: 0.65, hp: 80 },
    { id: 'ic5', kind: 'conduit', x: -6, y: 0, z: -5, w: 0.9, h: 2.2, d: 0.9, hp: 35 },
    { id: 'ic6', kind: 'conduit', x: 6, y: 0, z: 5, w: 0.9, h: 2.2, d: 0.9, hp: 35 },
  ],
  navNodes: ironNodes,
  spawnsHelio: [
    { x: -9, y: 0, z: 27 }, { x: -3, y: 0, z: 29 }, { x: 2, y: 0, z: 28 },
    { x: 9, y: 0, z: 27 },
  ],
  spawnsBrine: [
    { x: -9, y: 0, z: -27 }, { x: -3, y: 0, z: -29 }, { x: 2, y: 0, z: -28 },
    { x: 9, y: 0, z: -27 },
  ],
  domFlags: [
    { id: 'A', x: 0, y: 0, z: 18, radius: 3.8 },
    { id: 'B', x: 0, y: 0, z: 2.8, radius: 4.0 },
    { id: 'C', x: 0, y: 0, z: -18, radius: 3.8 },
  ],
  hardpoints: [
    { id: 'ihp1', label: 'CROSSING MID', x: 0, y: 0, z: 2.8, radius: 4.2 },
    { id: 'ihp2', label: 'WEST PLATFORM', x: -20, y: 0, z: 0, radius: 4.2 },
    { id: 'ihp3', label: 'NORTH TRACK', x: 0, y: 0, z: -18, radius: 4.2 },
    { id: 'ihp4', label: 'EAST PLATFORM', x: 20, y: 0, z: 0, radius: 4.2 },
    { id: 'ihp5', label: 'SOUTH TRACK', x: 0, y: 0, z: 18, radius: 4.2 },
  ],
  wallBuys: [
    { id: 'iwb1', weaponId: 'sg12_breaker', cost: 950, x: -7.7, y: 1.5, z: 1.5, rotY: Math.PI / 2, label: 'SG-12 BREAKER' },
    { id: 'iwb2', weaponId: 'smg7_whisper', cost: 1000, x: 7.7, y: 1.5, z: -1.5, rotY: -Math.PI / 2, label: 'SMG-7 WHISPER' },
  ],
  mysteryCratePos: { x: 0, y: 0, z: 24 },
  perkTerminals: [
    { id: 'ipt1', perkId: 'rapid_rig', cost: 1500, x: -15, y: 0, z: 23, label: 'RAPID RIG' },
    { id: 'ipt2', perkId: 'reactive_weave', cost: 1800, x: 15, y: 0, z: 23, label: 'REACTIVE WEAVE' },
  ],
  accentLights: [
    { x: 0, y: 5.2, z: 0, color: '#f59e0b', intensity: 16, distance: 25, emergency: true },
    { x: -18, y: 4.5, z: 0, color: '#ef4444', intensity: 10, distance: 20, emergency: true },
    { x: 18, y: 4.5, z: 0, color: '#22d3ee', intensity: 10, distance: 20 },
  ],
  showcaseCamPos: { x: 6, y: 2.3, z: 26 },
  showcaseTarget: { x: 0, y: 1.4, z: 15 },
  showcaseOperatorPos: { x: 1.4, y: 0, z: 20.8 },
  showcaseOperatorYaw: 0.42,
  indoorZones: [{ minX: -28, maxX: 28, minZ: -35, maxZ: 35, maxY: 9 }],
};

// ============================================================
// MAP 4: BREAKWATER — Coastal Sea-Wall Bastion & Overpass
// Asymmetric 3-lane layout: X in [-32, 32], Z in [-38, 38]
// ============================================================
const breakwaterNodes = linkNodes(
  [
    { id: 'bs_a1', x: -10, y: 0, z: 30, neighbors: [], tag: 'spawn_a' },
    { id: 'bs_a2', x: 0, y: 0, z: 31, neighbors: [], tag: 'spawn_a' },
    { id: 'bs_a3', x: 11, y: 0, z: 29, neighbors: [], tag: 'spawn_a' },
    { id: 'bs_b1', x: -10, y: 0, z: -30, neighbors: [], tag: 'spawn_b' },
    { id: 'bs_b2', x: 0, y: 0, z: -31, neighbors: [], tag: 'spawn_b' },
    { id: 'bs_b3', x: 11, y: 0, z: -29, neighbors: [], tag: 'spawn_b' },

    // West sea-wall flank
    { id: 'bw1', x: -22, y: 0, z: 20, neighbors: [], tag: 'lane_left' },
    { id: 'bw2', x: -21, y: 0, z: 7, neighbors: [], tag: 'lane_left', isCover: true },
    { id: 'bw3', x: -22, y: 0, z: -7, neighbors: [], tag: 'lane_left', isCover: true },
    { id: 'bw4', x: -22, y: 0, z: -20, neighbors: [], tag: 'lane_left' },

    // Mid courtyard + elevated bridge deck
    { id: 'bm1', x: 0, y: 0, z: 18, neighbors: [], tag: 'objective' },
    { id: 'bm2', x: -11, y: 0, z: 9, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'bm3', x: 11, y: 0, z: 9, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'bm_c', x: 0, y: 0, z: 0, neighbors: [], tag: 'objective' },
    { id: 'bm4', x: -11, y: 0, z: -9, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'bm5', x: 11, y: 0, z: -9, neighbors: [], tag: 'lane_mid', isCover: true },
    { id: 'bm6', x: 0, y: 0, z: -18, neighbors: [], tag: 'objective' },

    // East concrete quay & ramp to high deck
    { id: 'be1', x: 22, y: 0, z: 20, neighbors: [], tag: 'lane_right' },
    { id: 'be_ramp_s', x: 21, y: 0, z: 12, neighbors: [], tag: 'lane_right' },
    { id: 'be_high', x: 21, y: 2.8, z: 0, neighbors: [], tag: 'lane_right', isHighGround: true },
    { id: 'be_ramp_n', x: 21, y: 0, z: -12, neighbors: [], tag: 'lane_right' },
    { id: 'be2', x: 22, y: 0, z: -20, neighbors: [], tag: 'lane_right' },
  ],
  [
    ['bs_a1', 'bs_a2'], ['bs_a2', 'bs_a3'], ['bs_a1', 'bw1'], ['bs_a1', 'bm1'], ['bs_a2', 'bm1'], ['bs_a3', 'be1'],
    ['bs_b1', 'bs_b2'], ['bs_b2', 'bs_b3'], ['bs_b1', 'bw4'], ['bs_b1', 'bm6'], ['bs_b2', 'bm6'], ['bs_b3', 'be2'],
    ['bw1', 'bw2'], ['bw2', 'bw3'], ['bw3', 'bw4'],
    ['bm1', 'bm2'], ['bm1', 'bm3'], ['bm2', 'bm_c'], ['bm3', 'bm_c'],
    ['bm_c', 'bm4'], ['bm_c', 'bm5'], ['bm4', 'bm6'], ['bm5', 'bm6'],
    ['bw1', 'bm2'], ['bw2', 'bm_c'], ['bw3', 'bm4'], ['bw4', 'bm6'],
    ['be1', 'be_ramp_s'], ['be_ramp_s', 'be_high'], ['be_high', 'be_ramp_n'], ['be_ramp_n', 'be2'],
    ['be1', 'bm3'], ['be_ramp_s', 'bm3'], ['be_ramp_n', 'bm5'], ['be2', 'bm5'],
  ]
);

const BREAKWATER: MapDefinition = {
  id: 'breakwater',
  name: 'BREAKWATER',
  location: 'North Sea Tidal Bastion',
  description: 'Storm-lashed concrete seawall with tetrapod islands, flooded sluiceways, and an east flank bridge.',
  bounds: { minX: -32, maxX: 32, minZ: -38, maxZ: 38 },
  floorMaterial: 'concrete',
  skyTopHex: '#1b3854',
  skyHorizonHex: '#8ea2b3',
  fogHex: '#6e8192',
  fogDensity: 0.0082,
  surgeFogHex: '#0d1924',
  surgeFogDensity: 0.025,
  sunHex: '#ffe2be',
  sunIntensity: 2.65,
  sunPos: { x: -30, y: 24, z: 22 },
  hemiSkyHex: '#8fb9de',
  hemiGroundHex: '#2f353b',
  hemiIntensity: 1.05,
  solids: [
    // Perimeter bastion walls
    { id: 'bw_n', x: 0, y: 0, z: -39, w: 66, h: 6.2, d: 2, material: 'concrete' },
    { id: 'bw_s', x: 0, y: 0, z: 39, w: 66, h: 6.2, d: 2, material: 'concrete' },
    { id: 'bw_w', x: -33, y: 0, z: 0, w: 2, h: 6.2, d: 80, material: 'concrete' },
    { id: 'bw_e', x: 33, y: 0, z: 0, w: 2, h: 6.2, d: 80, material: 'concrete' },

    // West sea-wall bunker blocks
    { id: 'bw_blk_sw', x: -24, y: 0, z: 14, w: 5.2, h: 2.8, d: 6.4, material: 'concrete' },
    { id: 'bw_blk_nw', x: -24, y: 0, z: -14, w: 5.2, h: 2.8, d: 6.4, material: 'concrete' },
    { id: 'bw_cov_w', x: -16, y: 0, z: 0, w: 2.2, h: 1.25, d: 5.4, material: 'caution', mantleable: true },

    // Mid tide-break cover islands
    { id: 'bw_mid_sw', x: -6.5, y: 0, z: 9, w: 4.8, h: 1.3, d: 2.0, material: 'concrete', mantleable: true },
    { id: 'bw_mid_se', x: 6.5, y: 0, z: 9, w: 4.8, h: 1.3, d: 2.0, material: 'concrete', mantleable: true },
    { id: 'bw_mid_nw', x: -6.5, y: 0, z: -9, w: 4.8, h: 1.3, d: 2.0, material: 'concrete', mantleable: true },
    { id: 'bw_mid_ne', x: 6.5, y: 0, z: -9, w: 4.8, h: 1.3, d: 2.0, material: 'concrete', mantleable: true },
    { id: 'bw_center_c1', x: -1.4, y: 0, z: 0, w: 1.4, h: 2.4, d: 3.4, material: 'container_teal' },
    { id: 'bw_center_c2', x: 1.4, y: 0, z: 0, w: 1.4, h: 2.4, d: 3.4, material: 'container_slate' },

    // East elevated coastal overpass & twin ramps (deck top at y=2.8 flush with ramps)
    { id: 'bw_deck', x: 21, y: 2.35, z: 0, w: 7.4, h: 0.45, d: 13.0, material: 'metal' },
    { id: 'bw_deck_p1', x: 18.0, y: 0, z: 5.8, w: 0.9, h: 2.35, d: 0.9, material: 'concrete' },
    { id: 'bw_deck_p2', x: 24.0, y: 0, z: 5.8, w: 0.9, h: 2.35, d: 0.9, material: 'concrete' },
    { id: 'bw_deck_p3', x: 18.0, y: 0, z: -5.8, w: 0.9, h: 2.35, d: 0.9, material: 'concrete' },
    { id: 'bw_deck_p4', x: 24.0, y: 0, z: -5.8, w: 0.9, h: 2.35, d: 0.9, material: 'concrete' },
    { id: 'bw_ramp_s', x: 21, y: 0, z: 11.2, w: 5.2, h: 2.8, d: 9.4, material: 'metal', isRamp: true, rampDir: 'nz' },
    { id: 'bw_ramp_n', x: 21, y: 0, z: -11.2, w: 5.2, h: 2.8, d: 9.4, material: 'metal', isRamp: true, rampDir: 'pz' },
    { id: 'bw_deck_rail', x: 17.55, y: 2.8, z: 0, w: 0.45, h: 1.05, d: 12.6, material: 'caution' },

    // Cargo staging containers near spawns
    { id: 'bw_sp_s', x: -11, y: 0, z: 24, w: 5.6, h: 2.7, d: 2.6, material: 'container_amber' },
    { id: 'bw_sp_n', x: 11, y: 0, z: -24, w: 5.6, h: 2.7, d: 2.6, material: 'container_amber' },
  ],
  destructibles: [
    { id: 'bwd1', kind: 'crate', x: -11, y: 0, z: 2, w: 1.35, h: 1.25, d: 1.35, hp: 50 },
    { id: 'bwd2', kind: 'crate', x: 11, y: 0, z: -2, w: 1.35, h: 1.25, d: 1.35, hp: 50 },
    { id: 'bwd3', kind: 'barrier', x: 0, y: 0, z: 15, w: 3.2, h: 1.15, d: 0.65, hp: 80 },
    { id: 'bwd4', kind: 'barrier', x: 0, y: 0, z: -15, w: 3.2, h: 1.15, d: 0.65, hp: 80 },
    { id: 'bwd5', kind: 'conduit', x: 16.5, y: 0, z: 6, w: 0.9, h: 2.2, d: 0.9, hp: 35 },
    { id: 'bwd6', kind: 'glass', x: 17.55, y: 3.0, z: -3.5, w: 0.22, h: 1.4, d: 2.2, hp: 20 },
  ],
  navNodes: breakwaterNodes,
  spawnsHelio: [
    { x: -10, y: 0, z: 30 }, { x: -3, y: 0, z: 32 }, { x: 4, y: 0, z: 31 }, { x: 11, y: 0, z: 29 },
  ],
  spawnsBrine: [
    { x: -10, y: 0, z: -30 }, { x: -3, y: 0, z: -32 }, { x: 4, y: 0, z: -31 }, { x: 11, y: 0, z: -29 },
  ],
  domFlags: [
    { id: 'A', x: 0, y: 0, z: 18, radius: 4.0 },
    { id: 'B', x: 0, y: 0, z: 0, radius: 4.4 },
    { id: 'C', x: 0, y: 0, z: -18, radius: 4.0 },
  ],
  hardpoints: [
    { id: 'bhp1', label: 'SLUICE CENTER', x: 0, y: 0, z: 0, radius: 4.4 },
    { id: 'bhp2', label: 'OVERPASS DECK', x: 21, y: 2.8, z: 0, radius: 4.0 },
    { id: 'bhp3', label: 'NORTH LOCK', x: 0, y: 0, z: -18, radius: 4.2 },
    { id: 'bhp4', label: 'WEST SEAWALL', x: -20, y: 0, z: 0, radius: 4.2 },
    { id: 'bhp5', label: 'SOUTH LOCK', x: 0, y: 0, z: 18, radius: 4.2 },
  ],
  wallBuys: [
    { id: 'bwb1', weaponId: 'br19_halcyon', cost: 1100, x: -21.2, y: 1.5, z: 14, rotY: Math.PI / 2, label: 'BR-19 HALCYON' },
    { id: 'bwb2', weaponId: 'lmg6_bastion', cost: 1550, x: 17.1, y: 1.5, z: 0, rotY: -Math.PI / 2, label: 'LMG-6 BASTION' },
  ],
  mysteryCratePos: { x: 0, y: 0, z: 25 },
  perkTerminals: [
    { id: 'bpt1', perkId: 'signal_veil', cost: 1400, x: -16, y: 0, z: 24, label: 'SIGNAL VEIL' },
    { id: 'bpt2', perkId: 'perimeter_pulse', cost: 1600, x: 16, y: 0, z: 24, label: 'PERIMETER PULSE' },
  ],
  accentLights: [
    { x: 0, y: 5.0, z: 0, color: '#22d3ee', intensity: 16, distance: 26 },
    { x: 21, y: 6.2, z: 0, color: '#f59e0b', intensity: 15, distance: 22, emergency: true },
    { x: -21, y: 4.6, z: 0, color: '#ef4444', intensity: 11, distance: 20, emergency: true },
  ],
  showcaseCamPos: { x: 7.5, y: 2.6, z: 27 },
  showcaseTarget: { x: 0, y: 1.5, z: 14 },
  showcaseOperatorPos: { x: 1.8, y: 0, z: 21.5 },
  showcaseOperatorYaw: 0.36,
  indoorZones: [{ minX: 17, maxX: 25, minZ: -6, maxZ: 6, maxY: 2.8 }],
};

export type CombatMapDefinition = MapDefinition & { id: MapId };

export const MAPS: Record<MapId, CombatMapDefinition> = {
  drydock: DRYDOCK_09 as CombatMapDefinition,
  relay: RELAY_SPIRE as CombatMapDefinition,
  iron_crossing: IRON_CROSSING as CombatMapDefinition,
  breakwater: BREAKWATER as CombatMapDefinition,
};

export const MAP_LIST: CombatMapDefinition[] = [
  MAPS.drydock,
  MAPS.relay,
  MAPS.iron_crossing,
  MAPS.breakwater,
];

// Dedicated Live Firing Range Map
export const FIRING_RANGE_MAP: MapDefinition = {
  id: 'range',
  name: 'FIRING RANGE',
  location: 'Helio-Forge Ballistics Bay',
  description: 'Armored moving targets at 10m, 25m, and 50m with live DPS telemetry.',
  bounds: { minX: -14, maxX: 14, minZ: -58, maxZ: 8 },
  floorMaterial: 'concrete',
  skyTopHex: '#121d2b',
  skyHorizonHex: '#3c5064',
  fogHex: '#2e3f50',
  fogDensity: 0.005,
  surgeFogHex: '#121d2b',
  surgeFogDensity: 0.008,
  sunHex: '#ffe3bd',
  sunIntensity: 2.2,
  sunPos: { x: 12, y: 28, z: 14 },
  hemiSkyHex: '#9ac5eb',
  hemiGroundHex: '#323842',
  hemiIntensity: 1.0,
  solids: [
    { id: 'fr_n', x: 0, y: 0, z: -59, w: 30, h: 6, d: 2, material: 'concrete' },
    { id: 'fr_s', x: 0, y: 0, z: 9, w: 30, h: 6, d: 2, material: 'concrete' },
    { id: 'fr_w', x: -15, y: 0, z: -25, w: 2, h: 6, d: 70, material: 'concrete' },
    { id: 'fr_e', x: 15, y: 0, z: -25, w: 2, h: 6, d: 70, material: 'concrete' },
    // Firing booth counter
    { id: 'fr_desk', x: 0, y: 0, z: -2.2, w: 12, h: 0.95, d: 0.9, material: 'metal' },
    // Distance lane markers on floor
    { id: 'fr_m10', x: 0, y: 0, z: -10, w: 24, h: 0.04, d: 0.4, material: 'caution' },
    { id: 'fr_m25', x: 0, y: 0, z: -25, w: 24, h: 0.04, d: 0.4, material: 'caution' },
    { id: 'fr_m50', x: 0, y: 0, z: -50, w: 24, h: 0.04, d: 0.4, material: 'caution' },
    // Side ballistic dividers
    { id: 'fr_d1', x: -7, y: 0, z: -2, w: 0.35, h: 2.5, d: 4, material: 'container_slate' },
    { id: 'fr_d2', x: 7, y: 0, z: -2, w: 0.35, h: 2.5, d: 4, material: 'container_slate' },
  ],
  destructibles: [
    { id: 'fr_glass', kind: 'glass', x: -9.5, y: 0.2, z: -12, w: 2.4, h: 2.2, d: 0.22, hp: 20 },
    { id: 'fr_crate', kind: 'crate', x: 9.5, y: 0, z: -12, w: 1.35, h: 1.25, d: 1.35, hp: 55 },
    { id: 'fr_cond', kind: 'conduit', x: 9.5, y: 0, z: -22, w: 0.9, h: 2.2, d: 0.9, hp: 35 },
  ],
  navNodes: [],
  spawnsHelio: [{ x: 0, y: 0, z: 0.5 }],
  spawnsBrine: [{ x: 0, y: 0, z: -50 }],
  domFlags: [],
  hardpoints: [],
  wallBuys: [],
  perkTerminals: [],
  accentLights: [
    { x: 0, y: 4.8, z: -10, color: '#22d3ee', intensity: 12, distance: 20 },
    { x: 0, y: 4.8, z: -25, color: '#f59e0b', intensity: 12, distance: 22 },
    { x: 0, y: 4.8, z: -50, color: '#ef4444', intensity: 14, distance: 24 },
  ],
  showcaseCamPos: { x: 0, y: 1.65, z: 1.5 },
  showcaseTarget: { x: 0, y: 1.4, z: -25 },
  showcaseOperatorPos: { x: 0, y: 0, z: 0 },
  showcaseOperatorYaw: 0,
  indoorZones: [{ minX: -15, maxX: 15, minZ: -59, maxZ: 9, maxY: 7 }],
};
