import {
  AttachmentDef,
  AttachmentSelection,
  BarrelId,
  CamoDefinition,
  CamoId,
  LoadoutSlot,
  MagazineId,
  MuzzleId,
  OpticId,
  PerkDefinition,
  PerkId,
  ScorestreakDefinition,
  ScorestreakId,
  UnderbarrelId,
  WeaponDefinition,
  WeaponId,
  WeaponStats,
} from '../types';

export const WEAPONS: Record<WeaponId, WeaponDefinition> = {
  ar41_vexor: {
    id: 'ar41_vexor',
    code: 'AR-41',
    name: 'VEXOR',
    weaponClass: 'AR',
    role: 'Balanced full-auto tactical rifle',
    baseStats: {
      damage: 29,
      fireRateRpm: 710,
      range: 46,
      recoilControl: 68,
      adsTimeMs: 220,
      mobility: 70,
      magSize: 30,
      reloadTimeSec: 1.9,
      hipSpread: 3.1,
      adsSpread: 0.35,
      bulletVelocity: 190,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 56,
      penetrationPower: 0.65,
      wallbangMultiplier: 0.62,
      armorMultiplier: 1.0,
    },
    recoilPitch: 0.015,
    recoilYaw: 0.005,
    damageDropStart: 22,
    damageDropEnd: 52,
    minDamageRatio: 0.68,
    headshotMultiplier: 2.0,
    upperTorsoMultiplier: 1.25,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    allowedOptics: ['iron', 'red_dot', 'holo', 'acog'],
    priceCredits: 1200,
    silhouetteLength: 0.78,
    receiverColor: '#2a313a',
    accentColor: '#f59e0b',
  },
  br19_halcyon: {
    id: 'br19_halcyon',
    code: 'BR-19',
    name: 'HALCYON',
    weaponClass: 'BR',
    role: 'High-velocity 3-round burst rifle',
    baseStats: {
      damage: 34,
      fireRateRpm: 880,
      range: 58,
      recoilControl: 76,
      adsTimeMs: 235,
      mobility: 68,
      magSize: 30,
      reloadTimeSec: 2.0,
      hipSpread: 3.3,
      adsSpread: 0.22,
      bulletVelocity: 230,
      pellets: 1,
      burstCount: 3,
      burstDelayMs: 220,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 52,
      penetrationPower: 0.72,
      wallbangMultiplier: 0.65,
      armorMultiplier: 1.1,
    },
    recoilPitch: 0.012,
    recoilYaw: 0.003,
    damageDropStart: 30,
    damageDropEnd: 65,
    minDamageRatio: 0.72,
    headshotMultiplier: 2.0,
    upperTorsoMultiplier: 1.28,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    allowedOptics: ['iron', 'red_dot', 'holo', 'acog'],
    priceCredits: 1400,
    silhouetteLength: 0.82,
    receiverColor: '#363c44',
    accentColor: '#22d3ee',
  },
  smg7_whisper: {
    id: 'smg7_whisper',
    code: 'SMG-7',
    name: 'WHISPER',
    weaponClass: 'SMG',
    role: 'Rapid close-quarters submachine gun',
    baseStats: {
      damage: 23,
      fireRateRpm: 920,
      range: 26,
      recoilControl: 64,
      adsTimeMs: 145,
      mobility: 92,
      magSize: 32,
      reloadTimeSec: 1.55,
      hipSpread: 2.1,
      adsSpread: 0.55,
      bulletVelocity: 155,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 60,
      penetrationPower: 0.42,
      wallbangMultiplier: 0.55,
      armorMultiplier: 0.95,
    },
    recoilPitch: 0.012,
    recoilYaw: 0.006,
    damageDropStart: 12,
    damageDropEnd: 30,
    minDamageRatio: 0.56,
    headshotMultiplier: 1.9,
    upperTorsoMultiplier: 1.2,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    allowedOptics: ['iron', 'red_dot', 'holo'],
    priceCredits: 1000,
    silhouetteLength: 0.56,
    receiverColor: '#252b33',
    accentColor: '#94a3b8',
  },
  smg9_scorch: {
    id: 'smg9_scorch',
    code: 'SMG-9',
    name: 'SCORCH',
    weaponClass: 'SMG',
    role: 'Heavy armor-shredding PDW',
    baseStats: {
      damage: 27,
      fireRateRpm: 760,
      range: 31,
      recoilControl: 60,
      adsTimeMs: 170,
      mobility: 86,
      magSize: 40,
      reloadTimeSec: 1.85,
      hipSpread: 2.35,
      adsSpread: 0.48,
      bulletVelocity: 165,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 58,
      penetrationPower: 0.52,
      wallbangMultiplier: 0.6,
      armorMultiplier: 1.22,
    },
    recoilPitch: 0.016,
    recoilYaw: 0.007,
    damageDropStart: 14,
    damageDropEnd: 34,
    minDamageRatio: 0.6,
    headshotMultiplier: 1.95,
    upperTorsoMultiplier: 1.25,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    allowedOptics: ['iron', 'red_dot', 'holo'],
    priceCredits: 1350,
    silhouetteLength: 0.61,
    receiverColor: '#312b29',
    accentColor: '#f97316',
  },
  sg12_breaker: {
    id: 'sg12_breaker',
    code: 'SG-12',
    name: 'BREAKER',
    weaponClass: 'SG',
    role: '8-pellet pump tactical shotgun',
    baseStats: {
      damage: 19, // per pellet (8 pellets = 152 max)
      fireRateRpm: 82,
      range: 16,
      recoilControl: 42,
      adsTimeMs: 215,
      mobility: 76,
      magSize: 8,
      reloadTimeSec: 2.1,
      hipSpread: 5.4,
      adsSpread: 3.1,
      bulletVelocity: 140,
      pellets: 8,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 60,
      penetrationPower: 0.35,
      wallbangMultiplier: 0.45,
      armorMultiplier: 0.9,
    },
    recoilPitch: 0.055,
    recoilYaw: 0.012,
    damageDropStart: 6,
    damageDropEnd: 18,
    minDamageRatio: 0.25,
    headshotMultiplier: 1.5,
    upperTorsoMultiplier: 1.2,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    isPumpAction: true,
    isSemiAuto: true,
    allowedOptics: ['iron', 'red_dot', 'holo'],
    priceCredits: 950,
    silhouetteLength: 0.84,
    receiverColor: '#2c3036',
    accentColor: '#ef4444',
  },
  lmg6_bastion: {
    id: 'lmg6_bastion',
    code: 'LMG-6',
    name: 'BASTION',
    weaponClass: 'LMG',
    role: 'Belt-fed heavy suppression unit',
    baseStats: {
      damage: 32,
      fireRateRpm: 630,
      range: 56,
      recoilControl: 58,
      adsTimeMs: 340,
      mobility: 48,
      magSize: 75,
      reloadTimeSec: 3.1,
      hipSpread: 4.1,
      adsSpread: 0.45,
      bulletVelocity: 205,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 54,
      penetrationPower: 0.9,
      wallbangMultiplier: 0.72,
      armorMultiplier: 1.25,
    },
    recoilPitch: 0.018,
    recoilYaw: 0.008,
    damageDropStart: 28,
    damageDropEnd: 62,
    minDamageRatio: 0.72,
    headshotMultiplier: 2.0,
    upperTorsoMultiplier: 1.25,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: true,
    allowedOptics: ['iron', 'red_dot', 'holo', 'acog'],
    priceCredits: 2200,
    silhouetteLength: 0.92,
    receiverColor: '#2e343b',
    accentColor: '#eab308',
  },
  sr_monolith8: {
    id: 'sr_monolith8',
    code: 'SR-08',
    name: 'MONOLITH-8',
    weaponClass: 'SR',
    role: 'Bolt-action marksman sniper',
    baseStats: {
      damage: 112,
      fireRateRpm: 46,
      range: 110,
      recoilControl: 50,
      adsTimeMs: 310,
      mobility: 55,
      magSize: 5,
      reloadTimeSec: 2.55,
      hipSpread: 7.2,
      adsSpread: 0.05,
      bulletVelocity: 320,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 18,
      penetrationPower: 0.95,
      wallbangMultiplier: 0.75,
      armorMultiplier: 1.4,
    },
    recoilPitch: 0.068,
    recoilYaw: 0.01,
    damageDropStart: 55,
    damageDropEnd: 120,
    minDamageRatio: 0.82,
    headshotMultiplier: 2.2,
    upperTorsoMultiplier: 1.25,
    lowerTorsoMultiplier: 0.88,
    limbMultiplier: 0.72,
    isPrimary: true,
    isBoltAction: true,
    isSemiAuto: true,
    allowedOptics: ['iron', 'acog', 'sniper_var'],
    priceCredits: 2500,
    silhouetteLength: 1.06,
    receiverColor: '#272e35',
    accentColor: '#22d3ee',
  },
  pistol_kestrel45: {
    id: 'pistol_kestrel45',
    code: 'KST-45',
    name: 'KESTREL .45',
    weaponClass: 'PISTOL',
    role: 'Fast-draw semi-auto sidearm',
    baseStats: {
      damage: 30,
      fireRateRpm: 420,
      range: 24,
      recoilControl: 74,
      adsTimeMs: 110,
      mobility: 98,
      magSize: 12,
      reloadTimeSec: 1.25,
      hipSpread: 2.0,
      adsSpread: 0.4,
      bulletVelocity: 150,
      pellets: 1,
      burstCount: 1,
      burstDelayMs: 0,
      suppressed: false,
      hasLaser: false,
      opticZoomFov: 62,
      penetrationPower: 0.3,
      wallbangMultiplier: 0.5,
      armorMultiplier: 0.95,
    },
    recoilPitch: 0.02,
    recoilYaw: 0.004,
    damageDropStart: 10,
    damageDropEnd: 28,
    minDamageRatio: 0.55,
    headshotMultiplier: 2.0,
    upperTorsoMultiplier: 1.2,
    lowerTorsoMultiplier: 1.0,
    limbMultiplier: 0.85,
    isPrimary: false,
    isSemiAuto: true,
    allowedOptics: ['iron', 'red_dot'],
    priceCredits: 500,
    silhouetteLength: 0.32,
    receiverColor: '#242930',
    accentColor: '#f59e0b',
  },
};

