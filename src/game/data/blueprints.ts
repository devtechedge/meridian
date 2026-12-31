import {
  BARREL_ATTACHMENTS,
  CAMOS,
  MAGAZINE_ATTACHMENTS,
  MUZZLE_ATTACHMENTS,
  OPTIC_ATTACHMENTS,
  UNDERBARREL_ATTACHMENTS,
  WEAPONS,
} from './weapons';
import { CamoId, LoadoutSlot, ReticleShape, WeaponId } from '../types';

const VALID_WEAPONS = new Set<string>(Object.keys(WEAPONS));
const VALID_OPTICS = new Set<string>(Object.keys(OPTIC_ATTACHMENTS));
const VALID_MUZZLES = new Set<string>(Object.keys(MUZZLE_ATTACHMENTS));
const VALID_BARRELS = new Set<string>(Object.keys(BARREL_ATTACHMENTS));
const VALID_UNDERBARRELS = new Set<string>(Object.keys(UNDERBARREL_ATTACHMENTS));
const VALID_MAGAZINES = new Set<string>(Object.keys(MAGAZINE_ATTACHMENTS));
const VALID_CAMOS = new Set<string>(Object.keys(CAMOS));
const VALID_RETICLES = new Set<string>(['dot', 'chevron', 'cross', 'circle_dot']);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Encodes a Gunsmith loadout into a copy-pastable MRDN blueprint code.
 */
export function encodeBlueprintCode(slot: LoadoutSlot): string {
  const wearPct = Math.round(Math.max(0, Math.min(1, slot.weaponWear ?? 0)) * 100);
  const ret = slot.reticleShape ?? 'dot';
  const col = (slot.reticleColor ?? '#f59e0b').replace('#', '').toLowerCase();
  const parts = [
    'MRDN',
    slot.primaryWeapon,
    slot.attachments.optic,
    slot.attachments.muzzle,
    slot.attachments.barrel,
    slot.attachments.underbarrel,
    slot.attachments.magazine,
    slot.camo,
    String(wearPct),
    ret,
    col,
  ];
  return parts.join('-');
}

export interface DecodedBlueprint {
  primaryWeapon: WeaponId;
  attachments: LoadoutSlot['attachments'];
  camo: CamoId;
  weaponWear: number;
  reticleShape: ReticleShape;
  reticleColor: string;
}

/**
 * Strictly validates and decodes a MRDN blueprint code without throwing.
 */
export function decodeBlueprintCode(code: string): DecodedBlueprint | null {
  const clean = code.trim();
  if (!clean.startsWith('MRDN-')) return null;
  const parts = clean.split('-');
  if (parts.length < 8) return null;

  const [, wId, optic, muzzle, barrel, underbarrel, magazine, camo, wearStr, retStr, colStr] = parts;
  if (!VALID_WEAPONS.has(wId)) return null;
  if (!VALID_OPTICS.has(optic)) return null;
  if (!VALID_MUZZLES.has(muzzle)) return null;
  if (!VALID_BARRELS.has(barrel)) return null;
  if (!VALID_UNDERBARRELS.has(underbarrel)) return null;
  if (!VALID_MAGAZINES.has(magazine)) return null;
  if (!VALID_CAMOS.has(camo)) return null;

  const wearParsed = wearStr !== undefined ? Number(wearStr) : 0;
  const weaponWear = Number.isFinite(wearParsed) ? Math.max(0, Math.min(100, wearParsed)) / 100 : 0;
  const reticleShape: ReticleShape =
    retStr && VALID_RETICLES.has(retStr) ? (retStr as ReticleShape) : 'dot';
  const candidateHex = colStr ? `#${colStr}` : '#f59e0b';
  const reticleColor = HEX_RE.test(candidateHex) ? candidateHex : '#f59e0b';

  return {
    primaryWeapon: wId as WeaponId,
    attachments: {
      optic: optic as LoadoutSlot['attachments']['optic'],
      muzzle: muzzle as LoadoutSlot['attachments']['muzzle'],
      barrel: barrel as LoadoutSlot['attachments']['barrel'],
      underbarrel: underbarrel as LoadoutSlot['attachments']['underbarrel'],
      magazine: magazine as LoadoutSlot['attachments']['magazine'],
    },
    camo: camo as CamoId,
    weaponWear,
    reticleShape,
    reticleColor,
  };
}
