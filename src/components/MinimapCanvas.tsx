'use client';

import { useEffect, useRef } from 'react';
import { MAPS } from '../game/data/maps';
import { MapId, MinimapBlip, Vec3 } from '../game/types';

interface MinimapCanvasProps {
  mapId: MapId;
  playerPos: Vec3;
  playerYawRad: number;
  blips: MinimapBlip[];
  sweepAngle: number;
  reconActive: boolean;
  staticNoise: number;
}

export function MinimapCanvas({
  mapId,
  playerPos,
  playerYawRad,
  blips,
  sweepAngle,
  reconActive,
  staticNoise,
}: MinimapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const half = size * 0.5;
    const radius = half - 4;
    const scale = 2.05; // px per meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.clip();

    // Base radar background
    ctx.fillStyle = 'rgba(9, 13, 20, 0.9)';
    ctx.fillRect(0, 0, size, size);

    // Subtle range rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (const r of [24, 48, 70]) {
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Rotate map geometry to player heading
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(playerYawRad);

    const mapDef = MAPS[mapId];
    if (mapDef) {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.34)';
      for (const s of mapDef.solids) {
        if (s.h < 0.8 || s.y > 4) continue;
        const rx = (s.x - playerPos.x - s.w * 0.5) * scale;
        const rz = (s.z - playerPos.z - s.d * 0.5) * scale;
        ctx.fillRect(rx, rz, Math.max(2, s.w * scale), Math.max(2, s.d * scale));
      }
    }

    // Blips
    for (const b of blips) {
      const bx = (b.x - playerPos.x) * scale;
      const bz = (b.z - playerPos.z) * scale;
      if (Math.hypot(bx, bz) > radius - 4) continue;

      if (b.kind === 'ally') {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'enemy' || b.kind === 'infected') {
        ctx.fillStyle = b.kind === 'infected' ? '#f97316' : '#ef4444';
        ctx.beginPath();
        ctx.arc(bx, bz, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'flag' || b.kind === 'hardpoint') {
        ctx.fillStyle =
          b.owner === 'helio'
            ? '#22d3ee'
            : b.owner === 'brine'
              ? '#ef4444'
              : '#f59e0b';
        ctx.fillRect(bx - 5, bz - 5, 10, 10);
        ctx.fillStyle = '#090c11';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label ?? 'H', bx, bz + 0.5);
      } else if (b.kind === 'turret') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(bx, bz - 4);
        ctx.lineTo(bx + 4, bz + 4);
        ctx.lineTo(bx - 4, bz + 4);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'ping') {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bx, bz, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Recon drone sweep wedge
    if (reconActive) {
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(sweepAngle);
      const grad = ctx.createLinearGradient(0, 0, radius, 0);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.35)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0.04)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, -0.35, 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Static Surge interference
    if (staticNoise > 0.05) {
      ctx.fillStyle = `rgba(34, 211, 238, ${Math.min(0.25, staticNoise * 0.25)})`;
      for (let i = 0; i < Math.round(staticNoise * 12); i++) {
        const y = Math.random() * size;
        ctx.fillRect(0, y, size, 1.5);
      }
    }

    // Center player chevron (always pointing up)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half + 4.5, half + 5);
    ctx.lineTo(half, half + 2.5);
    ctx.lineTo(half - 4.5, half + 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Outer hairline ring
    ctx.strokeStyle = staticNoise > 0.1 ? 'rgba(34, 211, 238, 0.65)' : 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.stroke();
  }, [mapId, playerPos, playerYawRad, blips, sweepAngle, reconActive, staticNoise]);

  return (
    <canvas
      ref={canvasRef}
      width={148}
      height={148}
      className="block rounded-full"
      aria-label="Tactical minimap radar"
    />
  );
}