export const PRIMARY_WEAPON_IDS: WeaponId[] = [
  'ar41_vexor',
  'br19_halcyon',
  'smg7_whisper',
  'smg9_scorch',
  'sg12_breaker',
  'lmg6_bastion',
  'sr_monolith8',
];

export const OPTIC_ATTACHMENTS: Record<OpticId, AttachmentDef<OpticId>> = {
  iron: {
    id: 'iron',
    name: 'Iron Sights',
    slot: 'optic',
    summary: 'Zero weight stock sights',
    adsTimeDeltaMs: -15,
    opticZoomFov: 58,
  },
  red_dot: {
    id: 'red_dot',
    name: 'Micro Red-Dot',
    slot: 'optic',
    summary: 'Clean 1.15x reflex sight',
    adsTimeDeltaMs: 10,
    opticZoomFov: 50,
    recoilDelta: 3,
    adsSpreadMult: 0.96,
  },
  holo: {
    id: 'holo',
    name: 'Holo Reflex',
    slot: 'optic',
    summary: 'Wide 1.35x holographic window',
    adsTimeDeltaMs: 18,
    opticZoomFov: 44,
    recoilDelta: 5,
    adsSpreadMult: 0.93,
  },
  acog: {
    id: 'acog',
    name: '3.5x ACOG Combat',
    slot: 'optic',
    summary: 'Mid-long range combat prism',
    adsTimeDeltaMs: 42,
    opticZoomFov: 30,
    rangeMult: 1.1,
    recoilDelta: 7,
    adsSpreadMult: 0.86,
  },
  sniper_var: {
    id: 'sniper_var',
    name: 'Variable Sniper Scope',
    slot: 'optic',
    summary: 'High-zoom etched reticle glass',
    adsTimeDeltaMs: 55,
    opticZoomFov: 16,
    rangeMult: 1.2,
    adsSpreadMult: 0.72,
  },
};

