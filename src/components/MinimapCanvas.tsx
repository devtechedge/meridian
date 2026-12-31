'use client';

import { memo, useEffect, useRef } from 'react';
import { FIRING_RANGE_MAP, MAPS } from '../game/data/maps';
import { MapDefinition, MapId, MinimapBlip, Vec3 } from '../game/types';

interface MinimapCanvasProps {
  mapId: MapId | 'range';
  playerPos: Vec3;
  playerYawRad: number;
  blips: MinimapBlip[];
  sweepAngle: number;
  reconActive: boolean;
  staticNoise: number;
}

const SIZE = 148;
const HALF = SIZE * 0.5;
const RADIUS = HALF - 4;
const SCALE = 2.05; // px per meter

function resolveMapDef(mapId: MapId | 'range'): MapDefinition {
  if (mapId === 'range') return FIRING_RANGE_MAP;
  return MAPS[mapId] ?? MAPS.drydock;
}

interface CachedMapLayer {
  mapId: MapId | 'range';
  canvas: HTMLCanvasElement;
  originX: number;
  originZ: number;
  worldW: number;
  worldD: number;
  pxScale: number;
}

function buildStaticMapLayer(mapId: MapId | 'range', pxScale: number): CachedMapLayer {
  const mapDef = resolveMapDef(mapId);
  const pad = 4;
  const minX = mapDef.bounds.minX - pad;
  const maxX = mapDef.bounds.maxX + pad;
  const minZ = mapDef.bounds.minZ - pad;
  const maxZ = mapDef.bounds.maxZ + pad;
  const worldW = maxX - minX;
  const worldD = maxZ - minZ;

  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.ceil(worldW * pxScale));
  off.height = Math.max(1, Math.ceil(worldD * pxScale));
  const octx = off.getContext('2d');
  if (octx) {
    // Water pit bounds (e.g., Drydock central sunken basin)
    if (mapDef.hasWaterPit && mapDef.waterPitBounds) {
      const wb = mapDef.waterPitBounds;
      octx.fillStyle = 'rgba(14, 116, 144, 0.35)';
      octx.fillRect(
        (wb.x - wb.w * 0.5 - minX) * pxScale,
        (wb.z - wb.d * 0.5 - minZ) * pxScale,
        wb.w * pxScale,
        wb.d * pxScale
      );
      octx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
      octx.lineWidth = Math.max(1, pxScale * 0.35);
      octx.strokeRect(
        (wb.x - wb.w * 0.5 - minX) * pxScale,
        (wb.z - wb.d * 0.5 - minZ) * pxScale,
        wb.w * pxScale,
        wb.d * pxScale
      );
    }

    // Elevated ramps and catwalks outline
    for (const s of mapDef.solids) {
      const rx = (s.x - s.w * 0.5 - minX) * pxScale;
      const rz = (s.z - s.d * 0.5 - minZ) * pxScale;
      const rw = Math.max(2, s.w * pxScale);
      const rd = Math.max(2, s.d * pxScale);

      if (s.isRamp) {
        octx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        octx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        octx.lineWidth = Math.max(1, pxScale * 0.35);
        octx.fillRect(rx, rz, rw, rd);
        octx.strokeRect(rx, rz, rw, rd);
        continue;
      }

      if (s.y >= 2.0 && s.y <= 4.0 && s.h <= 0.6) {
        octx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        octx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
        octx.lineWidth = Math.max(1, pxScale * 0.35);
        octx.fillRect(rx, rz, rw, rd);
        octx.strokeRect(rx, rz, rw, rd);
        continue;
      }

      if (s.h < 0.8 || s.y > 4) continue;
      octx.fillStyle = 'rgba(100, 116, 139, 0.38)';
      octx.fillRect(rx, rz, rw, rd);
    }
  }

  return { mapId, canvas: off, originX: minX, originZ: minZ, worldW, worldD, pxScale };
}

