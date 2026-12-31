import type { KeybindMap } from './core/InputManager';

export type FactionId = 'helio' | 'brine';

export type GameMode = 'TDM' | 'DOM' | 'HP' | 'KC' | 'SURVIVAL' | 'SEARCH' | 'GUNGAME' | 'RANGE';

export type MapId = 'drydock' | 'relay' | 'iron_crossing' | 'breakwater';

export type FireMode = 'auto' | 'burst' | 'semi';

export type ReticleShape = 'dot' | 'chevron' | 'cross' | 'circle_dot';

export type SquadOrderId = 'push' | 'hold' | 'flank_left' | 'flank_right' | 'regroup' | 'suppress';

export type MapEventId = 'crane_drop' | 'storm_surge_wave' | 'freight_train' | 'emp_pulse';

export type BotDifficulty = 'recruit' | 'regular' | 'veteran' | 'apex';

export type BotArchetype = 'rusher' | 'anchor' | 'marksman' | 'breacher';

export type InfectedType = 'runner' | 'brute' | 'crawler';

export type CameraMode = 'FPP' | 'TPP' | 'BODYCAM' | 'DRONE' | 'KILLCAM' | 'ORBIT';

export type AppScreen =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'summary'
  | 'gunsmith'
  | 'settings'
  | 'barracks';

export type WeaponClass = 'AR' | 'BR' | 'SMG' | 'SG' | 'LMG' | 'SR' | 'PISTOL';

export type WeaponId =
  | 'ar41_vexor'
  | 'br19_halcyon'
  | 'smg7_whisper'
  | 'smg9_scorch'
  | 'sg12_breaker'
  | 'lmg6_bastion'
  | 'sr_monolith8'
  | 'pistol_kestrel45';

export type OpticId = 'iron' | 'red_dot' | 'holo' | 'acog' | 'sniper_var';
export type MuzzleId = 'standard' | 'suppressor' | 'compensator' | 'muzzle_brake';
export type BarrelId = 'cqb' | 'standard' | 'extended';
export type UnderbarrelId = 'none' | 'angled' | 'vertical' | 'laser';
export type MagazineId = 'standard' | 'extended' | 'fast_pull' | 'hv_armor';

export type CamoId =
  | 'matte_carbon'
  | 'arctic_grid'
  | 'hazard_amber'
  | 'oxidized_rust'
  | 'digital_static'
  | 'gold_meridian';

export type PerkId = 'signal_veil' | 'rapid_rig' | 'reactive_weave' | 'perimeter_pulse';

export type TacticalId = 'flashbang' | 'smoke';

export type ScorestreakId = 'recon_drone' | 'auto_turret' | 'orbital_strike';

export type MaterialSurface =
  | 'concrete'
  | 'metal'
  | 'container_amber'
  | 'container_teal'
  | 'container_slate'
  | 'asphalt'
  | 'caution'
  | 'tile'
  | 'wood'
  | 'glass'
  | 'conduit'
  | 'brick'
  | 'drywall'
  | 'sheet_metal'
  | 'armored_steel';

export type DestructibleKind =
  | 'glass'
  | 'crate'
  | 'barrier'
  | 'conduit'
  | 'fuel_barrel'
  | 'junction_box';

export type HitZone = 'head' | 'upper_torso' | 'lower_torso' | 'limb';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AttachmentSelection {
  optic: OpticId;
  muzzle: MuzzleId;
  barrel: BarrelId;
  underbarrel: UnderbarrelId;
  magazine: MagazineId;
}

export interface LoadoutSlot {
  id: string;
  name: string;
  primaryWeapon: WeaponId;
  secondaryWeapon: WeaponId;
  attachments: AttachmentSelection;
  camo: CamoId;
  perks: [PerkId, PerkId, PerkId];
  tactical: TacticalId;
  weaponWear?: number; // 0 (Factory New) .. 1 (Battle-Scarred)
  reticleShape?: ReticleShape;
  reticleColor?: string;
}

export interface WeaponStats {
  damage: number;
  fireRateRpm: number;
  range: number;
  recoilControl: number; // 0..100 higher is better
  adsTimeMs: number;
  mobility: number; // 0..100
  magSize: number;
  reloadTimeSec: number;
  hipSpread: number;
  adsSpread: number;
  bulletVelocity: number;
  pellets: number;
  burstCount: number;
  burstDelayMs: number;
  suppressed: boolean;
  hasLaser: boolean;
  opticZoomFov: number;
  penetrationPower: number; // 0..1
  wallbangMultiplier: number;
  armorMultiplier: number;
  fireModes?: FireMode[];
  weightKg?: number;
}