export const MUZZLE_ATTACHMENTS: Record<MuzzleId, AttachmentDef<MuzzleId>> = {
  standard: {
    id: 'standard',
    name: 'Standard Flash Hider',
    slot: 'muzzle',
    summary: 'Factory balanced muzzle',
  },
  suppressor: {
    id: 'suppressor',
    name: 'Tactical Suppressor',
    slot: 'muzzle',
    summary: 'Hides radar signature + quiet report',
    suppressed: true,
    rangeMult: 0.92,
    bulletVelocityMult: 0.91,
    recoilDelta: 6,
    adsTimeDeltaMs: 16,
    adsSpreadMult: 0.97,
    mobilityDelta: -3,
  },
  compensator: {
    id: 'compensator',
    name: 'Vertical Compensator',
    slot: 'muzzle',
    summary: 'Strong vertical recoil control',
    recoilDelta: 14,
    adsTimeDeltaMs: 12,
    hipSpreadMult: 1.05,
    adsSpreadMult: 0.92,
  },
  muzzle_brake: {
    id: 'muzzle_brake',
    name: 'Kinetic Muzzle Brake',
    slot: 'muzzle',
    summary: 'Tighter shots + slight range boost',
    recoilDelta: 10,
    rangeMult: 1.08,
    bulletVelocityMult: 1.04,
    damageMult: 1.04,
    adsTimeDeltaMs: 10,
    adsSpreadMult: 0.9,
  },
};

