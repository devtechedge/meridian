import { AABB, MapEventDef, MapEventId, MapId, Vec3 } from '../types';

export interface ActiveMapEventSnapshot {
  id: MapEventId;
  label: string;
  phase: 'idle' | 'telegraph' | 'active' | 'done';
  timeRemainingSec: number;
  progress: number; // 0..1
  hazardBox: AABB | null;
  empActive: boolean;
  waterSurgeDepthM: number;
  trainPosX: number | null;
  craneContainerY: number | null;
}

export const DEFAULT_MAP_EVENTS: Record<MapId, MapEventDef> = {
  drydock: {
    id: 'crane_drop',
    label: 'Gantry Container Drop',
    triggerAtSec: 38,
    telegraphSec: 6,
    activeSec: 8,
  },
  breakwater: {
    id: 'storm_surge_wave',
    label: 'Rogue Seawall Surge',
    triggerAtSec: 42,
    telegraphSec: 5,
    activeSec: 12,
  },
  iron_crossing: {
    id: 'freight_train',
    label: 'Armored Freight Transit',
    triggerAtSec: 32,
    telegraphSec: 5,
    activeSec: 9,
  },
  relay: {
    id: 'emp_pulse',
    label: 'Dish EMP Discharge',
    triggerAtSec: 36,
    telegraphSec: 5,
    activeSec: 10,
  },
};

/**
 * Deterministic mid-match signature event director for all 4 combat maps.
 */
export class MapEventDirector {
  private mapId: MapId | 'range';
  private def: MapEventDef | null;
  private elapsedSec = 0;
  private phase: 'idle' | 'telegraph' | 'active' | 'done' = 'idle';
  private phaseTimerSec = 0;

  constructor(mapId: MapId | 'range', customDef?: MapEventDef) {
    this.mapId = mapId;
    this.def = mapId === 'range' ? null : (customDef ?? DEFAULT_MAP_EVENTS[mapId]);
  }

  public reset(mapId: MapId | 'range', customDef?: MapEventDef): void {
    this.mapId = mapId;
    this.def = mapId === 'range' ? null : (customDef ?? DEFAULT_MAP_EVENTS[mapId]);
    this.elapsedSec = 0;
    this.phase = 'idle';
    this.phaseTimerSec = 0;
  }

  public forceTrigger(): void {
    if (!this.def) return;
    this.phase = 'telegraph';
    this.phaseTimerSec = this.def.telegraphSec;
  }

  public tick(dt: number): ActiveMapEventSnapshot | null {
    if (!this.def) return null;
    const safeDt = Math.max(0, dt);
    this.elapsedSec += safeDt;

    if (this.phase === 'idle' && this.elapsedSec >= this.def.triggerAtSec) {
      this.phase = 'telegraph';
      this.phaseTimerSec = this.def.telegraphSec;
    } else if (this.phase === 'telegraph') {
      this.phaseTimerSec -= safeDt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'active';
        this.phaseTimerSec = this.def.activeSec;
      }
    } else if (this.phase === 'active') {
      this.phaseTimerSec -= safeDt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'done';
        this.phaseTimerSec = 0;
      }
    }

    if (this.phase === 'idle') return null;

    const total = this.phase === 'telegraph' ? this.def.telegraphSec : this.def.activeSec;
    const progress =
      this.phase === 'done'
        ? 1
        : Math.max(0, Math.min(1, 1 - this.phaseTimerSec / Math.max(0.01, total)));

    let hazardBox: AABB | null = null;
    let empActive = false;
    let waterSurgeDepthM = 0;
    let trainPosX: number | null = null;
    let craneContainerY: number | null = null;

    if (this.def.id === 'freight_train' && this.phase === 'active') {
      const tx = -42 + progress * 84;
      trainPosX = tx;
      hazardBox = {
        id: 'evt_freight_train',
        minX: tx - 9,
        maxX: tx + 9,
        minY: 0,
        maxY: 3.8,
        minZ: -2.4,
        maxZ: 2.4,
        material: 'armored_steel',
        penetrable: false,
        active: true,
      };
    } else if (this.def.id === 'crane_drop') {
      const cy = this.phase === 'telegraph' ? 14 - progress * 5 : this.phase === 'active' ? Math.max(0, 9 - progress * 9) : 0;
      craneContainerY = cy;
      if (this.phase === 'done' || (this.phase === 'active' && cy <= 0.5)) {
        hazardBox = {
          id: 'evt_dropped_container',
          minX: -2.8,
          maxX: 2.8,
          minY: 0,
          maxY: 2.6,
          minZ: -1.4,
          maxZ: 1.4,
          material: 'container_amber',
          penetrable: false,
          active: true,
        };
      }
    } else if (this.def.id === 'storm_surge_wave' && this.phase === 'active') {
      waterSurgeDepthM = Math.sin(progress * Math.PI) * 0.65;
    } else if (this.def.id === 'emp_pulse' && this.phase === 'active') {
      empActive = true;
    }

    return {
      id: this.def.id,
      label: this.def.label,
      phase: this.phase,
      timeRemainingSec: Math.max(0, this.phaseTimerSec),
      progress,
      hazardBox,
      empActive,
      waterSurgeDepthM,
      trainPosX,
      craneContainerY,
    };
  }

  public getEventOrigin(): Vec3 {
    if (this.mapId === 'iron_crossing') return { x: 0, y: 1.5, z: 0 };
    if (this.mapId === 'drydock') return { x: 0, y: 2.0, z: 0 };
    if (this.mapId === 'breakwater') return { x: 0, y: 0.4, z: 0 };
    return { x: 0, y: 8.0, z: 0 };
  }
}