export interface WeaponDefinition {
  id: WeaponId;
  code: string;
  name: string;
  weaponClass: WeaponClass;
  role: string;
  baseStats: WeaponStats;
  recoilPitch: number;
  recoilYaw: number;
  damageDropStart: number;
  damageDropEnd: number;
  minDamageRatio: number;
  headshotMultiplier: number;
  upperTorsoMultiplier: number;
  lowerTorsoMultiplier: number;
  limbMultiplier: number;
  isPrimary: boolean;
  isBoltAction?: boolean;
  isPumpAction?: boolean;
  isSemiAuto?: boolean;
  allowedOptics: OpticId[];
  priceCredits: number;
  silhouetteLength: number;
  receiverColor: string;
  accentColor: string;
}

export interface AttachmentDef<T extends string = string> {
  id: T;
  name: string;
  slot: keyof AttachmentSelection;
  summary: string;
  damageMult?: number;
  fireRateMult?: number;
  rangeMult?: number;
  recoilDelta?: number;
  adsTimeDeltaMs?: number;
  mobilityDelta?: number;
  magSizeMult?: number;
  magSizeFlat?: number;
  reloadMult?: number;
  hipSpreadMult?: number;
  adsSpreadMult?: number;
  bulletVelocityMult?: number;
  suppressed?: boolean;
  hasLaser?: boolean;
  opticZoomFov?: number;
  armorMultDelta?: number;
  penetrationDelta?: number;
  wallbangMultDelta?: number;
}

export interface CamoDefinition {
  id: CamoId;
  name: string;
  unlockKills: number;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  roughness: number;
  metalness: number;
  pattern: 'carbon' | 'grid' | 'hazard' | 'rust' | 'static' | 'gold';
}

export interface PerkDefinition {
  id: PerkId;
  name: string;
  alias: string;
  description: string;
  accentHex: string;
}

export interface ScorestreakDefinition {
  id: ScorestreakId;
  name: string;
  cost: number;
  hotkey: '5' | '6' | '7';
  durationSec: number;
  description: string;
}

export interface BoxGeometryDef {
  id: string;
  x: number;
  y: number; // bottom Y
  z: number;
  w: number;
  h: number;
  d: number;
  material: MaterialSurface;
  penetrable?: boolean;
  isRamp?: boolean;
  rampDir?: 'px' | 'nx' | 'pz' | 'nz';
  mantleable?: boolean;
  castShadow?: boolean;
}

export interface DestructibleDef {
  id: string;
  kind: DestructibleKind;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hp: number;
}

export interface BlastDoorDef {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  slideAxis: 'x' | 'z';
  slideDistance: number;
  breachable?: boolean;
}

export interface MapEventDef {
  id: MapEventId;
  label: string;
  triggerAtSec: number;
  telegraphSec: number;
  activeSec: number;
}

export interface NavNode {
  id: string;
  x: number;
  y: number;
  z: number;
  neighbors: string[];
  isCover?: boolean;
  isHighGround?: boolean;
  tag?: 'lane_left' | 'lane_mid' | 'lane_right' | 'spawn_a' | 'spawn_b' | 'objective';
}

export interface WallBuyDef {
  id: string;
  weaponId: WeaponId;
  cost: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  label: string;
}

export interface PerkTerminalDef {
  id: string;
  perkId: PerkId;
  cost: number;
  x: number;
  y: number;
  z: number;
  label: string;
}

export interface LightAccentDef {
  x: number;
  y: number;
  z: number;
  color: string;
  intensity: number;
  distance: number;
  emergency?: boolean;
}