export const BARREL_ATTACHMENTS: Record<BarrelId, AttachmentDef<BarrelId>> = {
  cqb: {
    id: 'cqb',
    name: 'Compact CQB Barrel',
    slot: 'barrel',
    summary: 'Faster ADS & sprint mobility',
    rangeMult: 0.85,
    bulletVelocityMult: 0.88,
    adsTimeDeltaMs: -32,
    adsSpreadMult: 1.14,
    mobilityDelta: 10,
    recoilDelta: -5,
    penetrationDelta: -0.06,
  },
  standard: {
    id: 'standard',
    name: 'Standard Service Barrel',
    slot: 'barrel',
    summary: 'Factory ballistic profile',
  },
  extended: {
    id: 'extended',
    name: 'Extended Heavy Barrel',
    slot: 'barrel',
    summary: '+24% range & tighter recoil',
    rangeMult: 1.24,
    bulletVelocityMult: 1.14,
    damageMult: 1.06,
    recoilDelta: 9,
    adsTimeDeltaMs: 36,
    adsSpreadMult: 0.84,
    mobilityDelta: -8,
    penetrationDelta: 0.08,
    wallbangMultDelta: 0.06,
  },
};

export const UNDERBARREL_ATTACHMENTS: Record<UnderbarrelId, AttachmentDef<UnderbarrelId>> = {
  none: {
    id: 'none',
    name: 'Bare Picatinny Rail',
    slot: 'underbarrel',
    summary: 'No underbarrel weight',
  },
  angled: {
    id: 'angled',
    name: 'Angled Foregrip',
    slot: 'underbarrel',
    summary: 'Faster ADS & balanced control',
    adsTimeDeltaMs: -22,
    adsSpreadMult: 0.95,
    recoilDelta: 6,
    mobilityDelta: 3,
  },
  vertical: {
    id: 'vertical',
    name: 'Vertical Stubby Grip',
    slot: 'underbarrel',
    summary: 'Heavy recoil damping',
    recoilDelta: 15,
    adsSpreadMult: 0.88,
    adsTimeDeltaMs: 12,
    mobilityDelta: -4,
  },
  laser: {
    id: 'laser',
    name: 'Tactical Laser Sight',
    slot: 'underbarrel',
    summary: 'Visible laser beam + tight hipfire',
    hasLaser: true,
    hipSpreadMult: 0.65,
    adsSpreadMult: 0.94,
    adsTimeDeltaMs: -14,
  },
};

export const MAGAZINE_ATTACHMENTS: Record<MagazineId, AttachmentDef<MagazineId>> = {
  standard: {
    id: 'standard',
    name: 'Standard Magazine',
    slot: 'magazine',
    summary: 'Balanced reload & capacity',
  },
  extended: {
    id: 'extended',
    name: 'Extended Mag',
    slot: 'magazine',
    summary: '+45% rounds per mag',
    magSizeMult: 1.45,
    reloadMult: 1.15,
    mobilityDelta: -6,
  },
  fast_pull: {
    id: 'fast_pull',
    name: 'Fast-Pull Mag',
    slot: 'magazine',
    summary: '-28% reload duration',
    reloadMult: 0.72,
    mobilityDelta: 4,
  },
  hv_armor: {
    id: 'hv_armor',
    name: 'HV Armor Rounds',
    slot: 'magazine',
    summary: '+12% damage, wallbang & velocity',
    damageMult: 1.12,
    bulletVelocityMult: 1.18,
    armorMultDelta: 0.25,
    penetrationDelta: 0.2,
    wallbangMultDelta: 0.12,
    adsSpreadMult: 1.06,
    magSizeMult: 0.85,
    recoilDelta: -6,
  },
};

