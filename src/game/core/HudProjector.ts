import { Vec3, WorldMarkerHUD } from '../types';

export interface ProjectedNdc {
  x: number;
  y: number;
  z: number;
}

/**
 * Pure normalized viewport projection and clamping helpers extracted from GameEngine.
 */
export function ndcToWorldMarker(
  id: string,
  ndc: ProjectedNdc,
  worldPos: Vec3,
  playerPos: Vec3,
  label: string,
  color: WorldMarkerHUD['color'],
  sublabel?: string
): WorldMarkerHUD | null {
  if (ndc.z < -1 || ndc.z > 1) return null;
  const sx = (ndc.x + 1) * 0.5;
  const sy = (-ndc.y + 1) * 0.5;
  if (sx < -0.05 || sx > 1.05 || sy < -0.05 || sy > 1.05) return null;
  const distance = Math.round(Math.hypot(worldPos.x - playerPos.x, worldPos.z - playerPos.z));
  return { id, label, sx, sy, distance, color, sublabel };
}

export function clampScreenWarning(ndc: ProjectedNdc, distance: number): {
  sx: number;
  sy: number;
  distance: number;
} {
  const rawX = (ndc.x + 1) * 0.5;
  const rawY = (-ndc.y + 1) * 0.5;
  const sx = Math.max(0.12, Math.min(0.88, ndc.z > 1 ? 1 - rawX : rawX));
  const sy = Math.max(0.15, Math.min(0.85, ndc.z > 1 ? 0.85 : rawY));
  return { sx, sy, distance: Math.round(distance) };
}