export interface MapDefinition {
  id: MapId | 'range';
  name: string;
  location: string;
  description: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  floorMaterial: MaterialSurface;
  skyTopHex: string;
  skyHorizonHex: string;
  fogHex: string;
  fogDensity: number;
  surgeFogHex: string;
  surgeFogDensity: number;
  sunHex: string;
  sunIntensity: number;
  sunPos: Vec3;
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  hasWaterPit?: boolean;
  waterPitBounds?: { x: number; z: number; w: number; d: number; y: number };
  solids: BoxGeometryDef[];
  destructibles: DestructibleDef[];
  navNodes: NavNode[];
  spawnsHelio: Vec3[];
  spawnsBrine: Vec3[];
  domFlags: Array<{ id: 'A' | 'B' | 'C'; x: number; y: number; z: number; radius: number }>;
  hardpoints: Array<{ id: string; label: string; x: number; y: number; z: number; radius: number }>;
  wallBuys: WallBuyDef[];
  mysteryCratePos?: Vec3;
  perkTerminals: PerkTerminalDef[];
  accentLights: LightAccentDef[];
  showcaseCamPos: Vec3;
  showcaseTarget: Vec3;
  showcaseOperatorPos: Vec3;
  showcaseOperatorYaw: number;
  indoorZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }>;
  bombSites?: Array<{ id: 'A' | 'B'; x: number; y: number; z: number; radius: number }>;
  doors?: BlastDoorDef[];
  eventDef?: MapEventDef;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  material: MaterialSurface;
  penetrable: boolean;
  isRamp?: boolean;
  rampDir?: 'px' | 'nx' | 'pz' | 'nz';
  mantleable?: boolean;
  destructibleId?: string;
  active: boolean;
}

export type Stance = 'stand' | 'crouch' | 'prone' | 'slide';

export interface EntityScoreEntry {
  id: string;
  name: string;
  faction: FactionId;
  isPlayer: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  captures: number;
  headshots: number;
  alive: boolean;
  streak: number;
  archetype?: BotArchetype;
}

export interface KillfeedItem {
  id: number;
  killerName: string;
  killerFaction: FactionId;
  victimName: string;
  victimFaction: FactionId;
  weaponCode: string;
  isHeadshot: boolean;
  isWallbang: boolean;
  isMelee: boolean;
  isStreak: boolean;
  timestamp: number;
}

export interface ScorePopupItem {
  id: number;
  label: string;
  points: number;
  accent: 'amber' | 'cyan' | 'red' | 'white';
  timestamp: number;
}

export interface HitmarkerEvent {
  type: 'hit' | 'kill' | 'headshot' | 'armor';
  timestamp: number;
}

export interface DamageIndicatorItem {
  id: number;
  angleRad: number; // relative to player forward (0 = ahead, PI = behind)
  intensity: number;
  timestamp: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  yaw: number;
  kind: 'ally' | 'enemy' | 'flag' | 'hardpoint' | 'turret' | 'crate' | 'infected' | 'ping' | 'dogtag_ally' | 'dogtag_enemy';
  label?: string;
  owner?: FactionId | 'neutral' | 'contested';
}

export interface ObjectiveStateHUD {
  id: string;
  label: string;
  owner: FactionId | 'neutral' | 'contested';
  progress: number; // -1..1 for DOM, 0..1 for HP
  x: number;
  y: number;
  z: number;
  active?: boolean;
  next?: boolean;
  timeRemaining?: number;
}

export interface WorldMarkerHUD {
  id: string;
  label: string;
  sx: number; // 0..1 normalized screen
  sy: number;
  distance: number;
  color: 'amber' | 'cyan' | 'red' | 'white';
  sublabel?: string;
}

export interface KillcamShotEvent {
  t: number;
  ox: number;
  oy: number;
  oz: number;
  tx: number;
  ty: number;
  tz: number;
  shooterId: string;
  hitZone?: HitZone;
  killed?: boolean;
}

export interface KillcamEntitySnap {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: Stance;
  alive: boolean;
  faction: FactionId;
  weaponId: WeaponId;
  camMode: CameraMode;
  lean: number;
  firing: boolean;
  hpRatio: number;
  isInfected?: boolean;
}

export interface KillcamFrame {
  t: number;
  entities: KillcamEntitySnap[];
  shots: KillcamShotEvent[];
}

export interface KillcamHUDState {
  active: boolean;
  isFinal: boolean;
  killerName: string;
  killerFaction: FactionId;
  weaponName: string;
  isHeadshot: boolean;
  timeRemaining: number;
  duration: number;
  playbackRate: number;
  canSkip: boolean;
  killerHp?: number;
  distanceM?: number;
  isEnvironmental?: boolean;
}

export type RangeDrillId = 'free' | 'flick' | 'tracking' | 'recoil';

export interface RangeBestScore {
  drillId: Exclude<RangeDrillId, 'free'>;
  score: number;
  accuracyPct: number;
  dateIso: string;
}

export interface RangeRecoilSample {
  dx: number;
  dy: number;
}