export const CAMOS: Record<CamoId, CamoDefinition> = {
  matte_carbon: {
    id: 'matte_carbon',
    name: 'Matte Carbon',
    unlockKills: 0,
    primaryHex: '#252a32',
    secondaryHex: '#151920',
    accentHex: '#64748b',
    roughness: 0.62,
    metalness: 0.45,
    pattern: 'carbon',
  },
  arctic_grid: {
    id: 'arctic_grid',
    name: 'Arctic Grid',
    unlockKills: 10,
    primaryHex: '#dce3ec',
    secondaryHex: '#94a3b8',
    accentHex: '#334155',
    roughness: 0.55,
    metalness: 0.22,
    pattern: 'grid',
  },
  hazard_amber: {
    id: 'hazard_amber',
    name: 'Hazard Amber',
    unlockKills: 25,
    primaryHex: '#e8931a',
    secondaryHex: '#1f242c',
    accentHex: '#fbbf24',
    roughness: 0.46,
    metalness: 0.35,
    pattern: 'hazard',
  },
  oxidized_rust: {
    id: 'oxidized_rust',
    name: 'Oxidized Rust',
    unlockKills: 45,
    primaryHex: '#7d442d',
    secondaryHex: '#374151',
    accentHex: '#a8643a',
    roughness: 0.78,
    metalness: 0.38,
    pattern: 'rust',
  },
  digital_static: {
    id: 'digital_static',
    name: 'Digital Static',
    unlockKills: 75,
    primaryHex: '#1d4c5b',
    secondaryHex: '#102029',
    accentHex: '#22d3ee',
    roughness: 0.42,
    metalness: 0.52,
    pattern: 'static',
  },
  gold_meridian: {
    id: 'gold_meridian',
    name: 'Gold Meridian',
    unlockKills: 120,
    primaryHex: '#d4a63a',
    secondaryHex: '#22262e',
    accentHex: '#fde68a',
    roughness: 0.22,
    metalness: 0.9,
    pattern: 'gold',
  },
};

export const PERKS: Record<PerkId, PerkDefinition> = {
  signal_veil: {
    id: 'signal_veil',
    name: 'Signal Veil',
    alias: 'Ghost',
    description: 'Hidden from enemy Sky-Sweep Recon Drones while moving.',
    accentHex: '#22d3ee',
  },
  rapid_rig: {
    id: 'rapid_rig',
    name: 'Rapid Rig',
    alias: 'Fast Hands',
    description: '30% faster reload, weapon swap, and utility throw speed.',
    accentHex: '#f59e0b',
  },
  reactive_weave: {
    id: 'reactive_weave',
    name: 'Reactive Weave',
    alias: 'Flak Jacket',
    description: '45% reduced incoming explosive and grenade splash damage.',
    accentHex: '#10b981',
  },
  perimeter_pulse: {
    id: 'perimeter_pulse',
    name: 'Perimeter Pulse',
    alias: 'High Alert',
    description: 'Directional amber edge pulse when an off-screen enemy aims at you.',
    accentHex: '#ef4444',
  },
};

export const SCORESTREAKS: Record<ScorestreakId, ScorestreakDefinition> = {
  recon_drone: {
    id: 'recon_drone',
    name: 'Sky-Sweep Recon',
    cost: 350,
    hotkey: '5',
    durationSec: 18,
    description: 'Circling 3D drone exposing enemy arrows on radar.',
  },
  auto_turret: {
    id: 'auto_turret',
    name: 'Watchdog Turret',
    cost: 600,
    hotkey: '6',
    durationSec: 32,
    description: 'Deployable laser-guided tripod sentry turret.',
  },
  orbital_strike: {
    id: 'orbital_strike',
    name: 'Orbital Strike',
    cost: 900,
    hotkey: '7',
    durationSec: 14,
    description: 'Drop 3 descending tungsten rods from thermal drone cam.',
  },
};