function MinimapCanvasImpl({
  mapId,
  playerPos,
  playerYawRad,
  blips,
  sweepAngle,
  reconActive,
  staticNoise,
}: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapLayerRef = useRef<CachedMapLayer | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const backingSize = Math.round(SIZE * dpr);
    if (c.width !== backingSize || c.height !== backingSize) {
      c.width = backingSize;
      c.height = backingSize;
    }

    const ctx = c.getContext('2d');
    if (!ctx) return;

    const layerScale = SCALE * dpr;
    if (
      !mapLayerRef.current ||
      mapLayerRef.current.mapId !== mapId ||
      Math.abs(mapLayerRef.current.pxScale - layerScale) > 0.05
    ) {
      mapLayerRef.current = buildStaticMapLayer(mapId, layerScale);
    }
    const layer = mapLayerRef.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(HALF, HALF, RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Base radar background
    ctx.fillStyle = 'rgba(9, 13, 20, 0.9)';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Subtle range rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (const r of [24, 48, 70]) {
      ctx.beginPath();
      ctx.arc(HALF, HALF, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw cached static map geometry rotated to player heading
    ctx.save();
    ctx.translate(HALF, HALF);
    ctx.rotate(playerYawRad);
    ctx.drawImage(
      layer.canvas,
      (layer.originX - playerPos.x) * SCALE,
      (layer.originZ - playerPos.z) * SCALE,
      layer.worldW * SCALE,
      layer.worldD * SCALE
    );
    ctx.restore();

    const cosY = Math.cos(playerYawRad);
    const sinY = Math.sin(playerYawRad);
    const toScreen = (wx: number, wz: number): [number, number, number] => {
      const dx = (wx - playerPos.x) * SCALE;
      const dz = (wz - playerPos.z) * SCALE;
      const sx = dx * cosY - dz * sinY;
      const sy = dx * sinY + dz * cosY;
      return [sx, sy, Math.hypot(sx, sy)];
    };

    // Blips rendered in upright screen space so objective labels never rotate upside-down
    for (const b of blips) {
      const [rawSx, rawSy, dist] = toScreen(b.x, b.z);
      let sx = rawSx;
      let sy = rawSy;
      const isObjective = b.kind === 'flag' || b.kind === 'hardpoint' || b.kind === 'ping';
      const maxR = isObjective ? RADIUS - 8 : RADIUS - 4;
      if (dist > maxR) {
        if (!isObjective) continue;
        const k = maxR / dist;
        sx *= k;
        sy *= k;
      }
      const px = HALF + sx;
      const py = HALF + sy;

      if (b.kind === 'ally') {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'enemy' || b.kind === 'infected') {
        ctx.fillStyle = b.kind === 'infected' ? '#f97316' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'flag' || b.kind === 'hardpoint') {
        ctx.fillStyle =
          b.owner === 'helio'
            ? '#22d3ee'
            : b.owner === 'brine'
              ? '#ef4444'
              : '#f59e0b';
        ctx.fillRect(px - 5.5, py - 5.5, 11, 11);
        ctx.fillStyle = '#090c11';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label ?? 'H', px, py + 0.5);
      } else if (b.kind === 'turret') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(px, py - 4);
        ctx.lineTo(px + 4, py + 4);
        ctx.lineTo(px - 4, py + 4);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'ping') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.kind === 'dogtag_ally' || b.kind === 'dogtag_enemy') {
        ctx.fillStyle = b.kind === 'dogtag_ally' ? '#22d3ee' : '#ef4444';
        ctx.strokeStyle = '#090c11';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px, py - 3.6);
        ctx.lineTo(px + 3.6, py);
        ctx.lineTo(px, py + 3.6);
        ctx.lineTo(px - 3.6, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Recon drone angular sweep wedge gradient
    if (reconActive) {
      ctx.save();
      ctx.translate(HALF, HALF);
      ctx.rotate(sweepAngle);
      const conic =
        typeof ctx.createConicGradient === 'function'
          ? ctx.createConicGradient(-0.55, 0, 0)
          : null;
      if (conic) {
        conic.addColorStop(0, 'rgba(34, 211, 238, 0.0)');
        conic.addColorStop(0.14, 'rgba(34, 211, 238, 0.42)');
        conic.addColorStop(0.16, 'rgba(34, 211, 238, 0.0)');
        conic.addColorStop(1, 'rgba(34, 211, 238, 0.0)');
        ctx.fillStyle = conic;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, RADIUS, -0.55, 0.35);
        ctx.closePath();
        ctx.fill();
      } else {
        const grad = ctx.createLinearGradient(0, -RADIUS * 0.4, 0, RADIUS * 0.4);
        grad.addColorStop(0, 'rgba(34, 211, 238, 0.02)');
        grad.addColorStop(1, 'rgba(34, 211, 238, 0.36)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, RADIUS, -0.55, 0.35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Static Surge interference
    if (staticNoise > 0.05) {
      ctx.fillStyle = `rgba(34, 211, 238, ${Math.min(0.25, staticNoise * 0.25)})`;
      for (let i = 0; i < Math.round(staticNoise * 12); i++) {
        const y = Math.random() * SIZE;
        ctx.fillRect(0, y, SIZE, 1.5);
      }
    }

    // Center player chevron (always pointing up)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(HALF, HALF - 6);
    ctx.lineTo(HALF + 4.5, HALF + 5);
    ctx.lineTo(HALF, HALF + 2.5);
    ctx.lineTo(HALF - 4.5, HALF + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Outer hairline ring
    ctx.strokeStyle = staticNoise > 0.1 ? 'rgba(34, 211, 238, 0.65)' : 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(HALF, HALF, RADIUS, 0, Math.PI * 2);
    ctx.stroke();

    // North compass tick rotating around perimeter
    const northAngle = playerYawRad - Math.PI / 2;
    const nx = HALF + Math.cos(northAngle) * (RADIUS - 1);
    const ny = HALF + Math.sin(northAngle) * (RADIUS - 1);
    ctx.fillStyle = '#090c11';
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }, [mapId, playerPos, playerYawRad, blips, sweepAngle, reconActive, staticNoise]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      width={SIZE}
      height={SIZE}
      style={{ width: `${SIZE}px`, height: `${SIZE}px` }}
      className="block rounded-full"
      aria-label="Tactical minimap radar"
    />
  );
}

export const MinimapCanvas = memo(MinimapCanvasImpl);