export interface RangeStatsHUD {
  lastDamage: number;
  lastZone: HitZone | null;
  lastDistance: number;
  dps: number;
  hits: number;
  headshots: number;
  drillId?: RangeDrillId;
  drillTimeRemainingSec?: number;
  drillScore?: number;
  drillAccuracyPct?: number;
  drillCombo?: number;
  drillShots?: number;
  drillTargetsHit?: number;
  drillFinished?: boolean;
  drillBestScore?: number;
  drillIsNewBest?: boolean;
  recoilPlot?: RangeRecoilSample[];
}

export interface CalloutCaption {
  text: string;
  faction: FactionId;
  timestamp: number;
}

export interface GameHUDState {
  mode: GameMode;
  mapId: MapId | 'range';
  difficulty: BotDifficulty;
  phase: 'warmup' | 'live' | 'killcam' | 'final_killcam' | 'ended';
  pointerLocked: boolean;
  usingDragFallback: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  stance: Stance;
  sprinting: boolean;
  tacSprintEnergy: number; // 0..1
  adsProgress: number; // 0..1
  leanAmount: number; // -1..1
  cameraMode: CameraMode;
  shoulderSide: 1 | -1;
  weaponId: WeaponId;
  weaponName: string;
  weaponCode: string;
  weaponSlot: 'primary' | 'secondary';
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  grenades: number;
  grenadeCooking: number; // 0..1
  tacticalCount: number;
  tacticalType: TacticalId;
  flashedAlpha: number;
  spreadDeg: number;
  scoreHelio: number;
  scoreBrine: number;
  targetScore: number;
  timeRemainingSec: number;
  matchElapsedSec: number;
  playerYawRad: number;
  playerPos: Vec3;
  streakPoints: number;
  streakKills: number;
  streaksReady: Record<ScorestreakId, boolean>;
  streaksActive: {
    reconDroneSec: number;
    turretActive: boolean;
    orbitalTargeting: boolean;
    orbitalStrikesLeft: number;
  };
  staticSurgeActive: boolean;
  staticSurgeRemaining: number;
  staticSurgeTriggered: boolean;
  highAlertDir: number | null; // radians relative to forward
  credits: number;
  wave: number;
  infectedRemaining: number;
  waveIntermissionSec: number;
  interactPrompt: { label: string; cost?: number; affordable: boolean } | null;
  objectives: ObjectiveStateHUD[];
  worldMarkers: WorldMarkerHUD[];
  minimapBlips: MinimapBlip[];
  minimapSweepAngle: number;
  minimapStaticNoise: number;
  scoreboard: EntityScoreEntry[];
  killfeed: KillfeedItem[];
  popups: ScorePopupItem[];
  lastHitmarker: HitmarkerEvent | null;
  damageIndicators: DamageIndicatorItem[];
  grenadeWarning: { sx: number; sy: number; distance: number } | null;
  killcam: KillcamHUDState | null;
  rangeStats: RangeStatsHUD | null;
  isSniperScoped: boolean;
  holdingBreath: boolean;
  barrelObstructed: { sx: number; sy: number } | null;
  barrelHeat?: number; // 0..1 sustained fire heat
  laserActive?: boolean;
  outageWave?: boolean;
  calloutCaption?: CalloutCaption | null;
  tagsConfirmed?: number;
  tagsDenied?: number;
  fireMode?: FireMode;
  chamberRound?: boolean;
  barrelGlow?: number; // 0..1 emissive orange heat glow
  suppressionLevel?: number; // 0..1 incoming fire suppression
  activeSquadOrder?: SquadOrderId | null;
  radialOrderOpen?: boolean;
  activeMapEvent?: {
    id: MapEventId;
    label: string;
    phase: 'telegraph' | 'active';
    timeRemainingSec: number;
  } | null;
  searchState?: {
    round: number;
    maxRounds: number;
    phase: 'buy' | 'live' | 'planted' | 'round_end';
    attackingFaction: FactionId;
    bombPlantedSite: 'A' | 'B' | null;
    bombTimerSec: number;
    buyCredits: number;
    defuseKitOwned: boolean;
    roundsHelio: number;
    roundsBrine: number;
    plantProgress: number; // 0..1
  } | null;
  gunGameState?: {
    tier: number;
    maxTier: number;
    leaderName: string;
    leaderTier: number;
    nextWeaponName: string;
  } | null;
  replayAvailable?: boolean;
  concussionAlpha: number;
  lightningFlash: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  fps: number;
  frameTimeMs: number;
  simTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeActors: number;
  activeParticles: number;
  snapshotTime: number;
}