export const SCORESTREAK_LIST: ScorestreakDefinition[] = [
  SCORESTREAKS.recon_drone,
  SCORESTREAKS.auto_turret,
  SCORESTREAKS.orbital_strike,
];

export const DEFAULT_ATTACHMENTS: AttachmentSelection = {
  optic: 'red_dot',
  muzzle: 'standard',
  barrel: 'standard',
  underbarrel: 'angled',
  magazine: 'standard',
};

export const DEFAULT_LOADOUTS: [LoadoutSlot, LoadoutSlot, LoadoutSlot] = [
  {
    id: 'slot_1',
    name: 'Vanguard AR',
    primaryWeapon: 'ar41_vexor',
    secondaryWeapon: 'pistol_kestrel45',
    attachments: {
      optic: 'red_dot',
      muzzle: 'compensator',
      barrel: 'standard',
      underbarrel: 'angled',
      magazine: 'standard',
    },
    camo: 'matte_carbon',
    perks: ['rapid_rig', 'reactive_weave', 'perimeter_pulse'],
    tactical: 'flashbang',
  },
  {
    id: 'slot_2',
    name: 'Ghost CQB',
    primaryWeapon: 'smg7_whisper',
    secondaryWeapon: 'pistol_kestrel45',
    attachments: {
      optic: 'holo',
      muzzle: 'suppressor',
      barrel: 'cqb',
      underbarrel: 'laser',
      magazine: 'extended',
    },
    camo: 'matte_carbon',
    perks: ['signal_veil', 'rapid_rig', 'perimeter_pulse'],
    tactical: 'smoke',
  },
  {
    id: 'slot_3',
    name: 'Overwatch SR',
    primaryWeapon: 'sr_monolith8',
    secondaryWeapon: 'pistol_kestrel45',
    attachments: {
      optic: 'sniper_var',
      muzzle: 'suppressor',
      barrel: 'extended',
      underbarrel: 'vertical',
      magazine: 'hv_armor',
    },
    camo: 'matte_carbon',
    perks: ['signal_veil', 'rapid_rig', 'reactive_weave'],
    tactical: 'flashbang',
  },
];

