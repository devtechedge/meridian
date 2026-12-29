import { ColorblindMode } from '../types';

export interface FactionPalette {
  helioHex: string;
  helioRgb: number;
  brineHex: string;
  brineRgb: number;
  neutralHex: string;
  contestedHex: string;
}

export const FACTION_PALETTES: Record<ColorblindMode, FactionPalette> = {
  standard: {
    helioHex: '#22d3ee',
    helioRgb: 0x22d3ee,
    brineHex: '#f59e0b',
    brineRgb: 0xf59e0b,
    neutralHex: '#94a3b8',
    contestedHex: '#facc15',
  },
  deuteranopia: {
    helioHex: '#38bdf8',
    helioRgb: 0x38bdf8,
    brineHex: '#fb923c',
    brineRgb: 0xfb923c,
    neutralHex: '#cbd5e1',
    contestedHex: '#e879f9',
  },
  protanopia: {
    helioHex: '#60a5fa',
    helioRgb: 0x60a5fa,
    brineHex: '#fde047',
    brineRgb: 0xfde047,
    neutralHex: '#cbd5e1',
    contestedHex: '#c084fc',
  },
  tritanopia: {
    helioHex: '#2dd4bf',
    helioRgb: 0x2dd4bf,
    brineHex: '#fb7185',
    brineRgb: 0xfb7185,
    neutralHex: '#cbd5e1',
    contestedHex: '#f8fafc',
  },
};

export function getFactionPalette(mode: ColorblindMode = 'standard'): FactionPalette {
  return FACTION_PALETTES[mode] ?? FACTION_PALETTES.standard;
}