export interface MatchSummaryData {
  victory: boolean;
  mode: GameMode;
  mapId: MapId;
  scoreHelio: number;
  scoreBrine: number;
  playerKills: number;
  playerDeaths: number;
  playerHeadshots: number;
  playerScore: number;
  playerLongestStreak: number;
  waveReached: number;
  mvpName: string;
  mvpFaction: FactionId;
  mvpKills: number;
  mvpScore: number;
  xpEarned: number;
  previousRank: number;
  newRank: number;
  previousXp: number;
  newXp: number;
  newCamosUnlocked: string[];
  newlyCompletedChallenges?: ChallengeProgress[];
  challengeXpAwarded?: number;
  scoreboard: EntityScoreEntry[];
}

export type ColorblindMode = 'standard' | 'deuteranopia' | 'protanopia' | 'tritanopia';
export type CrosshairStyle = 'classic' | 'dot' | 't_shape' | 'dynamic';

export interface CrosshairSettings {
  style: CrosshairStyle;
  gap: number; // 2..16 px
  thickness: number; // 1..4 px
  opacity: number; // 0.25..1
  color: string; // hex
}

export interface SurvivalHighScore {
  mapId: MapId;
  wave: number;
  kills: number;
  dateIso: string;
}

export interface ChallengeProgress {
  id: string;
  label: string;
  progress: number;
  goal: number;
  xpReward: number;
  completed: boolean;
}

export interface UserSettings {
  mouseSensitivity: number; // 0.2..3.0
  adsSensitivityMult: number; // 0.3..1.2
  baseFov: number; // 70..110
  invertY: boolean;
  toggleAds: boolean;
  defaultCameraMode: 'FPP' | 'TPP' | 'BODYCAM';
  graphicsQuality: 'low' | 'balanced' | 'ultra';
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  ambientVolume: number; // 0..1
  uiVolume: number; // 0..1
  voiceVolume: number; // 0..1
  voiceCallouts: boolean;
  showTelemetry: boolean;
  colorblindMode: ColorblindMode;
  hudScale: number; // 0.8..1.25
  screenShakeScale: number; // 0..1
  crosshair: CrosshairSettings;
  keybinds: KeybindMap;
  gamepadEnabled?: boolean;
  gamepadSensitivity?: number; // 0.3..3.0
  captionsEnabled?: boolean;
  highContrastOutlines?: boolean;
  reducedMotion?: boolean;
}

export interface WeaponCareerStats {
  shots: number;
  hits: number;
  headshots: number;
}

export interface MapCareerStats {
  matches: number;
  wins: number;
}

export interface ModeCareerStats {
  matches: number;
  wins: number;
  kills: number;
}

export interface DailyContractProgress {
  id: string;
  dateUtc: string;
  label: string;
  metric: 'kills' | 'headshots' | 'wins' | 'matches';
  progress: number;
  goal: number;
  xpReward: number;
  completed: boolean;
}

export interface CareerStats {
  xp: number;
  rank: number;
  prestige?: number;
  totalKills: number;
  totalDeaths: number;
  totalHeadshots: number;
  matchesPlayed: number;
  wins: number;
  longestKillstreak: number;
  highestWave: number;
  weaponKills: Partial<Record<WeaponId, number>>;
  weaponStats?: Partial<Record<WeaponId, WeaponCareerStats>>;
  weaponMasteryStars?: Partial<Record<WeaponId, number>>;
  mapStats?: Partial<Record<MapId, MapCareerStats>>;
  modeStats?: Partial<Record<GameMode, ModeCareerStats>>;
  dailyContracts?: DailyContractProgress[];
  medals?: string[];
  rangeBestScores?: RangeBestScore[];
  survivalHighScores: SurvivalHighScore[];
  challenges: ChallengeProgress[];
}

export interface ReplaySummaryMeta {
  id: string;
  mode: GameMode;
  mapId: MapId | 'range';
  dateIso: string;
  durationSec: number;
  playerKills: number;
  playerDeaths: number;
  victory: boolean;
}

export interface SavedProfile {
  schemaVersion?: number;
  callsign: string;
  loadouts: [LoadoutSlot, LoadoutSlot, LoadoutSlot];
  activeLoadoutIndex: number;
  career: CareerStats;
  settings: UserSettings;
  savedReplays?: ReplaySummaryMeta[];
}

export interface MatchConfig {
  mode: GameMode;
  mapId: MapId;
  difficulty: BotDifficulty;
  loadout: LoadoutSlot;
}