export function computeWeaponStats(
  weaponId: WeaponId,
  attachments: AttachmentSelection,
  hasFastHands = false
): WeaponStats {
  const def = WEAPONS[weaponId];
  const base = def.baseStats;
  const optic = OPTIC_ATTACHMENTS[attachments.optic] ?? OPTIC_ATTACHMENTS.iron;
  const muzzle = MUZZLE_ATTACHMENTS[attachments.muzzle] ?? MUZZLE_ATTACHMENTS.standard;
  const barrel = BARREL_ATTACHMENTS[attachments.barrel] ?? BARREL_ATTACHMENTS.standard;
  const under = UNDERBARREL_ATTACHMENTS[attachments.underbarrel] ?? UNDERBARREL_ATTACHMENTS.none;
  const mag = MAGAZINE_ATTACHMENTS[attachments.magazine] ?? MAGAZINE_ATTACHMENTS.standard;

  const mods = [optic, muzzle, barrel, under, mag];

  let damage = base.damage;
  let range = base.range;
  let fireRateRpm = base.fireRateRpm;
  let recoilControl = base.recoilControl;
  let adsTimeMs = base.adsTimeMs;
  let mobility = base.mobility;
  let magSize = base.magSize;
  let reloadTimeSec = base.reloadTimeSec;
  let hipSpread = base.hipSpread;
  let adsSpread = base.adsSpread;
  let bulletVelocity = base.bulletVelocity;
  let suppressed = base.suppressed;
  let hasLaser = base.hasLaser;
  const opticZoomFov = optic.opticZoomFov ?? base.opticZoomFov;
  let armorMultiplier = base.armorMultiplier;
  let penetrationPower = base.penetrationPower;
  let wallbangMultiplier = base.wallbangMultiplier;

  for (const m of mods) {
    if (m.damageMult) damage *= m.damageMult;
    if (m.rangeMult) range *= m.rangeMult;
    if (m.fireRateMult) fireRateRpm *= m.fireRateMult;
    if (m.recoilDelta) recoilControl += m.recoilDelta;
    if (m.adsTimeDeltaMs) adsTimeMs += m.adsTimeDeltaMs;
    if (m.mobilityDelta) mobility += m.mobilityDelta;
    if (m.magSizeMult) magSize *= m.magSizeMult;
    if (m.magSizeFlat) magSize += m.magSizeFlat;
    if (m.reloadMult) reloadTimeSec *= m.reloadMult;
    if (m.hipSpreadMult) hipSpread *= m.hipSpreadMult;
    if (m.adsSpreadMult) adsSpread *= m.adsSpreadMult;
    if (m.bulletVelocityMult) bulletVelocity *= m.bulletVelocityMult;
    if (m.suppressed) suppressed = true;
    if (m.hasLaser) hasLaser = true;
    if (m.armorMultDelta) armorMultiplier += m.armorMultDelta;
    if (m.penetrationDelta) penetrationPower += m.penetrationDelta;
    if (m.wallbangMultDelta) wallbangMultiplier += m.wallbangMultDelta;
  }

  if (hasFastHands) {
    reloadTimeSec *= 0.7;
  }

  // Ensure shotgun and sniper keep logical minimum mag size
  const clampedMag = Math.max(def.weaponClass === 'SR' ? 4 : 6, Math.round(magSize));

  return {
    damage: Math.round(damage * 10) / 10,
    fireRateRpm: Math.round(fireRateRpm),
    range: Math.round(range),
    recoilControl: Math.max(15, Math.min(98, Math.round(recoilControl))),
    adsTimeMs: Math.max(95, Math.min(480, Math.round(adsTimeMs))),
    mobility: Math.max(30, Math.min(100, Math.round(mobility))),
    magSize: clampedMag,
    reloadTimeSec: Math.max(0.85, Math.round(reloadTimeSec * 100) / 100),
    hipSpread: Math.max(0.8, Math.round(hipSpread * 100) / 100),
    adsSpread: Math.max(0.02, Math.round(adsSpread * 1000) / 1000),
    bulletVelocity: Math.max(60, Math.round(bulletVelocity * 10) / 10),
    pellets: base.pellets,
    burstCount: base.burstCount,
    burstDelayMs: base.burstDelayMs,
    suppressed,
    hasLaser,
    opticZoomFov,
    penetrationPower: Math.max(0, Math.min(1.0, Math.round(penetrationPower * 1000) / 1000)),
    wallbangMultiplier: Math.max(0.1, Math.min(1.0, Math.round(wallbangMultiplier * 1000) / 1000)),
    armorMultiplier: Math.max(0.5, Math.round(armorMultiplier * 1000) / 1000),
  };
}

export function getEffectiveRangeScale(def: WeaponDefinition, stats: WeaponStats): number {
  if (def.baseStats.range <= 0) return 1;
  return Math.max(0.25, stats.range / def.baseStats.range);
}

export function getEffectiveFalloffDistances(
  def: WeaponDefinition,
  stats: WeaponStats
): { dropStart: number; dropEnd: number } {
  const scale = getEffectiveRangeScale(def, stats);
  const dropStart = Math.round(def.damageDropStart * scale * 10) / 10;
  const dropEnd = Math.max(dropStart + 0.01, Math.round(def.damageDropEnd * scale * 10) / 10);
  return { dropStart, dropEnd };
}

export function computeWeaponDamageAtDistance(
  def: WeaponDefinition,
  stats: WeaponStats,
  distance: number
): number {
  const { dropStart, dropEnd } = getEffectiveFalloffDistances(def, stats);
  if (distance <= dropStart) return stats.damage;
  if (distance >= dropEnd) return stats.damage * def.minDamageRatio;
  const t = (distance - dropStart) / (dropEnd - dropStart);
  return stats.damage * (1 - t * (1 - def.minDamageRatio));
}

export function isCamoUnlocked(camoId: CamoId, totalWeaponKills: number): boolean {
  return totalWeaponKills >= CAMOS[camoId].unlockKills;
}

export function getXpForRank(rank: number): number {
  // Cumulative XP needed to reach a given rank (1..55)
  const r = Math.max(1, Math.min(55, rank)) - 1;
  return r * r * 120 + r * 450;
}

export function computeRankFromXp(xp: number): number {
  for (let r = 55; r >= 1; r--) {
    if (xp >= getXpForRank(r)) return r;
  }
  return 1;
}
