import * as THREE from 'three';
import {
  BOT_CALLSIGNS_BRINE,
  BOT_CALLSIGNS_HELIO,
  BOT_DIFFICULTIES,
  FactionBlackboard,
  clearPathCache,
  computeAStarPath,
  findNearestNode,
  pickArchetypeWeapon,
} from '../ai/BotController';
import { dampBotYawToward } from '../ai/AISystem';
import {
  computeAudibleReportRange,
  evaluateBotTactics,
  shouldBotThrowGrenade,
} from '../ai/BotTactics';
import { SoundEngine } from '../audio/SoundEngine';
import { computeAudioOcclusion } from '../audio/occlusion';
import {
  computeBlastFalloffDamage,
  isSegmentSmokeOccluded,
  stepGrenadeKinematics,
} from '../combat/BallisticsRuntime';
import {
  computeReconDronePose,
  selectNearestTurretTarget,
  stepOrbitalRodKinematics,
} from '../combat/ScorestreakRuntime';
import {
  addShotBarrelHeat,
  computeReloadChoreography,
  stepBarrelHeat,
  updateWeaponLaserVisuals,
} from '../combat/WeaponRigController';
import { DEFAULT_KEYBINDS, InputBufferState, KeybindAction } from './InputManager';
import { FIRING_RANGE_MAP, MAPS } from '../data/maps';
import { DominationMode } from '../modes/DominationMode';
import { HardpointMode } from '../modes/HardpointMode';
import { KillConfirmedMode } from '../modes/KillConfirmedMode';
import type { ModeController } from '../modes/ModeController';
import { RangeDrillController } from '../modes/RangeDrillController';
import { RangeMode } from '../modes/RangeMode';
import { SurvivalMode, TURRET_REPAIR_COST, isOutageWave } from '../modes/SurvivalMode';
import { TdmMode } from '../modes/TdmMode';
import { disposeObjectTree } from '../rendering/Disposal';
import { QualityGovernor } from '../rendering/QualityGovernor';
import { AtmosphereRenderer } from '../world/AtmosphereRenderer';
import { AtmosphereSystem } from '../world/AtmosphereSystem';
import { BuiltDestructibleState, buildMapScene } from '../world/MapSceneBuilder';
import {
  CAMOS,
  PRIMARY_WEAPON_IDS,
  SCORESTREAKS,
  WEAPONS,
  computeRankFromXp,
  computeWeaponDamageAtDistance,
  computeWeaponStats,
  isCamoUnlocked,
} from '../data/weapons';
import {
  OperatorRig,
  TurretRig,
  ViewmodelRig,
  buildAutoTurret,
  buildOperatorRig,
  buildReconDrone,
  buildViewmodelRig,
} from '../rendering/MeshBuilders';
import { TextureFactory } from '../rendering/TextureFactory';
import {
  AABB,
  BotArchetype,
  CalloutCaption,
  CameraMode,
  DamageIndicatorItem,
  EntityScoreEntry,
  FactionId,
  FireMode,
  GameHUDState,
  HitZone,
  HitmarkerEvent,
  InfectedType,
  KillcamEntitySnap,
  KillcamHUDState,
  KillfeedItem,
  LoadoutSlot,
  MapDefinition,
  MapId,
  MatchConfig,
  MatchSummaryData,
  MinimapBlip,
  NavNode,
  ObjectiveStateHUD,
  PerkId,
  RangeBestScore,
  RangeDrillId,
  ScorePopupItem,
  ScorestreakId,
  SquadOrderId,
  Stance,
  UserSettings,
  Vec3,
  WeaponCareerStats,
  WeaponId,
  WeaponStats,
  WorldMarkerHUD,
} from '../types';
import { CameraRig } from './CameraRig';
import { GamepadStateDecoder, pollBrowserGamepad, triggerGamepadRumble } from './GamepadController';
import { clampScreenWarning, ndcToWorldMarker } from './HudProjector';
import { buildSortedScoreboard } from './HudSnapshotBuilder';
import { KillcamBuffer } from './KillcamBuffer';
import { KillcamDirector } from './KillcamDirector';
import { ParticlePool } from './ParticlePool';
import {
  canStand,
  chooseBestSpawn,
  classifyHitZone,
  getEyeOffset,
  getHitZoneMultiplier,
  getStanceHeight,
  hasLineOfSight,
  raycastWorld,
  resolvePlayerPhysics,
  sampleFloorHeight,
} from './Physics';
import { SquadDirector } from '../ai/SquadDirector';
import { GunGameMode } from '../modes/GunGameMode';
import {
  SEARCH_WIN_ROUNDS,
  SearchAndDestroyMode,
  SearchShopItem,
} from '../modes/SearchAndDestroyMode';
import { DynamicLightPool } from '../rendering/DynamicLightPool';
import { PostProcessor } from '../rendering/PostProcessor';
import type { KillcamShotEvent } from '../types';
import {
  beginTacticalReload,
  computeWeaponErgonomics,
  consumeShotAmmo,
  cycleFireMode,
  finishTacticalReload,
  stepBarrelGlow,
} from '../sim/ActorStateMachine';
import {
  AssistEntry,
  addNearMissSuppression,
  attributeKillAssists,
  getFireModeModifiers,
  resolveShotDamage,
  stepSuppression,
} from '../sim/CombatResolver';
import { INSTANT_RAYCAST_RANGE_M } from '../sim/BallisticsEngine';
import { computeGlassCrackStage } from '../sim/DestructionRuntime';
import {
  RagdollBodyState,
  computeFootGroundOffset,
  computeUpperBodyAimOffset,
  createRagdollState,
  solveTwoBoneIK,
  stepRagdollState,
} from '../rendering/ProceduralIK';
import { computeBarrelGlowColor } from '../rendering/SurfaceWearAndReticles';
import {
  ActiveMapEventSnapshot,
  MapEventDirector,
} from '../world/MapEventDirector';
import { BallisticsSystem } from './BallisticsSystem';
import { FullMatchReplay, ReplayRecorder } from './ReplayTheater';
import { WorldPropRuntime } from './WorldPropRuntime';

interface CombatActor {
  id: string;
  name: string;
  faction: FactionId;
  isPlayer: boolean;
  isInfected: boolean;
  infectedType?: InfectedType;
  archetype: BotArchetype;
  pos: Vec3;
  vel: Vec3;
  vy: number;
  yaw: number;
  pitch: number;
  stance: Stance;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  respawnTimer: number;
  lastHitTime: number;
  lastAttackerId: string | null;
  lastShotPos: Vec3 | null;
  lastFireTime: number;
  weaponId: WeaponId;
  ammo: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  fireCooldown: number;
  burstQueue: number;
  burstTimer: number;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  captures: number;
  headshots: number;
  streak: number;
  longestStreak: number;
  streakPoints: number;
  rig: OperatorRig | null;
  // AI fields
  path: NavNode[];
  pathTimer: number;
  targetId: string | null;
  reactionTimer: number;
  strafeDir: number;
  strafeTimer: number;
  aiBurstCount: number;
  aiCooldown: number;
  stuckTimer: number;
  lastPosCheck: Vec3;
  gaitPhase: number;
  koTimer: number;
  meleeCooldown: number;
  flashedTimer: number;
  pingTarget: Vec3 | null;
  hitFlinch: number;
  burstBloom: number;
}

type DestructibleState = BuiltDestructibleState;

interface ThrownGrenade {
  id: number;
  kind: 'frag' | 'flash' | 'smoke';
  ownerId: string;
  faction: FactionId;
  pos: Vec3;
  vel: Vec3;
  fuse: number;
  bounces: number;
  mesh: THREE.Mesh;
}

interface ActiveTurret {
  ownerId: string;
  faction: FactionId;
  pos: Vec3;
  yaw: number;
  life: number;
  hp: number;
  fireCooldown: number;
  rig: TurretRig;
}

interface ActiveOrbitalRod {
  target: Vec3;
  ownerId: string;
  faction: FactionId;
  y: number;
  delay: number;
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
}

interface RangeTarget {
  id: string;
  baseX: number;
  z: number;
  distanceLabel: string;
  speed: number;
  amp: number;
  hp: number;
  maxHp: number;
  downTimer: number;
  mesh: THREE.Group;
  phase: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: GameHUDState) => void;
  onMatchEnd: (
    summary: MatchSummaryData,
    weaponKillsDelta: Partial<Record<string, number>>,
    weaponStatsDelta?: Partial<Record<WeaponId, WeaponCareerStats>>
  ) => void;
  onPauseChange: (paused: boolean) => void;
  onNotification?: (text: string) => void;
  onRangeDrillComplete?: (result: RangeBestScore) => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _color = new THREE.Color();
const _defaultOpticOff = new THREE.Vector3(0, 0.06, 0);
const _proj = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndcCenter = new THREE.Vector2(0, 0);

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureFactory;
  private particles: ParticlePool;
  private sound = new SoundEngine();
  private cameraRig = new CameraRig();
  private killcamBuffer = new KillcamBuffer(8, 30);

  private isSoftwareGl: boolean;
  private rafId: number | null = null;
  private timeoutId: number | null = null;
  private isDisposed = false;
  private lastRafTime = 0;
  private simAccumulator = 0;
  private hudTimer = 0;
  private killcamRecordTimer = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;

  // Map & scene groups
  private mapGroup = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private ownedMapTextures: THREE.Texture[] = [];
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envKey = '';
  private lastEnvSurge = false;
  private dustPoints: THREE.Points | null = null;
  private dustBaseY: Float32Array | null = null;
  private dustPhase = 0;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private exhaustFans: THREE.Group[] = [];
  private rotatingLandmarks: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }> = [];
  private serverLedMeshes: Array<{ mat: THREE.MeshBasicMaterial; phase: number; baseHex: number }> = [];
  private fppLegs: THREE.Group;
  private fppLeftLeg: THREE.Mesh;
  private fppRightLeg: THREE.Mesh;
  private emergencyLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  private orbitalRing: THREE.Group | null = null;
  private flagVisuals: Array<{ id: 'A' | 'B' | 'C'; group: THREE.Group; ringMat: THREE.MeshBasicMaterial; beamMat: THREE.MeshBasicMaterial }> = [];
  private hardpointRing: THREE.Mesh | null = null;
  private reconDroneMesh: THREE.Group | null = null;
  private interactMarkers: THREE.Object3D[] = [];

  // Viewmodel (rendered directly on camera space) with harmonic spring recoil
  private viewmodel: ViewmodelRig | null = null;
  private viewmodelRecoilZ = 0;
  private vmKickZVel = 0;
  private vmKickPitch = 0;
  private vmKickPitchVel = 0;
  private vmBoltZ = 0;
  private rapidFireHeat = 0;
  private playerShotCounter = 0;
  private viewmodelInspectTimer = 0;
  private viewmodelMeleeTimer = 0;
  private viewmodelFlashTimer = 0;
  private viewmodelSwapTimer = 0;
  private swayX = 0;
  private swayY = 0;
  private moveTime = 0;
  private stepAccum = 0;
  private lastGrounded = true;
  private concussionAlpha = 0;
  private barrelObstructed: { sx: number; sy: number } | null = null;
  private lastFrameMs = 16.6;
  private lastSimMs = 0;
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private lastIndoorState = false;
  private lastCasingGround: 'concrete' | 'metal' | 'wood' | 'asphalt' | 'tile' | 'glass' = 'concrete';
  private smokeZones: Array<{ x: number; y: number; z: number; radius: number; remaining: number }> = [];
  private modalOpen = false;
  private contextLost = false;
  private atmosphere = new AtmosphereSystem();
  private atmosphereRenderer: AtmosphereRenderer;
  private rangeDrillController: RangeDrillController;
  private activeAtmoWetness = 0;
  private activeStormBlend = 0;
  private activeRainDensity = 0;
  private activeBoltSeed = 1;
  private dustTickAccum = 0;
  private qualityGovernor = new QualityGovernor();
  private appliedPixelRatioScale = 1.0;
  private gamepadDecoder = new GamepadStateDecoder();
  private killcamDirector = new KillcamDirector();
  private modeController: ModeController | null = null;
  private inputBuffer = new InputBufferState();
  private helioBlackboard = new FactionBlackboard();
  private brineBlackboard = new FactionBlackboard();
  private lightningFlash = 0;
  private barrelHeat = 0;
  private laserActive = false;
  private wasAdsWanted = false;
  private lastReloadStage: 'none' | 'out' | 'in' | 'bolt' = 'none';
  private calloutCaption: CalloutCaption | null = null;
  private dogTagMeshes = new Map<number, THREE.Mesh>();
  private tagsConfirmed = 0;
  private tagsDenied = 0;
  private rangeDrillCompletionReported = false;
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualFire = false;
  private virtualAds = false;
  private virtualSprint = false;
  private outageWave = false;
  private postProcessor: PostProcessor | null = null;
  private lightPool: DynamicLightPool;
  private squadDirector = new SquadDirector();
  private mapEventDirector = new MapEventDirector('drydock');
  private activeMapEvent: ActiveMapEventSnapshot | null = null;
  private activeEventHazardCollider: AABB | null = null;
  private searchMode: SearchAndDestroyMode | null = null;
  private gunGameMode: GunGameMode | null = null;
  private replayRecorder = new ReplayRecorder(8);
  private lastMatchReplay: FullMatchReplay | null = null;
  private recentReplayShots: KillcamShotEvent[] = [];
  private ballisticsSystem = new BallisticsSystem();
  private worldProps = new WorldPropRuntime();
  private damageLogs = new Map<string, AssistEntry[]>();
  private ragdolls = new Map<string, RagdollBodyState>();
  private activeWindVec: Vec3 = { x: 0.4, y: 0, z: 0.1 };
  private activeReloadDurationSec = 2.0;
  private activeReloadIsEmpty = false;
  private wasSearchBuyPhase = false;
  private barrelGlowColor = new THREE.Color();
  private suppressionLevel = 0;
  private barrelGlow = 0;
  private chamberRound = true;
  private fireMode: FireMode = 'auto';

  // State
  private appMode: 'menu' | 'match' = 'menu';
  private paused = false;
  private matchConfig: MatchConfig;
  private currentMapDef: MapDefinition = MAPS.drydock;
  private settings: UserSettings;
  private callsign = 'OPERATOR-01';
  private careerRank = 1;
  private careerXp = 0;
  private weaponKillsLookup: Partial<Record<WeaponId, number>> = {};
  private matchWeaponKillsDelta: Partial<Record<string, number>> = {};
  private matchWeaponStatsDelta: Partial<Record<WeaponId, WeaponCareerStats>> = {};

  private colliders: AABB[] = [];
  private destructibles: DestructibleState[] = [];
  private actors: CombatActor[] = [];
  private player: CombatActor | null = null;
  private grenades: ThrownGrenade[] = [];
  private turrets: ActiveTurret[] = [];
  private orbitalRods: ActiveOrbitalRod[] = [];
  private rangeTargets: RangeTarget[] = [];
  private pingPos: { pos: Vec3; timer: number; mesh: THREE.Mesh } | null = null;

  // Match loop state
  private phase: GameHUDState['phase'] = 'live';
  private matchElapsed = 0;
  private timeRemaining = 480;
  private scoreHelio = 0;
  private scoreBrine = 0;
  private targetScore = 75;
  private domOwners: Record<'A' | 'B' | 'C', FactionId | 'neutral' | 'contested'> = { A: 'neutral', B: 'neutral', C: 'neutral' };
  private domProgress: Record<'A' | 'B' | 'C', number> = { A: 0, B: 0, C: 0 };
  private hpIndex = 0;
  private hpTimer = 45;

  // Survival (Fracture Protocol)
  private credits = 500;
  private wave = 1;
  private waveSpawnRemaining = 0;
  private waveSpawnTimer = 0;
  private waveIntermission = 0;
  private purchasedPerks = new Set<PerkId>();

  // Static Surge event
  private staticSurgeTriggered = false;
  private staticSurgeActive = false;
  private staticSurgeTimer = 0;
  private lightningTimer = 0;
  private minimapStaticNoise = 0;

  // Scorestreaks
  private streaksReady: Record<ScorestreakId, boolean> = {
    recon_drone: false,
    auto_turret: false,
    orbital_strike: false,
  };
  private reconDroneSec = 0;
  private minimapSweepAngle = 0;
  private orbitalTargeting = false;
  private orbitalStrikesLeft = 0;
  private dronePos: Vec3 = { x: 0, y: 28, z: 0 };
  private droneYaw = 0;

  // Player controls & movement
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private adsToggleState = false;
  private adsProgress = 0;
  private pointerLocked = false;
  private usingDragFallback = false;
  private lastDragPos: { x: number; y: number } | null = null;
  private activeSlot: 'primary' | 'secondary' = 'primary';
  private primaryWeaponId: WeaponId = 'ar41_vexor';
  private primaryAmmo = 30;
  private primaryReserve = 120;
  private secondaryAmmo = 12;
  private secondaryReserve = 48;
  private grenadesLeft = 2;
  private grenadeCookTimer = -1;
  private tacticalLeft = 1;
  private tacSprintEnergy = 1;
  private tacSprinting = false;
  private slideTimer = 0;
  private slideDir: Vec3 = { x: 0, y: 0, z: 0 };
  private cameraMode: CameraMode = 'FPP';
  private shoulderSide: 1 | -1 = 1;
  private leanInput = 0;
  private hitstopTimer = 0;
  private highAlertDir: number | null = null;

  // Events
  private nextEventId = 1;
  private killfeed: KillfeedItem[] = [];
  private popups: ScorePopupItem[] = [];
  private lastHitmarker: HitmarkerEvent | null = null;
  private damageIndicators: DamageIndicatorItem[] = [];
  private showcaseAngle = 0;
  private showcaseOperator: OperatorRig | null = null;
  private currentMenuLoadout: LoadoutSlot;
  private resizeObserver: ResizeObserver | null = null;
  private summarySent = false;

  // Bound event listeners
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onWindowBlurBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(
    container: HTMLElement,
    initialConfig: MatchConfig,
    settings: UserSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.matchConfig = initialConfig;
    this.currentMenuLoadout = initialConfig.loadout;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && settings.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.computePixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.baseFov, width / height, 0.08, 360);
    this.scene.add(this.camera);

    this.textures = new TextureFactory(this.renderer.capabilities.getMaxAnisotropy());

    // Three-point atmospheric lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x7daee0, 0x352f29, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcf94, 2.65);
    this.sunLight.position.set(34, 28, 18);
    this.sunLight.castShadow = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    const shadowSize = settings.graphicsQuality === 'ultra' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.left = -32;
    this.sunLight.shadow.camera.right = 32;
    this.sunLight.shadow.camera.top = 32;
    this.sunLight.shadow.camera.bottom = -32;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle first-person boots & lower legs visible only when looking down in FPP / Bodycam
    this.fppLegs = new THREE.Group();
    const legMat = new THREE.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.88, metalness: 0.05 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.72, metalness: 0.1 });
    const legGeo = new THREE.BoxGeometry(0.14, 0.56, 0.16);
    const bootGeo = new THREE.BoxGeometry(0.15, 0.11, 0.28);
    this.fppLeftLeg = new THREE.Mesh(legGeo, legMat);
    this.fppLeftLeg.position.set(-0.12, 0.34, 0.06);
    const lBoot = new THREE.Mesh(bootGeo, bootMat);
    lBoot.position.set(0, -0.28, -0.06);
    this.fppLeftLeg.add(lBoot);
    this.fppRightLeg = new THREE.Mesh(legGeo, legMat);
    this.fppRightLeg.position.set(0.12, 0.34, 0.06);
    const rBoot = new THREE.Mesh(bootGeo, bootMat);
    rBoot.position.set(0, -0.28, -0.06);
    this.fppRightLeg.add(rBoot);
    this.fppLegs.add(this.fppLeftLeg, this.fppRightLeg);
    this.fppLegs.visible = false;
    this.scene.add(this.fppLegs);

    // Cool slate/cyan rim light opposing the sun for crisp silhouette separation
    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.72);
    this.rimLight.position.set(-32, 18, -24);
    this.scene.add(this.rimLight);

    const maxP = settings.graphicsQuality === 'low' ? 60 : settings.graphicsQuality === 'ultra' ? 180 : 120;
    this.particles = new ParticlePool(this.scene, maxP, this.textures);
    this.lightPool = new DynamicLightPool(this.scene, 6, this.isSoftwareGl);
    if (!this.isSoftwareGl && settings.graphicsQuality !== 'low') {
      this.postProcessor = new PostProcessor(width, height);
      this.postProcessor.setMapGrade(initialConfig.mapId);
    }
    this.atmosphereRenderer = new AtmosphereRenderer(this.scene);
    this.rangeDrillController = new RangeDrillController(this.scene);

    this.scene.add(this.mapGroup, this.actorsGroup, this.dynamicGroup);
    this.sound.setVolumes(
      settings.masterVolume,
      settings.sfxVolume,
      settings.voiceCallouts,
      settings.ambientVolume,
      settings.uiVolume,
      settings.voiceVolume
    );

    // Listeners
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onWindowBlurBound = this.handleWindowBlur.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.cancelScheduledFrame();
      this.callbacks.onNotification?.('Graphics context lost — waiting to restore...');
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.envKey = '';
      this.refreshEnvironment(this.currentMapDef, this.staticSurgeActive);
      this.lastRafTime = performance.now();
      this.callbacks.onNotification?.('Graphics context restored.');
      this.scheduleNextFrame();
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    this.renderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Handle WebGL context loss & restoration gracefully
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    // Load initial menu showcase
    this.enterMenuShowcase(initialConfig.mapId, initialConfig.loadout);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastRafTime = performance.now();
    this.scheduleNextFrame();
  }

  private computePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    if (this.settings.graphicsQuality === 'low') return 1;
    if (this.settings.graphicsQuality === 'ultra') return Math.min(window.devicePixelRatio || 1, 2);
    return Math.min(window.devicePixelRatio || 1, 1.5);
  }

  public setCareerInfo(callsign: string, rank: number, xp: number, weaponKills: Partial<Record<WeaponId, number>>): void {
    this.callsign = callsign;
    this.careerRank = rank;
    this.careerXp = xp;
    this.weaponKillsLookup = { ...weaponKills };
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
  }

  public updateSettings(settings: UserSettings): void {
    this.settings = { ...settings };
    this.sound.setVolumes(
      settings.masterVolume,
      settings.sfxVolume,
      settings.voiceCallouts,
      settings.ambientVolume,
      settings.uiVolume,
      settings.voiceVolume
    );
    this.renderer.setPixelRatio(this.computePixelRatio());
    const enableShadows = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    if (!enableShadows) {
      if (this.postProcessor) {
        this.postProcessor.dispose();
        this.postProcessor = null;
      }
    } else if (!this.postProcessor) {
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.postProcessor = new PostProcessor(w, h);
      this.postProcessor.setMapGrade(this.currentMapDef.id);
    }
  }

  public playUiCue(kind: 'hover' | 'confirm' | 'streak'): void {
    this.sound.unlock();
    this.sound.playUiCue(kind);
  }

  public enterMenuShowcase(mapId: MapId, loadout: LoadoutSlot): void {
    this.sound.stopStormBed();
    this.sound.stopMapAmbient();
    this.appMode = 'menu';
    this.paused = false;
    this.currentMenuLoadout = loadout;
    this.exitPointerLockSafe();
    this.clearDynamicState();
    this.removeViewmodel();
    this.loadMapGeometry(MAPS[mapId]);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();

    // Place showcase operator armed with player's customized weapon
    this.showcaseOperator = buildOperatorRig('helio', loadout.primaryWeapon, this.textures, false);
    this.showcaseOperator.root.position.set(
      this.currentMapDef.showcaseOperatorPos.x,
      this.currentMapDef.showcaseOperatorPos.y,
      this.currentMapDef.showcaseOperatorPos.z
    );
    this.showcaseOperator.root.rotation.y = this.currentMapDef.showcaseOperatorYaw;
    this.actorsGroup.add(this.showcaseOperator.root);
    this.showcaseAngle = 0;
    document.body.dataset.state = 'title';
    this.updateMenuShowcase(0);
    this.renderer.render(this.scene, this.camera);
  }

  public startMatch(config: MatchConfig): void {
    this.sound.unlock();
    this.sound.stopStormBed();
    this.matchConfig = config;
    this.currentMenuLoadout = config.loadout;
    this.appMode = 'match';
    this.paused = false;
    this.summarySent = false;
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.adsToggleState = false;
    this.adsProgress = 0;
    this.clearDynamicState();
    this.killcamBuffer.clear();
    this.particles.clear();
    this.cameraRig.reset();

    const mapDef = config.mode === 'RANGE' ? FIRING_RANGE_MAP : MAPS[config.mapId];
    this.loadMapGeometry(mapDef);

    // Match rules
    this.phase = 'live';
    this.matchElapsed = 0;
    this.qualityGovernor.reset();
    this.appliedPixelRatioScale = 1.0;
    this.gamepadDecoder.reset();
    this.killcamDirector.clear();
    this.squadDirector.reset();
    this.replayRecorder.clear();
    this.mapEventDirector.reset(mapDef.id, mapDef.eventDef);
    this.activeMapEvent = null;
    this.activeEventHazardCollider = null;
    this.searchMode = null;
    this.gunGameMode = null;
    this.suppressionLevel = 0;
    this.barrelGlow = 0;
    this.chamberRound = true;
    this.modeController = null;
    if (config.mode === 'TDM') {
      this.modeController = new TdmMode(75, 480);
    } else if (config.mode === 'DOM') {
      this.modeController = new DominationMode(mapDef.domFlags, 200, 600);
    } else if (config.mode === 'HP') {
      this.modeController = new HardpointMode(mapDef.hardpoints, 250, 300);
    } else if (config.mode === 'KC') {
      this.modeController = new KillConfirmedMode(65, 480);
    } else if (config.mode === 'SURVIVAL') {
      this.modeController = new SurvivalMode();
    } else if (config.mode === 'SEARCH') {
      this.searchMode = new SearchAndDestroyMode(
        mapDef.bombSites?.map((s) => ({ id: s.id, x: s.x, y: s.y, z: s.z, radius: s.radius }))
      );
    } else if (config.mode === 'GUNGAME') {
      this.gunGameMode = new GunGameMode();
    } else {
      this.modeController = new RangeMode();
    }
    this.modeController?.reset();
    this.sound.startMapAmbient(mapDef.id);
    this.timeRemaining =
      config.mode === 'RANGE'
        ? 3600
        : config.mode === 'TDM' || config.mode === 'KC' || config.mode === 'GUNGAME'
          ? 480
          : config.mode === 'DOM' || config.mode === 'SEARCH'
            ? 600
            : config.mode === 'HP'
              ? 300
              : 9999;
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.targetScore =
      config.mode === 'TDM'
        ? 75
        : config.mode === 'KC'
          ? 65
          : config.mode === 'DOM'
            ? 200
            : config.mode === 'HP'
              ? 250
              : config.mode === 'SEARCH'
                ? SEARCH_WIN_ROUNDS
                : config.mode === 'GUNGAME'
                  ? 9
                  : 9999;
    this.domOwners = { A: 'neutral', B: 'neutral', C: 'neutral' };
    this.domProgress = { A: 0, B: 0, C: 0 };
    this.hpIndex = 0;
    this.hpTimer = 45;
    this.staticSurgeTriggered = false;
    this.staticSurgeActive = false;
    this.staticSurgeTimer = 0;
    this.outageWave = false;
    this.reconDroneSec = 0;
    this.orbitalTargeting = false;
    this.orbitalStrikesLeft = 0;
    this.credits = this.modeController instanceof SurvivalMode ? this.modeController.getCredits() : 500;
    this.wave = 1;
    this.waveSpawnRemaining = 6;
    this.waveSpawnTimer = 0.8;
    this.waveIntermission = 0;
    this.purchasedPerks.clear();
    this.streaksReady = { recon_drone: false, auto_turret: false, orbital_strike: false };
    this.matchWeaponKillsDelta = {};
    this.matchWeaponStatsDelta = {};
    this.barrelHeat = 0;
    this.laserActive = config.loadout.attachments.underbarrel === 'laser';
    this.wasAdsWanted = false;
    this.lastReloadStage = 'none';
    this.calloutCaption = null;
    this.tagsConfirmed = 0;
    this.tagsDenied = 0;
    this.rangeDrillCompletionReported = false;
    this.rangeDrillController.configureDrill('free');
    this.killfeed = [];
    this.popups = [];
    this.damageIndicators = [];
    this.cameraMode = this.settings.defaultCameraMode;
    this.activeSlot = 'primary';
    this.primaryWeaponId =
      config.mode === 'GUNGAME' && this.gunGameMode
        ? this.gunGameMode.getWeaponForTier(0)
        : config.loadout.primaryWeapon;
    const initDef = WEAPONS[this.primaryWeaponId];
    this.fireMode = initDef.baseStats.fireModes?.[0] ?? (initDef.isSemiAuto ? 'semi' : initDef.baseStats.burstCount > 1 ? 'burst' : 'auto');

    // Create player
    const pStats = this.getPlayerWeaponStats('primary');
    const sStats = this.getPlayerWeaponStats('secondary');
    this.primaryAmmo = pStats.magSize;
    this.primaryReserve = pStats.magSize * 4;
    this.secondaryAmmo = sStats.magSize;
    this.secondaryReserve = sStats.magSize * 4;
    this.grenadesLeft = 2;
    this.tacticalLeft = 1;
    this.tacSprintEnergy = 1;
    this.grenadeCookTimer = -1;

    const pSpawn = mapDef.spawnsHelio[0] ?? { x: 0, y: 0, z: 25 };
    const pRig = buildOperatorRig('helio', this.primaryWeaponId, this.textures, false);
    pRig.root.visible = this.cameraMode === 'TPP';
    this.actorsGroup.add(pRig.root);

    this.player = {
      id: 'player',
      name: this.callsign,
      faction: 'helio',
      isPlayer: true,
      isInfected: false,
      archetype: 'anchor',
      pos: { x: pSpawn.x, y: pSpawn.y, z: pSpawn.z },
      vel: { x: 0, y: 0, z: 0 },
      vy: 0,
      yaw: 0, // facing -Z toward mid!
      pitch: 0,
      stance: 'stand',
      hp: 100,
      maxHp: 100,
      armor: 0,
      alive: true,
      respawnTimer: 0,
      lastHitTime: -10,
      lastAttackerId: null,
      lastShotPos: null,
      lastFireTime: -10,
      weaponId: this.primaryWeaponId,
      ammo: pStats.magSize,
      reserveAmmo: pStats.magSize * 4,
      reloading: false,
      reloadTimer: 0,
      fireCooldown: 0,
      burstQueue: 0,
      burstTimer: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      captures: 0,
      headshots: 0,
      streak: 0,
      longestStreak: 0,
      streakPoints: 0,
      rig: pRig,
      path: [],
      pathTimer: 0,
      targetId: null,
      reactionTimer: 0,
      strafeDir: 1,
      strafeTimer: 0,
      aiBurstCount: 0,
      aiCooldown: 0,
      stuckTimer: 0,
      lastPosCheck: { ...pSpawn },
      gaitPhase: 0,
      koTimer: 0,
      meleeCooldown: 0,
      flashedTimer: 0,
      pingTarget: null,
      hitFlinch: 0,
      burstBloom: 0,
    };
    this.actors.push(this.player);

    // Build viewmodel
    this.rebuildViewmodel();

    // Populate mode entities
    if (config.mode === 'RANGE') {
      this.spawnRangeTargets();
    } else if (config.mode === 'SURVIVAL') {
      // 2 allied AI squadmates
      const archetypes: BotArchetype[] = ['anchor', 'rusher'];
      for (let i = 0; i < 2; i++) {
        this.spawnBot('helio', archetypes[i], BOT_CALLSIGNS_HELIO[i], mapDef.spawnsHelio[(i + 1) % mapDef.spawnsHelio.length]);
      }
      this.announce('Fracture Protocol engaged. Hold the line.');
    } else {
      // 5 allied bots + 6 enemy bots (6v6) — offset wrapped indices so bots never stack on the player or each other
      const archPool: BotArchetype[] = ['rusher', 'anchor', 'marksman', 'breacher', 'anchor', 'rusher'];
      for (let i = 0; i < 5; i++) {
        const rawIdx = i + 1;
        const base = mapDef.spawnsHelio[rawIdx % mapDef.spawnsHelio.length];
        const wrap = Math.floor(rawIdx / mapDef.spawnsHelio.length);
        const sp =
          wrap === 0
            ? base
            : { x: base.x + (i % 2 === 0 ? 2.4 : -2.4) * wrap, y: base.y, z: base.z + 2.2 * wrap };
        this.spawnBot('helio', archPool[i], BOT_CALLSIGNS_HELIO[i], sp);
      }
      for (let i = 0; i < 6; i++) {
        const base = mapDef.spawnsBrine[i % mapDef.spawnsBrine.length];
        const wrap = Math.floor(i / mapDef.spawnsBrine.length);
        const sp =
          wrap === 0
            ? base
            : { x: base.x + (i % 2 === 0 ? 2.4 : -2.4) * wrap, y: base.y, z: base.z - 2.2 * wrap };
        this.spawnBot('brine', archPool[i], BOT_CALLSIGNS_BRINE[i], sp);
      }
      this.announce(
        config.mode === 'TDM'
          ? 'Team Deathmatch. Weapons hot.'
          : config.mode === 'KC'
            ? 'Kill Confirmed. Recover enemy tags.'
            : config.mode === 'DOM'
              ? 'Domination. Secure objectives.'
              : config.mode === 'SEARCH'
                ? 'Search & Destroy. Buy phase active.'
                : config.mode === 'GUNGAME'
                  ? 'Escalation active. Eliminate to advance tier.'
                  : 'Hardpoint active.'
      );
    }

    document.body.dataset.state = config.mode === 'RANGE' ? 'range' : 'playing';
    this.requestPointerLockSafe();
    if (this.player) {
      this.stepPlayer(this.player, 0.016);
      this.updateVisuals(0.016);
      this.renderer.render(this.scene, this.camera);
    }
    this.emitHudSnapshot();
  }

  public setPaused(paused: boolean): void {
    if (this.appMode !== 'match') return;
    if (this.phase === 'ended') return;
    this.paused = paused;
    this.callbacks.onPauseChange(paused);
    if (paused) {
      this.keys.clear();
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.exitPointerLockSafe();
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = this.matchConfig.mode === 'RANGE' ? 'range' : 'playing';
      this.requestPointerLockSafe();
    }
  }

  public resumeFromOverlay(): void {
    if (this.appMode !== 'match') return;
    this.sound.unlock();
    this.paused = false;
    this.callbacks.onPauseChange(false);
    document.body.dataset.state = this.matchConfig.mode === 'RANGE' ? 'range' : 'playing';
    this.requestPointerLockSafe();
  }

  public skipKillcam(): void {
    if (this.phase === 'killcam' && this.player) {
      this.finishKillcamAndRespawn();
    } else if (this.phase === 'final_killcam') {
      this.finalizeMatch();
    }
  }

  public toggleCameraMode(): void {
    if (this.appMode !== 'match' || this.orbitalTargeting) return;
    this.cameraMode = this.cameraMode === 'TPP' ? 'FPP' : 'TPP';
    if (this.player?.rig) {
      this.player.rig.root.visible = this.cameraMode === 'TPP';
    }
    this.emitHudSnapshot();
  }

  public setCameraMode(mode: 'FPP' | 'TPP' | 'BODYCAM'): void {
    this.cameraMode = mode;
    if (this.player?.rig) {
      this.player.rig.root.visible = mode === 'TPP';
    }
    this.emitHudSnapshot();
  }

  public triggerScorestreak(id: ScorestreakId): void {
    if (!this.player || !this.player.alive || this.phase !== 'live') return;
    if (!this.streaksReady[id]) return;

    if (id === 'recon_drone') {
      this.streaksReady.recon_drone = false;
      this.reconDroneSec = SCORESTREAKS.recon_drone.durationSec;
      this.sound.playUiCue('streak');
      this.announce('Sky-Sweep Recon Drone online.');
      this.pushPopup('SKY-SWEEP RECON', 50, 'cyan');
      if (!this.reconDroneMesh) {
        this.reconDroneMesh = buildReconDrone('helio');
        this.dynamicGroup.add(this.reconDroneMesh);
      }
    } else if (id === 'auto_turret') {
      this.streaksReady.auto_turret = false;
      const forwardX = -Math.sin(this.player.yaw);
      const forwardZ = -Math.cos(this.player.yaw);
      const tx = THREE.MathUtils.clamp(
        this.player.pos.x + forwardX * 2.1,
        this.currentMapDef.bounds.minX + 1.5,
        this.currentMapDef.bounds.maxX - 1.5
      );
      const tz = THREE.MathUtils.clamp(
        this.player.pos.z + forwardZ * 2.1,
        this.currentMapDef.bounds.minZ + 1.5,
        this.currentMapDef.bounds.maxZ - 1.5
      );
      const rig = buildAutoTurret('helio', this.textures);
      rig.root.position.set(tx, this.player.pos.y, tz);
      rig.head.rotation.y = this.player.yaw;
      this.dynamicGroup.add(rig.root);
      this.turrets.push({
        ownerId: 'player',
        faction: 'helio',
        pos: { x: tx, y: this.player.pos.y, z: tz },
        yaw: this.player.yaw,
        life: SCORESTREAKS.auto_turret.durationSec,
        hp: 150,
        fireCooldown: 0.3,
        rig,
      });
      this.sound.playUiCue('streak');
      this.announce('Watchdog Auto-Turret deployed.');
      this.pushPopup('TURRET DEPLOYED', 75, 'amber');
    } else if (id === 'orbital_strike') {
      this.streaksReady.orbital_strike = false;
      this.orbitalTargeting = true;
      this.orbitalStrikesLeft = 3;
      this.dronePos = { x: this.player.pos.x, y: 34, z: this.player.pos.z };
      this.droneYaw = 0;
      this.sound.playUiCue('streak');
      this.announce('Orbital Tungsten Strike ready. Mark targets.');
    }
  }

  public requestPointerLockSafe(): void {
    try {
      const el = this.renderer.domElement;
      if (el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            this.usingDragFallback = true;
          });
        }
      } else {
        this.usingDragFallback = true;
      }
    } catch {
      this.usingDragFallback = true;
    }
  }

  private exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore
    }
  }

  private clearDynamicState(): void {
    const isShared = (m: THREE.Material) => this.textures.isSharedMaterial(m);
    disposeObjectTree(this.actorsGroup, isShared);
    disposeObjectTree(this.dynamicGroup, isShared);
    disposeObjectTree(this.mapGroup, isShared);
    this.actorsGroup.clear();
    this.dynamicGroup.clear();
    this.mapGroup.clear();
    for (const tex of this.ownedMapTextures) {
      tex.dispose();
    }
    this.ownedMapTextures = [];
    this.actors = [];
    this.player = null;
    this.showcaseOperator = null;
    this.colliders = [];
    this.destructibles = [];
    this.grenades = [];
    this.turrets = [];
    this.orbitalRods = [];
    this.rangeTargets = [];
    this.dogTagMeshes.clear();
    this.rangeDrillController.clearTargets();
    this.flagVisuals = [];
    this.hardpointRing = null;
    this.reconDroneMesh = null;
    this.emergencyLights = [];
    this.interactMarkers = [];
    this.pingPos = null;
    this.orbitalRing = null;
    this.dustPoints = null;
    this.dustBaseY = null;
    this.rainLines = null;
    this.rainPositions = null;
    this.exhaustFans = [];
    this.rotatingLandmarks = [];
    this.serverLedMeshes = [];
    this.smokeZones = [];
    this.atmosphere.reset();
    this.activeAtmoWetness = 0;
    this.activeStormBlend = 0;
    this.activeRainDensity = 0;
    this.inputBuffer.reset();
    this.helioBlackboard.clear();
    this.brineBlackboard.clear();
    this.lightPool?.clear();
    this.ballisticsSystem.clear();
    this.worldProps.clear();
    this.recentReplayShots = [];
    this.damageLogs.clear();
    this.ragdolls.clear();
    this.wasSearchBuyPhase = false;
    this.activeEventHazardCollider = null;
    this.activeMapEvent = null;
    clearPathCache();
    this.lightningFlash = 0;
    this.concussionAlpha = 0;
    this.barrelObstructed = null;
    this.lastEnvSurge = false;
    if (this.fppLegs) this.fppLegs.visible = false;
  }

  private refreshEnvironment(mapDef: MapDefinition, isSurge = false): void {
    const key = `${mapDef.skyTopHex}|${mapDef.skyHorizonHex}|${mapDef.sunHex}|${mapDef.hemiGroundHex}|${isSurge ? 'surge' : 'clear'}`;
    if (key === this.envKey && this.envRT) return;
    this.envKey = key;
    this.lastEnvSurge = isSurge;
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = this.textures.createSkyEnvironmentScene(
      isSurge ? '#111c29' : mapDef.skyTopHex,
      isSurge ? '#2f3d48' : mapDef.skyHorizonHex,
      isSurge ? '#67e8f9' : mapDef.sunHex,
      isSurge ? '#161b22' : mapDef.hemiGroundHex
    );
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    disposeObjectTree(envScene, (m) => this.textures.isSharedMaterial(m), true);
    pmrem.dispose();
  }

  private removeViewmodel(): void {
    if (this.viewmodel) {
      this.camera.remove(this.viewmodel.root);
      disposeObjectTree(this.viewmodel.root, (m) => this.textures.isSharedMaterial(m));
      this.viewmodel = null;
    }
  }

  private rebuildViewmodel(): void {
    this.removeViewmodel();
    if (!this.player) return;
    const isPrim = this.activeSlot === 'primary';
    const wId = isPrim ? this.primaryWeaponId : this.matchConfig.loadout.secondaryWeapon;
    const attach = isPrim
      ? this.matchConfig.loadout.attachments
      : { optic: 'iron' as const, muzzle: 'standard' as const, barrel: 'standard' as const, underbarrel: 'none' as const, magazine: 'standard' as const };
    const camo = isPrim ? this.matchConfig.loadout.camo : 'matte_carbon';
    this.viewmodel = buildViewmodelRig(wId, attach, camo, this.textures, 'helio', {
      weaponWear: isPrim ? this.matchConfig.loadout.weaponWear : 0,
      reticleShape: isPrim ? this.matchConfig.loadout.reticleShape : undefined,
      reticleColor: isPrim ? this.matchConfig.loadout.reticleColor : undefined,
    });
    this.viewmodel.root.position.set(0.18, -0.17, -0.32);
    this.camera.add(this.viewmodel.root);
  }

  private loadMapGeometry(mapDef: MapDefinition): void {
    this.currentMapDef = mapDef;
    this.postProcessor?.setMapGrade(mapDef.id);
    this.particles.setFloorLookup((x, z, y) =>
      sampleFloorHeight(x, z, y, this.colliders, mapDef.hasWaterPit ? mapDef.waterPitBounds : undefined)
    );
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(mapDef.fogHex);
    } else {
      this.scene.background = new THREE.Color(mapDef.fogHex);
    }
    this.scene.fog = new THREE.FogExp2(mapDef.fogHex, mapDef.fogDensity);

    this.hemiLight.color.set(mapDef.hemiSkyHex);
    this.hemiLight.groundColor.set(mapDef.hemiGroundHex);
    this.hemiLight.intensity = mapDef.hemiIntensity + 0.24;

    this.sunLight.color.set(mapDef.sunHex);
    this.sunLight.intensity = mapDef.sunIntensity;
    this.sunLight.position.set(mapDef.sunPos.x, mapDef.sunPos.y, mapDef.sunPos.z);

    // Position cool atmospheric rim light opposite sun direction
    this.rimLight.color.set(mapDef.hemiSkyHex);
    this.rimLight.intensity = mapDef.id === 'relay' ? 0.92 : 0.72;
    this.rimLight.position.set(-mapDef.sunPos.x * 0.95, 18, -mapDef.sunPos.z * 0.95);

    this.refreshEnvironment(mapDef, this.staticSurgeActive);

    const built = buildMapScene({
      mapDef,
      mode: this.matchConfig.mode,
      textures: this.textures,
      mapGroup: this.mapGroup,
      isSoftwareGl: this.isSoftwareGl,
      staticSurgeActive: this.staticSurgeActive,
    });

    this.colliders = built.colliders;
    this.destructibles = built.destructibles;
    this.dustPoints = built.dustPoints;
    this.dustBaseY = built.dustBaseY;
    this.rainLines = built.rainLines;
    this.rainPositions = built.rainPositions;
    this.exhaustFans = built.exhaustFans;
    this.rotatingLandmarks = built.rotatingLandmarks;
    this.serverLedMeshes = built.serverLedMeshes;
    this.emergencyLights = built.emergencyLights;
    this.orbitalRing = built.orbitalRing;
    this.flagVisuals = built.flagVisuals;
    this.hardpointRing = built.hardpointRing;
    this.interactMarkers = built.interactMarkers;
    this.ownedMapTextures = built.ownedTextures;

    this.worldProps.attachTo(this.dynamicGroup);
    this.worldProps.buildForMap(
      mapDef,
      this.colliders,
      this.matchConfig.mode === 'SEARCH',
      this.searchMode?.sites
    );
  }

  private spawnRangeTargets(): void {
    const configs = [
      { id: 'rt_10a', x: -3.2, z: -10, label: '10M', speed: 0, amp: 0 },
      { id: 'rt_10b', x: 3.2, z: -10, label: '10M', speed: 1.1, amp: 2.2 },
      { id: 'rt_25a', x: -4.2, z: -25, label: '25M', speed: 1.5, amp: 3.5 },
      { id: 'rt_25b', x: 4.2, z: -25, label: '25M', speed: 0, amp: 0 },
      { id: 'rt_50a', x: 0, z: -50, label: '50M', speed: 1.8, amp: 6.0 },
    ];
    for (let i = 0; i < configs.length; i++) {
      const c = configs[i];
      const g = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.14), this.textures.getSurfaceMaterial('metal'));
      post.position.y = 0.42;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.74, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 })
      );
      body.position.y = 1.2;
      const bull = new THREE.Mesh(
        new THREE.CircleGeometry(0.15, 16),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      bull.position.set(0, 1.25, 0.08);
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.3, 0.16),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.45, roughness: 0.35 })
      );
      head.position.y = 1.72;
      g.add(post, body, bull, head);
      g.position.set(c.x, 0, c.z);
      this.dynamicGroup.add(g);
      this.rangeTargets.push({
        id: c.id,
        baseX: c.x,
        z: c.z,
        distanceLabel: c.label,
        speed: c.speed,
        amp: c.amp,
        hp: 100,
        maxHp: 100,
        downTimer: 0,
        mesh: g,
        phase: i * 1.4,
      });
    }
  }

  private spawnBot(faction: FactionId, archetype: BotArchetype, name: string, spawn: Vec3): CombatActor {
    const pick = pickArchetypeWeapon(archetype);
    const diffCfg = BOT_DIFFICULTIES[this.matchConfig.difficulty];
    const rig = buildOperatorRig(faction, pick.weaponId, this.textures, false);
    rig.root.position.set(spawn.x, spawn.y, spawn.z);
    this.actorsGroup.add(rig.root);

    const actor: CombatActor = {
      id: `bot_${faction}_${name}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      faction,
      isPlayer: false,
      isInfected: false,
      archetype,
      pos: { ...spawn },
      vel: { x: 0, y: 0, z: 0 },
      vy: 0,
      yaw: faction === 'helio' ? 0 : Math.PI,
      pitch: 0,
      stance: 'stand',
      hp: 100 + diffCfg.hpBonus,
      maxHp: 100 + diffCfg.hpBonus,
      armor: 0,
      alive: true,
      respawnTimer: 0,
      lastHitTime: -10,
      lastAttackerId: null,
      lastShotPos: null,
      lastFireTime: -10,
      weaponId: pick.weaponId,
      ammo: WEAPONS[pick.weaponId].baseStats.magSize,
      reserveAmmo: 999,
      reloading: false,
      reloadTimer: 0,
      fireCooldown: 0.4,
      burstQueue: 0,
      burstTimer: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      captures: 0,
      headshots: 0,
      streak: 0,
      longestStreak: 0,
      streakPoints: 0,
      rig,
      path: [],
      pathTimer: 0,
      targetId: null,
      reactionTimer: diffCfg.reactionSec,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: 1.5,
      aiBurstCount: 0,
      aiCooldown: 0.3,
      stuckTimer: 0,
      lastPosCheck: { ...spawn },
      gaitPhase: Math.random() * Math.PI * 2,
      koTimer: 0,
      meleeCooldown: 0,
      flashedTimer: 0,
      pingTarget: null,
      hitFlinch: 0,
      burstBloom: 0,
    };
    this.actors.push(actor);
    return actor;
  }

  private spawnInfected(): void {
    const roll = Math.random();
    const type: InfectedType =
      this.wave >= 3 && roll > 0.82 ? 'brute' : this.wave >= 2 && roll > 0.65 ? 'crawler' : 'runner';
    const sp = this.currentMapDef.spawnsBrine[Math.floor(Math.random() * this.currentMapDef.spawnsBrine.length)];
    const rig = buildOperatorRig('brine', 'pistol_kestrel45', this.textures, true, type);
    rig.root.position.set(sp.x, sp.y, sp.z);
    this.actorsGroup.add(rig.root);

    const maxHp =
      type === 'brute' ? 190 + this.wave * 35 : type === 'crawler' ? 55 + this.wave * 10 : 75 + this.wave * 18;

    this.actors.push({
      id: `inf_${Math.random().toString(36).slice(2, 8)}`,
      name: type === 'brute' ? 'RIOT BRUTE' : type === 'crawler' ? 'SURGE CRAWLER' : 'BREACHER',
      faction: 'brine',
      isPlayer: false,
      isInfected: true,
      infectedType: type,
      archetype: 'rusher',
      pos: { x: sp.x + (Math.random() - 0.5) * 2, y: sp.y, z: sp.z + (Math.random() - 0.5) * 2 },
      vel: { x: 0, y: 0, z: 0 },
      vy: 0,
      yaw: Math.PI,
      pitch: 0,
      stance: type === 'crawler' ? 'crouch' : 'stand',
      hp: maxHp,
      maxHp,
      armor: 0,
      alive: true,
      respawnTimer: 0,
      lastHitTime: -10,
      lastAttackerId: null,
      lastShotPos: null,
      lastFireTime: -10,
      weaponId: 'pistol_kestrel45',
      ammo: 0,
      reserveAmmo: 0,
      reloading: false,
      reloadTimer: 0,
      fireCooldown: 0,
      burstQueue: 0,
      burstTimer: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      captures: 0,
      headshots: 0,
      streak: 0,
      longestStreak: 0,
      streakPoints: 0,
      rig,
      path: [],
      pathTimer: 0,
      targetId: null,
      reactionTimer: 0,
      strafeDir: 1,
      strafeTimer: 0,
      aiBurstCount: 0,
      aiCooldown: 0,
      stuckTimer: 0,
      lastPosCheck: { ...sp },
      gaitPhase: Math.random() * 6,
      koTimer: 0,
      meleeCooldown: 0,
      flashedTimer: 0,
      pingTarget: null,
      hitFlinch: 0,
      burstBloom: 0,
    });
  }

  private getPlayerWeaponStats(slot: 'primary' | 'secondary' = this.activeSlot): WeaponStats {
    const hasFastHands =
      this.matchConfig.loadout.perks.includes('rapid_rig') || this.purchasedPerks.has('rapid_rig');
    if (slot === 'primary') {
      return computeWeaponStats(this.primaryWeaponId, this.matchConfig.loadout.attachments, hasFastHands);
    }
    return computeWeaponStats(
      this.matchConfig.loadout.secondaryWeapon,
      { optic: 'iron', muzzle: 'standard', barrel: 'standard', underbarrel: 'none', magazine: 'standard' },
      hasFastHands
    );
  }

  private hasPlayerPerk(id: PerkId): boolean {
    return this.matchConfig.loadout.perks.includes(id) || this.purchasedPerks.has(id);
  }

  private isPositionIndoor(pos: Vec3): boolean {
    for (const z of this.currentMapDef.indoorZones) {
      if (pos.x >= z.minX && pos.x <= z.maxX && pos.z >= z.minZ && pos.z <= z.maxZ && pos.y <= z.maxY) {
        return true;
      }
    }
    return false;
  }

  private announce(text: string): void {
    this.calloutCaption = {
      text,
      faction: 'helio',
      timestamp: performance.now(),
    };
    this.sound.speakCallout(text);
    this.callbacks.onNotification?.(text);
  }

  private pushPopup(label: string, points: number, accent: ScorePopupItem['accent']): void {
    this.popups.unshift({
      id: this.nextEventId++,
      label,
      points,
      accent,
      timestamp: performance.now(),
    });
    if (this.popups.length > 4) this.popups.length = 4;
  }

  private pushKillfeed(item: Omit<KillfeedItem, 'id' | 'timestamp'>): void {
    this.killfeed.unshift({
      ...item,
      id: this.nextEventId++,
      timestamp: performance.now(),
    });
    if (this.killfeed.length > 5) this.killfeed.length = 5;
  }

  private cancelScheduledFrame(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  private scheduleTimeout(cb: () => void, ms: number): void {
    if (this.timeoutId !== null) clearTimeout(this.timeoutId);
    this.timeoutId = window.setTimeout(() => {
      this.timeoutId = null;
      cb();
    }, ms);
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.loop(performance.now()));
    } else {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = requestAnimationFrame((t) => {
        this.rafId = null;
        this.loop(t);
      });
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.scheduleTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.scheduleTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.scheduleTimeout(cb, 75);
      }
    };
    this.scheduleTimeout(poll, 6);
  }

  private loop(now: number): void {
    if (this.isDisposed || this.contextLost) return;
    const rawDt = Math.max(0, (now - this.lastRafTime) / 1000);
    this.lastRafTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (rawDt > 0.001) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();
      this.currentFps = Math.round(
        this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length
      );
    }

    const simStart = performance.now();
    if (this.appMode === 'menu') {
      this.updateMenuShowcase(dt);
    } else if (!this.paused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.simAccumulator += dt;
        const fixedStep = 1 / 60;
        let steps = 0;
        while (this.simAccumulator >= fixedStep && steps < 4) {
          this.stepSimulation(fixedStep);
          this.simAccumulator -= fixedStep;
          steps++;
        }
      }
      this.particles.update(dt, this.camera.position);
      this.updateVisuals(dt);
    }
    const simElapsed = performance.now() - simStart;
    this.lastSimMs = this.lastSimMs * 0.8 + simElapsed * 0.2;

    if (this.postProcessor && this.appMode === 'match') {
      const p = this.player;
      const spd = p ? Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 8.5) : 0;
      const adapt = this.lastIndoorState ? 1.12 : this.staticSurgeActive ? 1.06 : 1.0;
      this.postProcessor.render(this.renderer, this.scene, this.camera, {
        timeSec: this.matchElapsed,
        speedRatio: spd,
        adsProgress: this.adsProgress,
        concussionAlpha: this.concussionAlpha,
        rainAmount: this.activeRainDensity,
        isBodycam: this.cameraMode === 'BODYCAM',
        surgeAmount: this.activeStormBlend,
        exposureAdapt: adapt,
      });
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
    this.lastFrameMs = this.lastFrameMs * 0.85 + Math.min(100, rawDt * 1000) * 0.15;
    if (this.appMode === 'match' && !this.paused) {
      const gov = this.qualityGovernor.recordFrame(
        rawDt * 1000,
        dt,
        this.settings.graphicsQuality,
        this.isSoftwareGl
      );
      if (Math.abs(gov.pixelRatioScale - this.appliedPixelRatioScale) >= 0.04) {
        this.appliedPixelRatioScale = gov.pixelRatioScale;
        this.renderer.setPixelRatio(Math.max(0.75, this.computePixelRatio() * gov.pixelRatioScale));
      }
    }
    if (this.concussionAlpha > 0) {
      this.concussionAlpha = Math.max(0, this.concussionAlpha - dt * 0.55);
    }

    if (this.appMode === 'match') {
      this.hudTimer += dt;
      if (this.hudTimer >= 0.05) {
        this.hudTimer = 0;
        this.emitHudSnapshot();
      }
    }

    this.scheduleNextFrame();
  }

  private updateMenuShowcase(dt: number): void {
    this.showcaseAngle += dt * 0.14;
    if (this.orbitalRing) {
      this.orbitalRing.rotation.z += dt * 0.01;
    }
    this.animateAtmosphere(dt);
    const target = this.currentMapDef.showcaseTarget;
    const baseCam = this.currentMapDef.showcaseCamPos;
    const radius = Math.hypot(baseCam.x - target.x, baseCam.z - target.z);
    const orbitX = target.x + Math.cos(this.showcaseAngle + 0.85) * radius * 0.88;
    const orbitZ = target.z + Math.sin(this.showcaseAngle + 0.85) * radius * 0.72;
    this.camera.position.set(orbitX, baseCam.y + Math.sin(this.showcaseAngle * 1.4) * 0.25, orbitZ);
    this.camera.lookAt(
      target.x,
      1.28,
      target.z
    );

    if (this.showcaseOperator) {
      const breathe = Math.sin(performance.now() * 0.0022) * 0.015;
      this.showcaseOperator.torso.position.y = 0.08 + breathe;
    }
  }

  private stepSimulation(dt: number): void {
    if (this.phase === 'ended') return;

    if (this.phase === 'killcam' || this.phase === 'final_killcam') {
      this.stepKillcamPlayback(dt);
      return;
    }

    this.matchElapsed += dt;
    for (let i = this.smokeZones.length - 1; i >= 0; i--) {
      this.smokeZones[i].remaining -= dt;
      if (this.smokeZones[i].remaining <= 0) this.smokeZones.splice(i, 1);
    }
    if (this.matchConfig.mode !== 'RANGE' && this.matchConfig.mode !== 'SURVIVAL') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    }

    // Static Surge midpoint event
    if (
      !this.staticSurgeTriggered &&
      this.matchConfig.mode !== 'RANGE' &&
      this.matchConfig.mode !== 'SURVIVAL'
    ) {
      const halfScore = Math.max(
        this.scoreHelio / Math.max(1, this.targetScore),
        this.scoreBrine / Math.max(1, this.targetScore)
      );
      if (halfScore >= 0.5 || this.matchElapsed >= 110) {
        this.triggerStaticSurge();
      }
    }
    // Static Surge storm atmosphere, sheet lightning, wetness, and delayed thunder
    const atmo = this.atmosphere.step(dt, this.staticSurgeActive);
    this.activeStormBlend = atmo.stormBlend;
    this.activeAtmoWetness = atmo.wetness;
    this.activeRainDensity = atmo.rainDensity;
    this.activeBoltSeed = atmo.boltSeed;
    this.lightningFlash = this.settings.reducedMotion ? atmo.lightningFlash * 0.25 : atmo.lightningFlash;
    if (atmo.thunderDue) {
      const pan = Math.sin(atmo.boltSeed * 1.37) * 0.75;
      this.sound.playThunder(atmo.thunderDue.intensity, pan);
    }
    // Dynamically duck storm bed when gunfights intensify
    let recentShooters = 0;
    for (let i = 0; i < this.actors.length; i++) {
      if (this.actors[i].alive && this.matchElapsed - this.actors[i].lastFireTime < 1.6) {
        recentShooters++;
      }
    }
    this.sound.setCombatIntensity(Math.min(1, recentShooters / 5));

    if (this.staticSurgeActive) {
      this.staticSurgeTimer -= dt;
      this.lightningTimer -= dt;
      this.minimapStaticNoise = Math.max(0.15, Math.min(0.85, 0.35 + Math.sin(this.matchElapsed * 9) * 0.2));
      if (this.lightningFlash > 0.05) {
        this.sunLight.intensity = this.currentMapDef.sunIntensity * (1.0 + this.lightningFlash * 0.85);
      }
      if (this.staticSurgeTimer <= 0) {
        this.staticSurgeActive = false;
        this.minimapStaticNoise = 0;
        this.sound.stopStormBed();
        this.refreshEnvironment(this.currentMapDef, false);
      }
    } else {
      this.minimapStaticNoise = Math.max(0, this.minimapStaticNoise - dt * 1.5);
    }
    this.helioBlackboard.prune(this.matchElapsed);
    this.brineBlackboard.prune(this.matchElapsed);
    this.lightPool.step(dt);
    this.suppressionLevel = stepSuppression(this.suppressionLevel, dt);
    this.squadDirector.decayHeatmap(dt);

    // Mid-match signature map event progression
    const evt = this.mapEventDirector.tick(dt);
    this.activeMapEvent = evt;
    if (evt?.empActive) {
      this.minimapStaticNoise = Math.max(this.minimapStaticNoise, 0.72);
    }
    if (this.activeEventHazardCollider) {
      const idx = this.colliders.indexOf(this.activeEventHazardCollider);
      if (idx >= 0) this.colliders.splice(idx, 1);
      this.activeEventHazardCollider = null;
    }
    if (evt?.hazardBox) {
      this.activeEventHazardCollider = evt.hazardBox;
      this.colliders.push(evt.hazardBox);
    }

    // Update live crosswind vector from AtmosphereSystem & step world props / events / S&D C4
    const windSpeedMps = atmo.windStrength * 14.0;
    this.activeWindVec = {
      x: Math.cos(atmo.windDirRad) * windSpeedMps,
      y: 0,
      z: Math.sin(atmo.windDirRad) * windSpeedMps,
    };
    const plantedSite =
      this.matchConfig.mode === 'SEARCH' && this.searchMode?.bombPlantedSite
        ? this.searchMode.sites.find((s) => s.id === this.searchMode?.bombPlantedSite) ?? null
        : null;
    this.worldProps.tick(
      dt,
      this.activeMapEvent,
      plantedSite ? { x: plantedSite.x, y: plantedSite.y, z: plantedSite.z } : null,
      this.searchMode?.bombTimerSec ?? 0,
      {
        onBarrelExplode: (pos) => {
          this.sound.playExplosion(1.0, pos);
          this.particles.spawnExplosion(pos, 5.2, true);
          this.particles.spawnSmokeCloud(pos, 8);
          for (const a of this.actors) {
            if (!a.alive) continue;
            const d = Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z);
            if (d < 6.4) {
              this.applyDamage(a, Math.round(130 * (1 - d / 6.4)), this.player, 'FUEL', false, false, false, false);
            }
          }
          if (this.player && Math.hypot(this.player.pos.x - pos.x, this.player.pos.z - pos.z) < 7.5) {
            this.sound.playBlastTinnitus(0.75);
          }
        },
        onBarrelPuncture: () => {
          this.sound.playBarrelHiss();
        },
        onEmpBurst: (pos) => {
          this.sound.playJunctionArcBuzz();
          this.particles.spawnImpact(pos, { x: 0, y: 1, z: 0 }, 'spark', 14, false);
        },
        onDoorToggle: (_pos, opening) => {
          this.sound.playBlastDoorSlide(opening);
        },
        onC4Beep: (_pos, urgency) => {
          this.sound.playC4Beep(urgency);
        },
        onEventCue: (kind) => {
          if (kind === 'train_horn') this.sound.playTrainHornDoppler();
          else if (kind === 'crane_klaxon') this.sound.playCraneKlaxon();
          else if (kind === 'emp_wave') this.sound.playJunctionArcBuzz();
        },
        onOilPoolDamage: (pos, radius, dps, poolDt) => {
          for (const a of this.actors) {
            if (!a.alive) continue;
            if (Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) <= radius) {
              this.applyDamage(a, Math.max(1, Math.round(dps * poolDt)), null, 'FIRE', false, false, false, false);
            }
          }
        },
      }
    );
    const localEmp = this.worldProps.getLocalEmpIntensity();
    if (localEmp > 0) {
      this.minimapStaticNoise = Math.max(this.minimapStaticNoise, localEmp);
    }

    // Step physical 60 Hz pooled projectiles (> 12m hybrid ballistics)
    const flightTargets = this.actors.map((a) => ({
      id: a.id,
      faction: a.faction,
      alive: a.alive,
      pos: a.pos,
      height: getStanceHeight(a.stance),
      radius: a.isInfected && a.infectedType === 'brute' ? 0.56 : 0.44,
    }));
    this.ballisticsSystem.step(
      dt,
      this.activeWindVec,
      this.colliders,
      flightTargets,
      { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      {
        onActorHit: (meta, actorId, point, dir, distance, zone, wallbang) => {
          const victim = this.actors.find((a) => a.id === actorId);
          const shooter = this.actors.find((a) => a.id === meta.shooterId) ?? null;
          if (!victim || !victim.alive) return;
          const baseDmg = Math.max(8, meta.proj.damage * (distance > 35 ? 0.88 : 1.0));
          const killed = this.applyDamage(
            victim,
            Math.round(baseDmg),
            shooter,
            meta.weaponCode,
            zone === 'head',
            wallbang,
            false,
            false
          );
          if (meta.emitTracer) this.particles.spawnTracer(meta.muzzlePos, point, !meta.shooterIsPlayer);
          this.particles.spawnImpact(point, { x: -dir.x, y: 0.28, z: -dir.z }, victim.armor > 0 && zone !== 'head' ? 'armor' : 'blood', zone === 'head' ? 7 : 5);
          const shotEvt: KillcamShotEvent = {
            t: this.matchElapsed,
            ox: meta.muzzlePos.x,
            oy: meta.muzzlePos.y,
            oz: meta.muzzlePos.z,
            tx: point.x,
            ty: point.y,
            tz: point.z,
            shooterId: meta.shooterId,
            hitZone: zone,
            killed,
          };
          this.killcamBuffer.recordShot(shotEvt);
          if (this.recentReplayShots.length < 24) this.recentReplayShots.push(shotEvt);
        },
        onWorldImpact: (meta, point, normal, aabb, outcome, exitSpall) => {
          if (aabb.destructibleId) {
            if (aabb.destructibleId.startsWith('fuel_barrel_') || aabb.destructibleId.startsWith('junction_box_')) {
              this.worldProps.tryDamageById(aabb.destructibleId, meta.proj.damage, normal, {
                onBarrelExplode: (pos) => {
                  this.sound.playExplosion(1.0, pos);
                  this.particles.spawnExplosion(pos, 5.2, true);
                  this.particles.spawnSmokeCloud(pos, 8);
                },
                onBarrelPuncture: () => this.sound.playBarrelHiss(),
                onEmpBurst: () => this.sound.playJunctionArcBuzz(),
              });
            } else {
              const dest = this.destructibles.find((d) => d.id === aabb.destructibleId && !d.broken);
              if (dest) this.damageDestructible(dest, meta.proj.damage);
            }
          }
          if (outcome === 'ricochet') {
            this.sound.playRicochetPing();
            this.particles.spawnImpact(point, normal, 'spark', 7);
          } else if (outcome === 'penetrate' && exitSpall) {
            this.particles.spawnImpact(point, { x: -normal.x, y: -normal.y, z: -normal.z }, 'concrete', 5);
          } else {
            const mat = aabb.material;
            this.particles.spawnImpact(
              point,
              normal,
              mat === 'glass' ? 'glass' : mat === 'wood' ? 'wood' : mat === 'metal' || mat === 'armored_steel' ? 'spark' : 'concrete',
              4
            );
          }
          if (meta.emitTracer) this.particles.spawnTracer(meta.muzzlePos, point, !meta.shooterIsPlayer);
        },
        onSupersonicPass: (point, dist) => {
          this.suppressionLevel = addNearMissSuppression(this.suppressionLevel, dist, 34);
          this.sound.playBulletWhiz(1 - dist / 3.6, point);
          this.sound.playSupersonicCrack(Math.max(-1, Math.min(1, (point.x - this.camera.position.x) * 0.5)));
        },
      }
    );

    // Scorestreaks ticking
    if (this.reconDroneSec > 0) {
      this.reconDroneSec = Math.max(0, this.reconDroneSec - dt);
      this.minimapSweepAngle += dt * 3.1;
      if (this.reconDroneMesh) {
        const pose = computeReconDronePose(this.matchElapsed, 26, 21);
        this.reconDroneMesh.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
        this.reconDroneMesh.rotation.y = pose.yaw;
        this.reconDroneMesh.visible = true;
      }
    } else if (this.reconDroneMesh) {
      this.reconDroneMesh.visible = false;
    }

    // Update player
    if (this.player) {
      if (this.player.alive) {
        this.stepPlayer(this.player, dt);
      }
      // Health regen after 4.2s out of combat
      if (this.player.alive && this.player.hp < this.player.maxHp && this.matchElapsed - this.player.lastHitTime > 4.2) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 34 * dt);
      }
      this.player.flashedTimer = Math.max(0, this.player.flashedTimer - dt);
    }

    // Update bots & infected
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.isPlayer) continue;
      if (!a.alive) {
        a.koTimer = Math.max(0, a.koTimer - dt);
        if (a.isInfected) continue;
        a.respawnTimer -= dt;
        if (a.respawnTimer <= 0) {
          this.respawnActor(a);
        }
        continue;
      }
      if (a.hp < a.maxHp && !a.isInfected && this.matchElapsed - a.lastHitTime > 4.5) {
        a.hp = Math.min(a.maxHp, a.hp + 22 * dt);
      }
      a.flashedTimer = Math.max(0, a.flashedTimer - dt);
      if (a.isInfected) {
        this.stepInfected(a, dt);
      } else {
        this.stepBot(a, dt);
      }
    }

    // Clean up dead infected rigs
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (a.isInfected && !a.alive && a.koTimer <= 0) {
        if (a.rig) this.actorsGroup.remove(a.rig.root);
        this.actors.splice(i, 1);
      }
    }

    // Update modes
    if (this.matchConfig.mode === 'DOM') this.stepDomination(dt);
    else if (this.matchConfig.mode === 'HP') this.stepHardpoint(dt);
    else if (this.matchConfig.mode === 'KC') this.stepKillConfirmed(dt);
    else if (this.matchConfig.mode === 'SURVIVAL') this.stepSurvival(dt);
    else if (this.matchConfig.mode === 'RANGE') this.stepRangeTargets(dt);
    else if (this.matchConfig.mode === 'SEARCH' && this.searchMode) {
      const sRes = this.searchMode.tick(
        dt,
        this.actors.map((a) => ({ id: a.id, faction: a.faction, alive: a.alive })),
        this.isActionHeld('interact'),
        this.player ? this.player.pos : null,
        this.player ? this.player.faction : 'helio'
      );
      const sc = this.searchMode.getScores();
      this.scoreHelio = sc.helio;
      this.scoreBrine = sc.brine;
      if (sRes.eventLabel) this.announce(sRes.eventLabel);
      if (sRes.roundResetRequested) {
        for (const a of this.actors) {
          this.respawnActor(a);
          if (a.isPlayer && this.searchMode.armorPurchased) {
            a.armor = Math.min(100, a.armor + 50);
          }
        }
      }
      if (sRes.matchResult?.ended) {
        this.beginFinalKillcam();
      }
    }

    // Update grenades, turrets, orbital rods
    this.stepGrenades(dt);
    this.stepTurrets(dt);
    this.stepOrbitalRods(dt);

    if (this.pingPos) {
      this.pingPos.timer -= dt;
      if (this.pingPos.timer <= 0) {
        this.dynamicGroup.remove(this.pingPos.mesh);
        this.pingPos = null;
      }
    }

    // Killcam recording at 30 Hz
    this.killcamRecordTimer += dt;
    if (this.killcamRecordTimer >= 1 / 30) {
      this.killcamRecordTimer = 0;
      const snaps: KillcamEntitySnap[] = [];
      for (const a of this.actors) {
        snaps.push({
          id: a.id,
          x: a.pos.x,
          y: a.pos.y,
          z: a.pos.z,
          yaw: a.yaw,
          pitch: a.pitch,
          stance: a.stance,
          alive: a.alive,
          faction: a.faction,
          weaponId: a.weaponId,
          camMode: a.isPlayer ? this.cameraMode : 'FPP',
          lean: a.isPlayer ? this.cameraRig.currentLean : 0,
          firing: this.matchElapsed - a.lastFireTime < 0.08,
          hpRatio: a.hp / a.maxHp,
          isInfected: a.isInfected,
        });
      }
      if (this.searchMode) {
        const isBuy = this.searchMode.phase === 'buy';
        if (isBuy && !this.wasSearchBuyPhase && this.pointerLocked) {
          this.exitPointerLockSafe();
        }
        this.wasSearchBuyPhase = isBuy;
      }
      this.killcamBuffer.pushFrame(this.matchElapsed, snaps);
      this.replayRecorder.maybeRecordFrame(1 / 30, {
        t: this.matchElapsed,
        entities: snaps,
        shots: this.recentReplayShots.splice(0, 8),
      });
    }

    // Prune aged popups / damage indicators
    const now = performance.now();
    this.damageIndicators = this.damageIndicators.filter((d) => now - d.timestamp < 950);
    this.popups = this.popups.filter((p) => now - p.timestamp < 2400);
    this.killfeed = this.killfeed.filter((k) => now - k.timestamp < 6500);

    // Check match end conditions via authoritative ModeController / GunGame / Search
    if (this.matchConfig.mode !== 'RANGE' && this.matchConfig.mode !== 'SURVIVAL') {
      const victoryCheck =
        this.matchConfig.mode === 'GUNGAME'
          ? this.gunGameMode?.checkVictory()
          : this.matchConfig.mode === 'SEARCH'
            ? this.searchMode?.checkVictory()
            : this.modeController?.checkVictory();
      if (
        victoryCheck?.ended ||
        this.scoreHelio >= this.targetScore ||
        this.scoreBrine >= this.targetScore ||
        this.timeRemaining <= 0
      ) {
        this.beginFinalKillcam();
      }
    }
  }

  private triggerStaticSurge(): void {
    this.staticSurgeTriggered = true;
    this.staticSurgeActive = true;
    this.staticSurgeTimer = 38;
    this.lightningTimer = 1.2;
    this.sound.playStaticSurgeThunder();
    this.refreshEnvironment(this.currentMapDef, true);
    this.announce('Warning. Static Surge incoming. Visibility compromised.');
    this.pushPopup('STATIC SURGE EVENT', 0, 'cyan');
  }

  private stepPlayer(p: CombatActor, dt: number): void {
    if (this.orbitalTargeting) {
      // Drone targeting pan with movement binds
      const panSpeed = 24;
      if (this.isActionHeld('moveForward')) this.dronePos.z -= panSpeed * dt;
      if (this.isActionHeld('moveBackward')) this.dronePos.z += panSpeed * dt;
      if (this.isActionHeld('moveLeft')) this.dronePos.x -= panSpeed * dt;
      if (this.isActionHeld('moveRight')) this.dronePos.x += panSpeed * dt;
      const b = this.currentMapDef.bounds;
      this.dronePos.x = THREE.MathUtils.clamp(this.dronePos.x, b.minX, b.maxX);
      this.dronePos.z = THREE.MathUtils.clamp(this.dronePos.z, b.minZ, b.maxZ);
      this.cameraRig.update(this.camera, {
        playerPos: p.pos,
        eyeHeight: getEyeOffset(p.stance),
        yaw: p.yaw,
        pitch: p.pitch,
        mode: 'DRONE',
        shoulderSide: this.shoulderSide,
        leanTarget: 0,
        adsProgress: 0,
        sprinting: false,
        tacSprinting: false,
        sliding: false,
        baseFov: this.settings.baseFov,
        opticZoomFov: 60,
        speedRatio: 0,
        moveTime: this.moveTime,
        dt,
        colliders: this.colliders,
        dronePos: this.dronePos,
        droneYaw: this.droneYaw,
      });
      return;
    }

    const stats = this.getPlayerWeaponStats();
    const gp =
      this.settings.gamepadEnabled !== false
        ? pollBrowserGamepad(this.gamepadDecoder, this.settings.gamepadSensitivity ?? 1.0)
        : null;
    if (gp?.connected) {
      const lookRate = 2.6 * dt;
      const inv = this.settings.invertY ? -1 : 1;
      p.yaw -= gp.lookX * lookRate;
      p.pitch = THREE.MathUtils.clamp(p.pitch - gp.lookY * lookRate * inv, -Math.PI * 0.46, Math.PI * 0.46);
      if (gp.jumpPressed && Math.abs(p.vy) < 0.05 && canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)) {
        p.stance = 'stand';
        p.vy = 7.6;
      }
      if (gp.reloadPressed) this.startReload();
      if (gp.swapPressed) this.swapWeaponSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
      if (gp.crouchPressed) {
        p.stance = p.stance === 'crouch' ? 'stand' : 'crouch';
      }
      if (gp.grenadePressed && this.grenadesLeft > 0 && this.grenadeCookTimer < 0) {
        this.grenadesLeft--;
        this.spawnGrenade('frag', 2.0);
      }
      if (gp.meleePressed) this.performMelee();
    }

    const kbFwd = (this.isActionHeld('moveForward') ? 1 : 0) - (this.isActionHeld('moveBackward') ? 1 : 0);
    const kbRight = (this.isActionHeld('moveRight') ? 1 : 0) - (this.isActionHeld('moveLeft') ? 1 : 0);
    const hasVirtualMove = Math.abs(this.virtualMoveX) > 0.05 || Math.abs(this.virtualMoveY) > 0.05;
    const moveFwd = gp?.connected && Math.abs(gp.moveY) > 0.01 ? gp.moveY : hasVirtualMove ? this.virtualMoveY : kbFwd;
    const moveRight = gp?.connected && Math.abs(gp.moveX) > 0.01 ? gp.moveX : hasVirtualMove ? this.virtualMoveX : kbRight;
    const wantsSprint =
      (this.isActionHeld('sprint') || Boolean(gp?.sprintHeld) || this.virtualSprint) &&
      moveFwd > 0.15 &&
      !this.mouseDownRight &&
      !this.adsToggleState &&
      !this.virtualAds &&
      !gp?.ads;
    const isAdsWanted =
      (this.settings.toggleAds ? this.adsToggleState : this.mouseDownRight) ||
      this.virtualAds ||
      Boolean(gp?.ads);
    if (isAdsWanted !== this.wasAdsWanted) {
      this.wasAdsWanted = isAdsWanted;
      this.sound.playAdsRustle();
    }
    const wantsGpFire = Boolean(gp?.connected && gp.fire) || this.virtualFire;

    // Tactile sprint recharge
    if (this.tacSprinting && wantsSprint && this.tacSprintEnergy > 0) {
      this.tacSprintEnergy = Math.max(0, this.tacSprintEnergy - dt / 2.6);
      if (this.tacSprintEnergy <= 0) this.tacSprinting = false;
    } else {
      this.tacSprinting = false;
      this.tacSprintEnergy = Math.min(1, this.tacSprintEnergy + dt / 3.5);
    }

    // Mobility scaled speed
    const mobilityMult = 0.8 + (stats.mobility / 100) * 0.28;
    let maxSpeed = 6.2 * mobilityMult;
    if (p.stance === 'crouch') maxSpeed = 3.5;
    else if (p.stance === 'prone') maxSpeed = 1.9;
    else if (this.tacSprinting) maxSpeed = 9.4 * mobilityMult;
    else if (wantsSprint && !p.reloading) maxSpeed = 8.1 * mobilityMult;
    else if (isAdsWanted) maxSpeed *= 0.68;

    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);

    let wishX = fwdX * moveFwd + rightX * moveRight;
    let wishZ = fwdZ * moveFwd + rightZ * moveRight;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      p.stance = 'slide';
      const slideSpd = 9.5 * (0.4 + 0.6 * (this.slideTimer / 0.55));
      p.vel.x = this.slideDir.x * slideSpd;
      p.vel.z = this.slideDir.z * slideSpd;
      if (this.slideTimer <= 0) {
        const wantsCrouch = this.isActionHeld('crouch');
        p.stance =
          wantsCrouch || !canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)
            ? 'crouch'
            : 'stand';
      }
    } else {
      const accel = wishLen > 0 ? 15 : 13;
      p.vel.x = THREE.MathUtils.lerp(p.vel.x, wishX * maxSpeed, Math.min(1, accel * dt));
      p.vel.z = THREE.MathUtils.lerp(p.vel.z, wishZ * maxSpeed, Math.min(1, accel * dt));
    }

    const height = getStanceHeight(p.stance);
    const moveRes = resolvePlayerPhysics(
      p.pos,
      p.vy,
      p.vel.x * dt,
      p.vel.z * dt,
      0.38,
      height,
      dt,
      this.colliders,
      this.currentMapDef.bounds,
      this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
    );
    const prevVy = p.vy;
    p.pos.x = moveRes.x;
    p.pos.y = moveRes.y;
    p.pos.z = moveRes.z;
    p.vy = moveRes.vy;

    // Landing compression dip & boot thud impulse
    if (moveRes.grounded && !this.lastGrounded && prevVy < -2.4) {
      this.cameraRig.addLandingImpulse(-prevVy);
      const wb = this.currentMapDef.waterPitBounds;
      const inWater = !!(
        this.currentMapDef.hasWaterPit &&
        wb &&
        Math.abs(p.pos.x - wb.x) < wb.w * 0.5 &&
        Math.abs(p.pos.z - wb.z) < wb.d * 0.5
      );
      this.sound.playFootstep(moveRes.groundMaterial, true, inWater || this.staticSurgeActive);
    }
    this.lastGrounded = moveRes.grounded;

    // Auto-mantle waist-high cover while jumping forward
    if (moveRes.canMantle && this.isActionHeld('jump') && moveFwd > 0) {
      p.pos.y = moveRes.mantleTargetY + 0.05;
      p.vy = 2.0;
    }

    this.lastCasingGround =
      moveRes.groundMaterial === 'metal' ||
      moveRes.groundMaterial === 'wood' ||
      moveRes.groundMaterial === 'asphalt' ||
      moveRes.groundMaterial === 'tile' ||
      moveRes.groundMaterial === 'glass'
        ? moveRes.groundMaterial
        : 'concrete';

    const horizSpeed = Math.hypot(p.vel.x, p.vel.z);
    if (moveRes.grounded && horizSpeed > 1.2) {
      this.moveTime += dt * (horizSpeed / 6);
      this.stepAccum += horizSpeed * dt;
      if (this.stepAccum > (wantsSprint ? 2.15 : 1.75)) {
        this.stepAccum = 0;
        const wb = this.currentMapDef.waterPitBounds;
        const onWet =
          this.staticSurgeActive ||
          !!(
            this.currentMapDef.hasWaterPit &&
            wb &&
            Math.abs(p.pos.x - wb.x) < wb.w * 0.52 &&
            Math.abs(p.pos.z - wb.z) < wb.d * 0.52
          );
        this.sound.playFootstep(moveRes.groundMaterial, wantsSprint, onWet);
      }
    }

    // Smooth ADS progress scaled by physical weapon ergonomics (weightKg)
    const ergo = computeWeaponErgonomics(stats);
    const adsRate = (1000 / stats.adsTimeMs) * ergo.adsSpeedMult;
    const targetAds = isAdsWanted && !wantsSprint ? 1 : 0;
    this.adsProgress = THREE.MathUtils.damp(this.adsProgress, targetAds, adsRate * 2.2, dt);

    // Lean input
    this.leanInput = (this.isActionHeld('leanRight') ? 1 : 0) - (this.isActionHeld('leanLeft') ? 1 : 0);

    // Reload timer + class-specific reload foley
    if (p.reloading) {
      p.reloadTimer -= dt;
      const rp = THREE.MathUtils.clamp(1 - p.reloadTimer / Math.max(0.2, stats.reloadTimeSec), 0, 1);
      const wClass = WEAPONS[p.weaponId].weaponClass;
      if (rp >= 0.45 && rp < 0.72 && this.lastReloadStage !== 'in' && this.lastReloadStage !== 'bolt') {
        this.lastReloadStage = 'in';
        this.sound.playWeaponReloadStage(wClass, 'in');
      } else if (rp >= 0.76 && this.lastReloadStage !== 'bolt') {
        this.lastReloadStage = 'bolt';
        this.sound.playWeaponReloadStage(wClass, 'bolt');
      }
      if (p.reloadTimer <= 0) {
        this.finishReload();
      }
    }

    // Firing cooldown & burst queue
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (p.burstQueue > 0) {
      p.burstTimer -= dt;
      if (p.burstTimer <= 0) {
        this.firePlayerWeapon();
        p.burstQueue--;
        p.burstTimer = 60 / stats.fireRateRpm;
      }
    } else if ((this.mouseDownLeft || wantsGpFire) && !p.reloading && this.viewmodelSwapTimer <= 0 && this.grenadeCookTimer < 0) {
      const def = WEAPONS[p.weaponId];
      if (!def.isSemiAuto && this.fireMode !== 'semi' && p.fireCooldown <= 0) {
        if (this.fireMode === 'burst' || def.baseStats.burstCount > 1) {
          this.firePlayerWeapon();
          p.burstQueue = Math.max(2, def.baseStats.burstCount) - 1;
          p.burstTimer = 60 / stats.fireRateRpm;
          p.fireCooldown = Math.max(0.18, def.baseStats.burstDelayMs / 1000);
        } else {
          this.firePlayerWeapon();
        }
      }
    }

    // Grenade cook timer
    if (this.grenadeCookTimer >= 0) {
      this.grenadeCookTimer += dt;
      if (this.grenadeCookTimer >= 2.8) {
        this.releaseGrenade();
      }
    }

    // High Alert check (Perimeter Pulse)
    this.highAlertDir = null;
    if (this.hasPlayerPerk('perimeter_pulse')) {
      for (const a of this.actors) {
        if (a.isPlayer || !a.alive || a.faction === p.faction || a.isInfected) continue;
        if (a.targetId === 'player' && a.reactionTimer <= 0.15) {
          const toEnemyX = a.pos.x - p.pos.x;
          const toEnemyZ = a.pos.z - p.pos.z;
          const angleToEnemy = Math.atan2(-toEnemyX, -toEnemyZ);
          let rel = angleToEnemy - p.yaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          if (Math.abs(rel) > 0.7) {
            this.highAlertDir = rel;
            break;
          }
        }
      }
    }

    // Update Camera Rig
    const eyeH = getEyeOffset(p.stance);
    const activeDef = WEAPONS[this.activeSlot === 'primary' ? this.primaryWeaponId : this.matchConfig.loadout.secondaryWeapon];
    const isSnipScoped =
      this.adsProgress > 0.72 &&
      activeDef.weaponClass === 'SR' &&
      this.matchConfig.loadout.attachments.optic === 'sniper_var';
    const holdingBreath = isSnipScoped && this.isActionHeld('sprint');

    const rigOut = this.cameraRig.update(this.camera, {
      playerPos: p.pos,
      eyeHeight: eyeH,
      yaw: p.yaw,
      pitch: p.pitch,
      mode: this.cameraMode,
      shoulderSide: this.shoulderSide,
      leanTarget: this.leanInput,
      adsProgress: this.adsProgress,
      sprinting: wantsSprint && horizSpeed > 2.5,
      tacSprinting: this.tacSprinting,
      sliding: this.slideTimer > 0,
      baseFov: this.settings.baseFov,
      opticZoomFov: stats.opticZoomFov,
      speedRatio: Math.min(1, horizSpeed / 7),
      moveTime: this.moveTime,
      dt,
      colliders: this.colliders,
      holdingBreath,
      isSniperScoped: isSnipScoped,
      crouching: p.stance === 'crouch' || p.stance === 'prone' || p.stance === 'slide',
      shakeScale: this.settings.reducedMotion ? this.settings.screenShakeScale * 0.2 : this.settings.screenShakeScale,
    });

    // Update 3D spatial audio listener, acoustic environment reverb, and low-HP heartbeat stress
    _vecC.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    this.sound.updateListener(
      { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      { x: _vecC.x, y: _vecC.y, z: _vecC.z }
    );
    const curIndoor = this.isPositionIndoor(p.pos);
    if (curIndoor !== this.lastIndoorState) {
      this.lastIndoorState = curIndoor;
      this.sound.setEnvironmentBlend(curIndoor);
    }
    const lowHpRatio = THREE.MathUtils.clamp(1 - p.hp / Math.max(1, p.maxHp * 0.55), 0, 1);
    this.sound.updateStress(dt, lowHpRatio, holdingBreath);

    // Barrel-obstruction parallax warning for TPP over-the-shoulder firing
    this.barrelObstructed = null;
    if (this.cameraMode === 'TPP' && p.rig?.muzzlePoint) {
      _raycaster.setFromCamera(_ndcCenter, this.camera);
      const aimHit = raycastWorld(
        { x: _raycaster.ray.origin.x, y: _raycaster.ray.origin.y, z: _raycaster.ray.origin.z },
        { x: _raycaster.ray.direction.x, y: _raycaster.ray.direction.y, z: _raycaster.ray.direction.z },
        90,
        this.colliders,
        false
      );
      const targetDist = aimHit ? aimHit.distance : 90;
      const aimPt = aimHit
        ? aimHit.point
        : {
            x: _raycaster.ray.origin.x + _raycaster.ray.direction.x * 90,
            y: _raycaster.ray.origin.y + _raycaster.ray.direction.y * 90,
            z: _raycaster.ray.origin.z + _raycaster.ray.direction.z * 90,
          };
      p.rig.muzzlePoint.getWorldPosition(_vecA);
      _vecB.set(aimPt.x - _vecA.x, aimPt.y - _vecA.y, aimPt.z - _vecA.z);
      const muzzleToAimDist = _vecB.length();
      if (muzzleToAimDist > 0.8 && targetDist > 1.2) {
        _vecB.normalize();
        const blockHit = raycastWorld(
          { x: _vecA.x, y: _vecA.y, z: _vecA.z },
          { x: _vecB.x, y: _vecB.y, z: _vecB.z },
          muzzleToAimDist - 0.55,
          this.colliders,
          false
        );
        if (blockHit && blockHit.distance < muzzleToAimDist - 0.65) {
          _proj.set(blockHit.point.x, blockHit.point.y, blockHit.point.z).project(this.camera);
          if (_proj.z >= -1 && _proj.z <= 1) {
            this.barrelObstructed = {
              sx: THREE.MathUtils.clamp((_proj.x + 1) * 0.5, 0.05, 0.95),
              sy: THREE.MathUtils.clamp((-_proj.y + 1) * 0.5, 0.05, 0.95),
            };
          }
        }
      }
    }

    // Update viewmodel animation, harmonic spring recoil, bolt reciprocation & staged reload choreography
    if (this.viewmodel) {
      const showVm = this.cameraMode === 'FPP' || this.cameraMode === 'BODYCAM';
      this.viewmodel.root.visible = showVm && !isSnipScoped;

      const weightLag =
        activeDef.weaponClass === 'LMG' || activeDef.weaponClass === 'SR'
          ? 1.38
          : activeDef.weaponClass === 'SMG' || activeDef.weaponClass === 'PISTOL'
            ? 0.78
            : 1.0;

      this.swayX = THREE.MathUtils.damp(this.swayX, 0, 11 / weightLag, dt);
      this.swayY = THREE.MathUtils.damp(this.swayY, 0, 11 / weightLag, dt);

      const zAcc = -this.viewmodelRecoilZ * 185 - this.vmKickZVel * 19.5;
      this.vmKickZVel += zAcc * dt;
      this.viewmodelRecoilZ += this.vmKickZVel * dt;

      const pAcc = -this.vmKickPitch * 160 - this.vmKickPitchVel * 18;
      this.vmKickPitchVel += pAcc * dt;
      this.vmKickPitch += this.vmKickPitchVel * dt;

      this.vmBoltZ = THREE.MathUtils.damp(this.vmBoltZ, 0, 26, dt);
      this.barrelHeat = stepBarrelHeat(this.barrelHeat, dt);
      this.barrelGlow = stepBarrelGlow(
        this.barrelGlow,
        Math.max(this.barrelHeat, this.rapidFireHeat / 3.5),
        dt
      );
      if (this.rapidFireHeat > 0) {
        this.rapidFireHeat = Math.max(0, this.rapidFireHeat - dt * 0.85);
        if ((this.rapidFireHeat > 1.35 || this.barrelHeat > 0.72) && this.viewmodel.weaponRig?.muzzlePoint && Math.random() < dt * 7) {
          this.viewmodel.weaponRig.muzzlePoint.getWorldPosition(_vecA);
          this.particles.spawnBarrelSmoke({ x: _vecA.x, y: _vecA.y, z: _vecA.z });
        }
      }

      this.viewmodelSwapTimer = Math.max(0, this.viewmodelSwapTimer - dt);
      this.viewmodelInspectTimer = Math.max(0, this.viewmodelInspectTimer - dt);
      this.viewmodelMeleeTimer = Math.max(0, this.viewmodelMeleeTimer - dt);

      const hipPos = this.cameraMode === 'BODYCAM' ? { x: 0.12, y: -0.22, z: -0.28 } : { x: 0.19, y: -0.175, z: -0.34 };
      const opticOff = this.viewmodel.weaponRig?.opticAnchor ?? _defaultOpticOff;
      const adsPos = { x: -opticOff.x, y: -opticOff.y, z: -0.22 };

      let rotX = this.vmKickPitch;
      let rotY = 0;
      let rotZ = 0;
      let reloadDropY = 0;
      let magOffsetY = 0;
      let magOffsetZ = 0;
      let boltPull = this.vmBoltZ;
      if (wantsSprint && !isAdsWanted && horizSpeed > 2) {
        rotX += this.tacSprinting ? 0.55 : -0.18;
        rotY += this.tacSprinting ? 0.15 : 0.42;
      }
      if (this.viewmodelInspectTimer > 0) {
        const ip = Math.sin((this.viewmodelInspectTimer / 2.2) * Math.PI);
        rotY += ip * 0.85;
        rotZ -= ip * 0.42;
      }
      if (this.viewmodelMeleeTimer > 0) {
        const mp = Math.sin((this.viewmodelMeleeTimer / 0.32) * Math.PI);
        rotX -= mp * 0.55;
        rotY += mp * 0.9;
      }
      if (p.reloading) {
        const rp = THREE.MathUtils.clamp(1 - p.reloadTimer / Math.max(0.2, stats.reloadTimeSec), 0, 1);
        const pose = computeReloadChoreography(activeDef.weaponClass, rp);
        rotX -= pose.tiltX;
        rotZ += pose.tiltZ;
        reloadDropY = pose.dropY;
        magOffsetY = pose.magOffsetY;
        magOffsetZ = pose.magOffsetZ;
        boltPull = Math.max(boltPull, pose.boltOffsetZ);
      }
      if (Math.abs(rigOut.leanAmount) > 0.1 && this.adsProgress > 0.3) {
        rotZ += rigOut.leanAmount * 0.35;
      }

      this.viewmodel.root.position.set(
        THREE.MathUtils.lerp(hipPos.x, adsPos.x, this.adsProgress) + this.swayX * (1 - this.adsProgress * 0.72) * weightLag,
        THREE.MathUtils.lerp(hipPos.y, adsPos.y, this.adsProgress) +
          this.swayY * (1 - this.adsProgress * 0.72) * weightLag +
          rigOut.bobOffset * 0.45 +
          rigOut.landingOffset * 0.35 -
          this.viewmodelSwapTimer * 0.35 +
          reloadDropY,
        THREE.MathUtils.lerp(hipPos.z, adsPos.z, this.adsProgress) + this.viewmodelRecoilZ
      );
      this.viewmodel.weaponPivot.rotation.set(rotX, rotY, rotZ);

      if (this.viewmodel.weaponRig?.boltGroup) {
        this.viewmodel.weaponRig.boltGroup.position.z = boltPull;
      }
      if (this.viewmodel.weaponRig?.magazineGroup) {
        this.viewmodel.weaponRig.magazineGroup.position.y = magOffsetY;
        this.viewmodel.weaponRig.magazineGroup.position.z = magOffsetZ;
      }

      this.laserActive = updateWeaponLaserVisuals(
        this.viewmodel,
        this.matchConfig.loadout.attachments.underbarrel === 'laser' && this.viewmodel.root.visible,
        (origin, dir, maxDist) => {
          const hit = raycastWorld(
            { x: origin.x, y: origin.y, z: origin.z },
            { x: dir.x, y: dir.y, z: dir.z },
            maxDist,
            this.colliders,
            false
          );
          return hit ? hit.distance : maxDist;
        }
      );

      if (this.viewmodelFlashTimer > 0) {
        this.viewmodelFlashTimer -= dt;
        const flashScale = 0.78 + Math.random() * 0.5;
        this.viewmodel.muzzleFlash.visible = true;
        this.viewmodel.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        this.viewmodel.muzzleFlash.scale.setScalar(flashScale);
        this.viewmodel.muzzleLight.intensity = 5.5 + Math.random() * 3.0;
        const smoke = this.viewmodel.muzzleSmoke;
        smoke.visible = true;
        smoke.rotation.z = Math.random() * Math.PI * 2;
        smoke.scale.setScalar(0.85 + Math.random() * 0.35);
        smoke.position.copy(this.viewmodel.muzzleFlash.position);
        const sMat = smoke.material as THREE.MeshBasicMaterial;
        sMat.opacity = 0.36;
      } else {
        this.viewmodel.muzzleFlash.visible = false;
        this.viewmodel.muzzleLight.intensity = 0;
        const smoke = this.viewmodel.muzzleSmoke;
        if (smoke.visible) {
          const sMat = smoke.material as THREE.MeshBasicMaterial;
          sMat.opacity = Math.max(0, sMat.opacity - dt * 1.4);
          smoke.scale.addScalar(dt * 1.6);
          smoke.position.y += dt * 0.25;
          if (sMat.opacity <= 0.01) {
            smoke.visible = false;
          }
        }
      }
    }

    // Subtle first-person boots/legs visible when glancing down
    const showFppLegs = (this.cameraMode === 'FPP' || this.cameraMode === 'BODYCAM') && p.pitch < -0.58;
    this.fppLegs.visible = showFppLegs;
    if (showFppLegs) {
      this.fppLegs.position.set(p.pos.x, p.pos.y, p.pos.z);
      this.fppLegs.rotation.y = p.yaw;
      const lSwing = Math.min(1, horizSpeed / 5) * 0.45;
      this.fppLeftLeg.rotation.x = Math.sin(p.gaitPhase) * lSwing;
      this.fppRightLeg.rotation.x = -Math.sin(p.gaitPhase) * lSwing;
    }

    // Update TPP player rig visibility & pose
    if (p.rig) {
      p.rig.root.visible = this.cameraMode === 'TPP';
      if (p.rig.root.visible) {
        p.rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
        p.rig.root.rotation.y = p.yaw;
        p.gaitPhase += horizSpeed * dt * 1.45;
        const swing = Math.min(1, horizSpeed / 5) * 0.6;
        p.rig.leftLeg.rotation.x = Math.sin(p.gaitPhase) * swing;
        p.rig.rightLeg.rotation.x = -Math.sin(p.gaitPhase) * swing;
        p.rig.hips.position.y = p.stance === 'prone' ? 0.28 : p.stance === 'crouch' || p.stance === 'slide' ? 0.62 : 0.9;
        p.rig.torso.rotation.x = p.pitch * 0.35;
        p.rig.torso.rotation.z = -rigOut.leanAmount * 0.22 - moveRight * 0.06;
        p.rig.head.rotation.x = p.pitch * 0.65;
      }
    }
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const stats = this.getPlayerWeaponStats();
    const def = WEAPONS[p.weaponId];

    if (p.ammo <= 0 && !this.chamberRound) {
      this.startReload();
      return;
    }

    const ammoRes = consumeShotAmmo({
      magAmmo: p.ammo,
      chamberRound: this.chamberRound,
      reserveAmmo: p.reserveAmmo,
      magSize: stats.magSize,
    });
    if (!ammoRes.ok) {
      this.startReload();
      return;
    }
    p.ammo = ammoRes.next.magAmmo;
    this.chamberRound = ammoRes.next.chamberRound;
    if (this.activeSlot === 'primary') this.primaryAmmo = p.ammo;
    else this.secondaryAmmo = p.ammo;

    const fmMods = getFireModeModifiers(this.fireMode);
    p.fireCooldown = 60 / Math.max(40, stats.fireRateRpm * fmMods.rpmMult);
    p.lastFireTime = this.matchElapsed;
    p.lastShotPos = { ...p.pos };
    this.playerShotCounter++;
    this.rapidFireHeat = Math.min(3.5, this.rapidFireHeat + 0.55);
    this.barrelHeat = addShotBarrelHeat(this.barrelHeat, def.weaponClass);
    if (this.matchConfig.mode === 'RANGE' && this.modeController instanceof RangeMode) {
      this.modeController.recordShot();
    } else {
      const ws = this.matchWeaponStatsDelta[p.weaponId] ?? { shots: 0, hits: 0, headshots: 0 };
      ws.shots++;
      this.matchWeaponStatsDelta[p.weaponId] = ws;
    }
    this.vmKickZVel += 1.08;
    this.vmKickPitchVel += def.recoilPitch * 16;
    this.vmBoltZ = 0.056;
    this.viewmodelFlashTimer = stats.suppressed ? 0.025 : 0.05;

    // Report unsuppressed player shots to enemy tactical blackboard
    if (!stats.suppressed) {
      const reportRange = computeAudibleReportRange(stats.suppressed, 1);
      if (reportRange > 0) {
        this.brineBlackboard.reportEnemy(p.id, p.pos, this.matchElapsed);
      }
    }

    const recoilMult = (1 - (stats.recoilControl - 50) * 0.008) * fmMods.recoilMult;
    this.cameraRig.addRecoil(
      def.recoilPitch * recoilMult,
      (Math.random() - 0.35) * def.recoilYaw * recoilMult
    );

    const indoor = this.isPositionIndoor(p.pos);
    this.sound.playGunshot(def.weaponClass, stats.suppressed, indoor, 1.0);
    if (!stats.suppressed) {
      this.lightPool.spawnPulse(
        { x: p.pos.x, y: p.pos.y + getEyeOffset(p.stance) - 0.1, z: p.pos.z },
        0xffd28a,
        2.8,
        7.5,
        0.06
      );
    }
    if (this.settings.gamepadEnabled !== false) {
      triggerGamepadRumble(def.weaponClass === 'SG' || def.weaponClass === 'SR' ? 90 : 48, 0.35, 0.15);
    }

    _raycaster.setFromCamera(_ndcCenter, this.camera);
    const camOrigin = { x: _raycaster.ray.origin.x, y: _raycaster.ray.origin.y, z: _raycaster.ray.origin.z };
    const camDir = { x: _raycaster.ray.direction.x, y: _raycaster.ray.direction.y, z: _raycaster.ray.direction.z };

    let muzzlePos: Vec3 = {
      x: camOrigin.x + camDir.x * 0.6,
      y: camOrigin.y - 0.1 + camDir.y * 0.6,
      z: camOrigin.z + camDir.z * 0.6,
    };
    if (this.cameraMode === 'TPP' && p.rig?.muzzlePoint) {
      p.rig.muzzlePoint.getWorldPosition(_vecA);
      muzzlePos = { x: _vecA.x, y: _vecA.y, z: _vecA.z };
    } else if (this.viewmodel?.weaponRig?.muzzlePoint) {
      this.viewmodel.weaponRig.muzzlePoint.getWorldPosition(_vecA);
      muzzlePos = { x: _vecA.x, y: _vecA.y, z: _vecA.z };
      if (this.viewmodel.weaponRig.ejectPoint) {
        this.viewmodel.weaponRig.ejectPoint.getWorldPosition(_vecB);
        _vecC.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
        this.particles.spawnCasing({ x: _vecB.x, y: _vecB.y, z: _vecB.z }, { x: _vecC.x, y: _vecC.y, z: _vecC.z }, def.weaponClass);
        this.sound.playCasingClink(this.lastCasingGround, 0.36 + Math.random() * 0.14);
      }
    }

    const baseSpread = THREE.MathUtils.lerp(stats.hipSpread, stats.adsSpread, this.adsProgress);
    const spreadRad = THREE.MathUtils.degToRad(baseSpread * (p.stance === 'prone' ? 0.65 : p.stance === 'crouch' ? 0.85 : 1.0));

    for (let pel = 0; pel < stats.pellets; pel++) {
      const sx = (Math.random() - 0.5) * 2 * spreadRad;
      const sy = (Math.random() - 0.5) * 2 * spreadRad;
      _vecA.set(camDir.x + sx, camDir.y + sy, camDir.z).normalize();
      this.resolveBallisticShot(
        p,
        camOrigin,
        { x: _vecA.x, y: _vecA.y, z: _vecA.z },
        muzzlePos,
        def,
        stats
      );
    }

    if (p.ammo <= 0 && p.reserveAmmo > 0) {
      this.startReload();
    }
  }

  private resolveBallisticShot(
    shooter: CombatActor,
    origin: Vec3,
    dir: Vec3,
    muzzlePos: Vec3,
    def: (typeof WEAPONS)[WeaponId],
    stats: WeaponStats
  ): void {
    const maxDist = 140;
    // Subtle physical gravity drop past 45m (SMG/Pistol) or 120m (BR/SR)
    const dropThreshold = def.weaponClass === 'SR' || def.weaponClass === 'BR' ? 120 : def.weaponClass === 'SMG' || def.weaponClass === 'PISTOL' ? 45 : 70;
    const worldHitRaw = raycastWorld(origin, dir, maxDist, this.colliders, false);
    const estDist = worldHitRaw ? worldHitRaw.distance : maxDist;
    let shotDir = dir;
    if (estDist > dropThreshold) {
      const dropRad = Math.min(0.014, ((estDist - dropThreshold) / 140) * 0.012);
      _vecC.set(dir.x, dir.y - dropRad, dir.z).normalize();
      shotDir = { x: _vecC.x, y: _vecC.y, z: _vecC.z };
    }
    const worldHit = shotDir === dir ? worldHitRaw : raycastWorld(origin, shotDir, maxDist, this.colliders, false);
    let endDist = worldHit ? worldHit.distance : maxDist;
    const emitTracer = !shooter.isPlayer || def.weaponClass === 'SR' || def.weaponClass === 'BR' || this.playerShotCounter % 3 === 0;

    let wallbangApplied = false;
    let damagedDestructible = false;
    if (worldHit?.aabb.destructibleId) {
      const did = worldHit.aabb.destructibleId;
      if (did.startsWith('fuel_barrel_') || did.startsWith('junction_box_')) {
        damagedDestructible = true;
        this.worldProps.tryDamageById(did, stats.damage, worldHit.normal, {
          onBarrelExplode: (pos) => {
            this.sound.playExplosion(1.0, pos);
            this.particles.spawnExplosion(pos, 5.2, true);
            this.particles.spawnSmokeCloud(pos, 8);
          },
          onBarrelPuncture: () => this.sound.playBarrelHiss(),
          onEmpBurst: () => this.sound.playJunctionArcBuzz(),
        });
      } else {
        const dest = this.destructibles.find((d) => d.id === did && !d.broken);
        if (dest) {
          damagedDestructible = true;
          if (dest.kind === 'glass') {
            this.particles.spawnImpact(worldHit.point, worldHit.normal, 'glass', 5);
          }
          this.damageDestructible(dest, stats.damage * (def.weaponClass === 'LMG' ? 1.4 : 1.0));
          if (worldHit.aabb.penetrable && stats.penetrationPower > 0.35) {
            wallbangApplied = true;
            endDist = maxDist;
          }
        }
      }
    } else if (worldHit?.aabb.penetrable && stats.penetrationPower > 0.5) {
      wallbangApplied = true;
      endDist = maxDist;
    }

    // Hybrid Ballistics: beyond 12m (outside Range drills), spawn real 60 Hz physical projectile
    if (this.matchConfig.mode !== 'RANGE' && estDist > INSTANT_RAYCAST_RANGE_M) {
      this.ballisticsSystem.spawnProjectile({
        shooterId: shooter.id,
        shooterFaction: shooter.faction,
        shooterIsPlayer: shooter.isPlayer,
        weaponClass: def.weaponClass,
        weaponCode: def.code,
        origin,
        muzzlePos,
        dir: shotDir,
        speedMps: stats.bulletVelocity,
        damage: stats.damage,
        penetrationPower: stats.penetrationPower,
        wallbangMultiplier: stats.wallbangMultiplier,
        maxRange: maxDist,
        emitTracer,
        alreadyWallbanged: wallbangApplied,
      });
      return;
    }

    // Firing Range targets & drill targets
    if (this.matchConfig.mode === 'RANGE' && shooter.isPlayer) {
      const rangeMode = this.modeController instanceof RangeMode ? this.modeController : null;
      if (rangeMode && rangeMode.getDrillId() !== 'free') {
        _raycaster.set(
          _vecA.set(origin.x, origin.y, origin.z),
          _vecB.set(shotDir.x, shotDir.y, shotDir.z).normalize()
        );
        const drillHit = this.rangeDrillController.raycast(_raycaster, endDist);
        if (drillHit) {
          const distDmg = computeWeaponDamageAtDistance(def, stats, drillHit.distance);
          const dmg = Math.round(
            distDmg *
              getHitZoneMultiplier(
                drillHit.zone,
                def.headshotMultiplier,
                def.upperTorsoMultiplier,
                def.lowerTorsoMultiplier,
                def.limbMultiplier
              )
          );
          const { downed } = this.rangeDrillController.applyHit(drillHit.target, dmg);
          rangeMode.recordHit(dmg, drillHit.zone, drillHit.distance, downed);
          if (rangeMode.getDrillId() === 'recoil') {
            rangeMode.recordRecoilSample(
              drillHit.point.x - drillHit.target.mesh.position.x,
              drillHit.point.y - drillHit.target.mesh.position.y
            );
          }
          this.lastHitmarker = {
            type: drillHit.zone === 'head' ? 'headshot' : downed ? 'kill' : 'hit',
            timestamp: performance.now(),
          };
          this.sound.playHitmarker(drillHit.zone === 'head' ? 'headshot' : downed ? 'kill' : 'hit');
          this.particles.spawnImpact(
            { x: drillHit.point.x, y: drillHit.point.y, z: drillHit.point.z },
            { x: -shotDir.x, y: 0.4, z: -shotDir.z },
            'spark',
            6
          );
          this.particles.spawnTracer(muzzlePos, {
            x: drillHit.point.x,
            y: drillHit.point.y,
            z: drillHit.point.z,
          }, false);
          return;
        }
        rangeMode.recordMiss();
      }
      let bestTarget: RangeTarget | null = null;
      let bestT = endDist;
      for (const rt of this.rangeTargets) {
        if (rt.downTimer > 0) continue;
        const hit = this.rayVsCylinder(origin, dir, { x: rt.mesh.position.x, y: 0, z: rt.z }, 0.38, 1.88, bestT);
        if (hit) {
          bestT = hit.distance;
          bestTarget = rt;
          const zone = classifyHitZone(hit.point.y, 0, 1.88);
          const distDmg = computeWeaponDamageAtDistance(def, stats, hit.distance);
          const dmg = Math.round(distDmg * getHitZoneMultiplier(zone, def.headshotMultiplier, def.upperTorsoMultiplier, def.lowerTorsoMultiplier, def.limbMultiplier));
          if (rangeMode) {
            rangeMode.recordHit(dmg, zone, hit.distance, rt.hp - dmg <= 0);
          }
          rt.hp -= dmg;
          this.lastHitmarker = { type: zone === 'head' ? 'headshot' : rt.hp <= 0 ? 'kill' : 'hit', timestamp: performance.now() };
          this.sound.playHitmarker(zone === 'head' ? 'headshot' : rt.hp <= 0 ? 'kill' : 'hit');
          this.particles.spawnImpact(hit.point, { x: -dir.x, y: 0.4, z: -dir.z }, 'spark', 6);
          if (rt.hp <= 0) {
            rt.downTimer = 2.6;
            rt.mesh.rotation.x = -Math.PI * 0.46;
            this.pushPopup(`TARGET DOWN (${rt.distanceLabel})`, 100, 'amber');
          }
          this.particles.spawnTracer(muzzlePos, hit.point, false);
          return;
        }
      }
      if (bestTarget) return;
    }

    // Check actor hits
    let bestActor: CombatActor | null = null;
    let bestActorDist = endDist;
    let bestPoint: Vec3 | null = null;
    let bestZone: HitZone = 'upper_torso';

    for (const target of this.actors) {
      if (!target.alive || target.id === shooter.id || target.faction === shooter.faction) continue;
      const th = getStanceHeight(target.stance);
      const rad = target.isInfected && target.infectedType === 'brute' ? 0.56 : 0.44;
      const hit = this.rayVsCylinder(origin, dir, target.pos, rad, th, bestActorDist);
      if (hit) {
        bestActorDist = hit.distance;
        bestActor = target;
        bestPoint = hit.point;
        bestZone = classifyHitZone(hit.point.y, target.pos.y, th);
      }
    }

    if (bestActor && bestPoint) {
      const baseDmg = computeWeaponDamageAtDistance(def, stats, bestActorDist);
      const zoneMult = getHitZoneMultiplier(
        bestZone,
        def.headshotMultiplier,
        def.upperTorsoMultiplier,
        def.lowerTorsoMultiplier,
        def.limbMultiplier
      );
      const wbMult = wallbangApplied ? stats.wallbangMultiplier : 1.0;
      const dmg = Math.round(baseDmg * zoneMult * wbMult);
      if (shooter.isPlayer && this.matchConfig.mode !== 'RANGE') {
        const ws = this.matchWeaponStatsDelta[shooter.weaponId] ?? { shots: 0, hits: 0, headshots: 0 };
        ws.hits = Math.min(ws.shots, ws.hits + 1);
        if (bestZone === 'head') {
          ws.headshots = Math.min(ws.hits, ws.headshots + 1);
        }
        this.matchWeaponStatsDelta[shooter.weaponId] = ws;
      }
      const killed = this.applyDamage(bestActor, dmg, shooter, def.code, bestZone === 'head', wallbangApplied, false, false);
      if (emitTracer) this.particles.spawnTracer(muzzlePos, bestPoint, !shooter.isPlayer);
      const armoredHit = bestZone !== 'head' && bestActor.armor > 0 && bestZone === 'upper_torso';
      this.particles.spawnImpact(
        bestPoint,
        { x: -shotDir.x, y: 0.28, z: -shotDir.z },
        armoredHit ? 'armor' : 'blood',
        bestZone === 'head' ? 7 : 5
      );
      this.killcamBuffer.recordShot({
        t: this.matchElapsed,
        ox: muzzlePos.x,
        oy: muzzlePos.y,
        oz: muzzlePos.z,
        tx: bestPoint.x,
        ty: bestPoint.y,
        tz: bestPoint.z,
        shooterId: shooter.id,
        hitZone: bestZone,
        killed,
      });
      return;
    }

    const endPos = worldHit
      ? worldHit.point
      : { x: origin.x + shotDir.x * maxDist, y: origin.y + shotDir.y * maxDist, z: origin.z + shotDir.z * maxDist };

    if (!shooter.isPlayer && this.player?.alive) {
      const segX = endPos.x - origin.x;
      const segY = endPos.y - origin.y;
      const segZ = endPos.z - origin.z;
      const segLenSq = segX * segX + segY * segY + segZ * segZ;
      if (segLenSq > 0.5) {
        const t = THREE.MathUtils.clamp(
          ((this.camera.position.x - origin.x) * segX +
            (this.camera.position.y - origin.y) * segY +
            (this.camera.position.z - origin.z) * segZ) /
            segLenSq,
          0,
          1
        );
        const cx = origin.x + segX * t;
        const cy = origin.y + segY * t;
        const cz = origin.z + segZ * t;
        const passDist = Math.hypot(cx - this.camera.position.x, cy - this.camera.position.y, cz - this.camera.position.z);
        if (passDist < 3.8 && passDist > 0.2) {
          this.suppressionLevel = addNearMissSuppression(this.suppressionLevel, passDist, stats.damage);
        }
        if (passDist < 2.4 && passDist > 0.25) {
          this.sound.playBulletWhiz(1 - passDist / 2.4, { x: cx, y: cy, z: cz });
          this.sound.playSupersonicCrack(Math.max(-1, Math.min(1, (cx - this.camera.position.x) * 0.5)));
        }
      }
    }

    if (emitTracer) this.particles.spawnTracer(muzzlePos, endPos, !shooter.isPlayer);
    if (worldHit && !damagedDestructible) {
      const mat = worldHit.aabb.material;
      this.particles.spawnImpact(
        worldHit.point,
        worldHit.normal,
        mat === 'glass' ? 'glass' : mat === 'wood' ? 'wood' : mat === 'metal' ? 'spark' : 'concrete',
        mat === 'metal' ? 6 : 4
      );
    }
    const finalShotEvt: KillcamShotEvent = {
      t: this.matchElapsed,
      ox: muzzlePos.x,
      oy: muzzlePos.y,
      oz: muzzlePos.z,
      tx: endPos.x,
      ty: endPos.y,
      tz: endPos.z,
      shooterId: shooter.id,
    };
    this.killcamBuffer.recordShot(finalShotEvt);
    if (this.recentReplayShots.length < 24) this.recentReplayShots.push(finalShotEvt);
  }

  private rayVsCylinder(
    origin: Vec3,
    dir: Vec3,
    base: Vec3,
    radius: number,
    height: number,
    maxDist: number
  ): { distance: number; point: Vec3 } | null {
    const ox = origin.x - base.x;
    const oz = origin.z - base.z;
    const a = dir.x * dir.x + dir.z * dir.z;
    if (a < 1e-6) return null;
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    const t = (-b - sq) / (2 * a);
    if (t < 0.05 || t > maxDist) return null;
    const hy = origin.y + dir.y * t;
    if (hy < base.y || hy > base.y + height) return null;
    return {
      distance: t,
      point: { x: origin.x + dir.x * t, y: hy, z: origin.z + dir.z * t },
    };
  }

  private damageDestructible(dest: DestructibleState, dmg: number): void {
    if (dest.broken) return;
    const prevStage = computeGlassCrackStage(dest.hp, dest.maxHp);
    dest.hp -= dmg;
    const nextStage = computeGlassCrackStage(dest.hp, dest.maxHp);
    if (dest.kind === 'glass' && nextStage > prevStage && nextStage < 3) {
      this.sound.playGlassCreak();
      const crackTex = this.textures.getGlassCrackTexture(nextStage);
      dest.mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (m && 'map' in m && !m.userData?.shared) {
            m.map = crackTex;
            m.needsUpdate = true;
          }
        }
      });
    }
    if (dest.hp <= 0) {
      dest.broken = true;
      dest.aabb.active = false;
      dest.mesh.visible = false;
      const center = { x: dest.x, y: dest.y + dest.h * 0.5, z: dest.z };
      if (dest.kind === 'glass') {
        this.sound.playGlassShatter();
        this.particles.clearDecalsInBox(
          dest.aabb.minX,
          dest.aabb.maxX,
          dest.aabb.minY,
          dest.aabb.maxY,
          dest.aabb.minZ,
          dest.aabb.maxZ
        );
        this.particles.spawnImpact(center, { x: 0, y: 1, z: 0 }, 'glass', 14, false);
      } else if (dest.kind === 'crate') {
        this.particles.spawnImpact(center, { x: 0, y: 1, z: 0 }, 'wood', 14);
      } else if (dest.kind === 'conduit') {
        this.sound.playExplosion(0.6, center);
        this.particles.spawnExplosion(center, 3.2, false);
        this.particles.spawnSmokeCloud(center, 7);
      } else {
        this.particles.spawnImpact(center, { x: 0, y: 1, z: 0 }, 'concrete', 12);
      }
    }
  }

  private applyDamage(
    victim: CombatActor,
    amount: number,
    attacker: CombatActor | null,
    weaponCode: string,
    isHeadshot: boolean,
    isWallbang: boolean,
    isMelee: boolean,
    isStreak: boolean
  ): boolean {
    if (!victim.alive) return false;
    let hpLoss = amount;
    if (!isMelee && victim.armor > 0) {
      const prevArmor = victim.armor;
      const resolved = resolveShotDamage({
        baseDamage: amount,
        distanceM: 0,
        dropStartM: 100,
        dropEndM: 200,
        minDamageRatio: 1,
        hitZone: isHeadshot ? 'head' : 'upper_torso',
        headshotMult: 1,
        upperTorsoMult: 1,
        lowerTorsoMult: 1,
        limbMult: 1,
        armorMultiplier: 1.0,
        targetArmor: victim.armor,
      });
      victim.armor = Math.max(0, victim.armor - resolved.armorDamage);
      hpLoss = resolved.hpDamage;
      if (victim.isPlayer || attacker?.isPlayer) {
        this.sound.playArmorCrack(prevArmor > 0 && victim.armor <= 0);
      }
    }
    victim.hp -= hpLoss;
    victim.lastHitTime = this.matchElapsed;
    if (attacker) {
      victim.lastAttackerId = attacker.id;
      const log = this.damageLogs.get(victim.id) ?? [];
      log.push({ attackerId: attacker.id, damage: hpLoss, timestamp: this.matchElapsed });
      if (log.length > 16) log.shift();
      this.damageLogs.set(victim.id, log);
    }
    victim.hitFlinch = Math.min(1, isHeadshot ? 1.0 : 0.65);
    if (victim.rig) victim.rig.hitFlashTimer = 0.08;

    if (victim.isPlayer && attacker) {
      const toAx = attacker.pos.x - victim.pos.x;
      const toAz = attacker.pos.z - victim.pos.z;
      const ang = Math.atan2(-toAx, -toAz);
      let rel = ang - victim.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      this.damageIndicators.push({
        id: this.nextEventId++,
        angleRad: rel,
        intensity: Math.min(1, amount / 35),
        timestamp: performance.now(),
      });
      this.cameraRig.addShake(Math.min(0.32, amount * 0.008));
    }

    if (attacker?.isPlayer) {
      const killedNow = victim.hp <= 0;
      const hmType = isHeadshot ? 'headshot' : killedNow ? 'kill' : 'hit';
      this.lastHitmarker = { type: hmType, timestamp: performance.now() };
      this.sound.playHitmarker(hmType);
      if (this.matchConfig.mode === 'SURVIVAL' && !killedNow && this.modeController instanceof SurvivalMode) {
        this.credits = this.modeController.awardHitCredits();
      }
    }

    if (victim.hp > 0) return false;

    // Elimination!
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.streakPoints = 0;
    victim.koTimer = 1.6;
    victim.respawnTimer = 3.6;

    // Create impulse-driven articulated ragdoll state oriented by killing shot
    if (!victim.isPlayer && victim.rig) {
      const impDir: Vec3 = attacker
        ? { x: victim.pos.x - attacker.pos.x, y: 0.25, z: victim.pos.z - attacker.pos.z }
        : { x: 0, y: 0.4, z: 1 };
      this.ragdolls.set(victim.id, createRagdollState(victim.pos, impDir, isMelee ? 6.4 : 5.0, isHeadshot));
    }

    // Attribute kill assists (+50 ASSIST)
    const vLog = this.damageLogs.get(victim.id);
    if (vLog && attacker) {
      const assisters = attributeKillAssists(vLog, attacker.id, this.matchElapsed, 8.0, 20);
      for (const aId of assisters) {
        const ally = this.actors.find((a) => a.id === aId);
        if (!ally) continue;
        ally.assists++;
        ally.score += 50;
        if (ally.isPlayer) {
          this.pushPopup('ASSIST', 50, 'cyan');
        }
      }
      this.damageLogs.delete(victim.id);
    }

    if (victim.isPlayer) {
      this.streaksReady = { recon_drone: false, auto_turret: false, orbital_strike: false };
      this.orbitalTargeting = false;
      this.grenadeCookTimer = -1;
    }

    if (attacker && attacker.id !== victim.id) {
      attacker.kills++;
      attacker.streak++;
      attacker.longestStreak = Math.max(attacker.longestStreak, attacker.streak);
      if (isHeadshot) attacker.headshots++;
      const pts = (isHeadshot ? 125 : 100) + (isWallbang ? 25 : 0);
      attacker.score += pts;
      attacker.streakPoints += isStreak ? 25 : pts;

      if (attacker.isPlayer) {
        this.hitstopTimer = isHeadshot ? 0.045 : 0.025;
        this.matchWeaponKillsDelta[attacker.weaponId] =
          (this.matchWeaponKillsDelta[attacker.weaponId] ?? 0) + 1;
        this.pushPopup(
          isHeadshot ? 'HEADSHOT ELIMINATION' : isMelee ? 'BLADE TAKEDOWN' : isWallbang ? 'PENETRATION KILL' : 'ELIMINATION',
          pts,
          isHeadshot ? 'cyan' : 'amber'
        );
        if (this.matchConfig.mode === 'SURVIVAL' && this.modeController instanceof SurvivalMode) {
          this.credits = this.modeController.getCredits();
        }
        // Check scorestreak thresholds
        for (const sId of ['recon_drone', 'auto_turret', 'orbital_strike'] as ScorestreakId[]) {
          if (!this.streaksReady[sId] && attacker.streakPoints >= SCORESTREAKS[sId].cost && attacker.streakPoints - (isStreak ? 25 : pts) < SCORESTREAKS[sId].cost) {
            this.streaksReady[sId] = true;
            this.sound.playUiCue('streak');
            this.pushPopup(`${SCORESTREAKS[sId].name} READY`, 0, 'cyan');
            this.announce(`${SCORESTREAKS[sId].name} ready.`);
          }
        }
      }

      this.squadDirector.recordDeath(victim.faction, victim.pos);
      this.replayRecorder.recordChapter({
        t: this.matchElapsed,
        killerName: attacker.name,
        victimName: victim.name,
        isHeadshot,
      });

      if (this.matchConfig.mode === 'SEARCH' && this.searchMode) {
        this.searchMode.onKill({
          killerFaction: attacker.faction,
          victimFaction: victim.faction,
          killerIsPlayer: attacker.isPlayer,
          isHeadshot,
          infectedType: victim.infectedType,
        });
      } else if (this.matchConfig.mode === 'GUNGAME' && this.gunGameMode) {
        const res = this.gunGameMode.recordKill(attacker.id, victim.id, isMelee);
        if (res.promoted && attacker.isPlayer) {
          const nextW = this.gunGameMode.getWeaponForTier(this.gunGameMode.getTier(attacker.id));
          this.primaryWeaponId = nextW;
          attacker.weaponId = nextW;
          const st = this.getPlayerWeaponStats('primary');
          attacker.ammo = st.magSize;
          attacker.reserveAmmo = st.magSize * 4;
          this.primaryAmmo = attacker.ammo;
          this.primaryReserve = attacker.reserveAmmo;
          this.rebuildViewmodel();
          this.pushPopup(
            this.gunGameMode.isMeleeFinisher(attacker.id) ? 'FINAL TIER: MELEE!' : `TIER UP: ${WEAPONS[nextW].code}`,
            150,
            'cyan'
          );
        } else if (res.promoted && !attacker.isPlayer) {
          attacker.weaponId = this.gunGameMode.getWeaponForTier(this.gunGameMode.getTier(attacker.id));
        }
        if (res.won) {
          this.beginFinalKillcam();
        }
      }

      if (this.modeController) {
        this.modeController.onKill({
          killerFaction: attacker.faction,
          victimFaction: victim.faction,
          killerIsPlayer: attacker.isPlayer,
          isHeadshot,
          infectedType: victim.infectedType,
        });
        if (this.modeController instanceof SurvivalMode) {
          this.credits = this.modeController.getCredits();
        }
      }
      if (this.matchConfig.mode === 'TDM') {
        if (attacker.faction === 'helio') this.scoreHelio++;
        else this.scoreBrine++;
      } else if (this.matchConfig.mode === 'KC' && this.modeController instanceof KillConfirmedMode) {
        const tag = this.modeController.spawnTag(victim.faction, {
          x: victim.pos.x,
          y: victim.pos.y + 0.65,
          z: victim.pos.z,
        });
        const tagColor = tag.victimFaction === 'helio' ? 0x22d3ee : 0xef4444;
        const mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.32, 0),
          new THREE.MeshStandardMaterial({
            color: tagColor,
            emissive: tagColor,
            emissiveIntensity: 0.9,
            metalness: 0.7,
            roughness: 0.25,
          })
        );
        mesh.position.set(tag.pos.x, tag.pos.y, tag.pos.z);
        this.dynamicGroup.add(mesh);
        this.dogTagMeshes.set(tag.id, mesh);
      }

      this.pushKillfeed({
        killerName: attacker.name,
        killerFaction: attacker.faction,
        victimName: victim.name,
        victimFaction: victim.faction,
        weaponCode,
        isHeadshot,
        isWallbang,
        isMelee,
        isStreak,
      });
    }

    // Trigger player rolling-buffer Killcam!
    if (victim.isPlayer && this.matchConfig.mode !== 'RANGE') {
      if (this.matchConfig.mode === 'SURVIVAL') {
        this.finalizeMatch();
      } else {
        this.startKillcam(attacker, weaponCode, isHeadshot, false);
      }
    }

    return true;
  }

  private startKillcam(
    killer: CombatActor | null,
    weaponCode: string,
    isHeadshot: boolean,
    isFinal: boolean
  ): void {
    const frames = this.killcamBuffer.getRecentFrames(isFinal ? 5.0 : 4.5);
    if (frames.length < 4 || !killer) {
      if (isFinal) this.finalizeMatch();
      else if (this.player) this.respawnActor(this.player);
      return;
    }
    const started = this.killcamDirector.start({
      frames,
      isFinal,
      killerId: killer.id,
      killerName: killer.name,
      killerFaction: killer.faction,
      weaponName: weaponCode,
      isHeadshot,
      playbackRate: isFinal ? 0.5 : 0.75,
    });
    if (!started) {
      if (isFinal) this.finalizeMatch();
      else if (this.player) this.respawnActor(this.player);
      return;
    }
    this.phase = isFinal ? 'final_killcam' : 'killcam';
    if (this.viewmodel) this.viewmodel.root.visible = false;
  }

  private beginFinalKillcam(): void {
    if (this.phase === 'final_killcam' || this.phase === 'ended') return;
    const latest = this.killfeed[0];
    const killer = this.actors.find((a) => a.name === latest?.killerName) ?? this.actors[0];
    this.startKillcam(killer, latest?.weaponCode ?? 'AR-41', Boolean(latest?.isHeadshot), true);
  }

  private stepKillcamPlayback(dt: number): void {
    const tick = this.killcamDirector.advance(dt);
    if (tick.done && this.killcamDirector.frames.length < 2) {
      if (this.phase === 'final_killcam') this.finalizeMatch();
      else this.finishKillcamAndRespawn();
      return;
    }
    const killcamT = tick.currentT;
    const sample = this.killcamBuffer.sampleAt(this.killcamDirector.frames, killcamT);
    if (!sample) return;

    const { frameA, frameB, alpha } = sample;
    for (const eA of frameA.entities) {
      const actor = this.actors.find((x) => x.id === eA.id);
      const eB = frameB.entities.find((x) => x.id === eA.id) ?? eA;
      const lx = THREE.MathUtils.lerp(eA.x, eB.x, alpha);
      const ly = THREE.MathUtils.lerp(eA.y, eB.y, alpha);
      const lz = THREE.MathUtils.lerp(eA.z, eB.z, alpha);
      const yaw = THREE.MathUtils.lerp(eA.yaw, eB.yaw, alpha);
      const pitch = THREE.MathUtils.lerp(eA.pitch, eB.pitch, alpha);

      if (actor?.rig) {
        actor.rig.root.visible = eA.alive && eA.id !== this.killcamDirector.killerId;
        actor.rig.root.position.set(lx, ly, lz);
        actor.rig.root.rotation.y = yaw;
      }

      if (eA.id === this.killcamDirector.killerId) {
        this.camera.position.set(lx, ly + getEyeOffset(eA.stance), lz);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(pitch, yaw, 0);
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
      }
    }

    // Spawn recorded tracers
    for (const f of this.killcamDirector.frames) {
      if (f.t <= killcamT && !this.killcamDirector.playedShots.has(f.t)) {
        this.killcamDirector.playedShots.add(f.t);
        for (const s of f.shots) {
          this.particles.spawnTracer({ x: s.ox, y: s.oy, z: s.oz }, { x: s.tx, y: s.ty, z: s.tz }, s.shooterId !== 'player', 0.25);
        }
      }
    }

    if (tick.done) {
      if (this.phase === 'final_killcam') this.finalizeMatch();
      else this.finishKillcamAndRespawn();
    }
  }

  private finishKillcamAndRespawn(): void {
    if (!this.player) return;
    this.phase = 'live';
    this.respawnActor(this.player);
    this.cameraRig.reset();
    if (this.viewmodel) this.viewmodel.root.visible = this.cameraMode !== 'TPP';
  }

  private respawnActor(actor: CombatActor): void {
    const enemyPositions = this.actors
      .filter((a) => a.alive && a.faction !== actor.faction)
      .map((a) => a.pos);
    const candidates = actor.faction === 'helio' ? this.currentMapDef.spawnsHelio : this.currentMapDef.spawnsBrine;
    const sp = chooseBestSpawn(candidates, enemyPositions, this.colliders);
    actor.pos = { x: sp.x, y: sp.y, z: sp.z };
    actor.vel = { x: 0, y: 0, z: 0 };
    actor.vy = 0;
    actor.hp = actor.maxHp;
    actor.alive = true;
    actor.stance = 'stand';
    actor.yaw = actor.faction === 'helio' ? 0 : Math.PI;
    actor.pitch = 0;
    actor.reloading = false;
    actor.flashedTimer = 0;
    actor.path = [];
    if (actor.isPlayer) {
      const pStats = this.getPlayerWeaponStats('primary');
      const sStats = this.getPlayerWeaponStats('secondary');
      this.primaryAmmo = pStats.magSize;
      this.primaryReserve = pStats.magSize * 4;
      this.secondaryAmmo = sStats.magSize;
      this.secondaryReserve = sStats.magSize * 4;
      actor.ammo = this.activeSlot === 'primary' ? this.primaryAmmo : this.secondaryAmmo;
      actor.reserveAmmo = this.activeSlot === 'primary' ? this.primaryReserve : this.secondaryReserve;
      this.grenadesLeft = 2;
      this.tacticalLeft = 1;
      if (actor.rig) actor.rig.root.visible = this.cameraMode === 'TPP';
    } else {
      actor.ammo = WEAPONS[actor.weaponId].baseStats.magSize;
      if (actor.rig) {
        actor.rig.root.visible = true;
        actor.rig.root.rotation.x = 0;
      }
    }
  }

  private finalizeMatch(): void {
    if (this.summarySent) return;
    this.summarySent = true;
    this.phase = 'ended';
    this.sound.stopStormBed();
    this.exitPointerLockSafe();
    document.body.dataset.state = 'gameover';

    const p = this.player!;
    const victory =
      this.matchConfig.mode === 'SURVIVAL'
        ? this.wave >= 5
        : this.scoreHelio >= this.scoreBrine;
    const scoreboard = this.buildScoreboard();
    const mvp = scoreboard[0] ?? {
      name: p.name,
      faction: p.faction,
      kills: p.kills,
      score: p.score,
    };

    const xpEarned =
      p.kills * 120 +
      p.headshots * 60 +
      p.captures * 150 +
      (this.matchConfig.mode === 'SURVIVAL' ? this.wave * 260 : 0) +
      (victory ? 550 : 250);

    const prevRank = this.careerRank;
    const prevXp = this.careerXp;
    const newXp = prevXp + xpEarned;
    const newRank = computeRankFromXp(newXp);

    // Check newly unlocked camos
    const newCamosUnlocked: string[] = [];
    for (const [wid, delta] of Object.entries(this.matchWeaponKillsDelta)) {
      const id = wid as WeaponId;
      const before = this.weaponKillsLookup[id] ?? 0;
      const after = before + (delta ?? 0);
      for (const camo of Object.values(CAMOS)) {
        if (!isCamoUnlocked(camo.id, before) && isCamoUnlocked(camo.id, after)) {
          newCamosUnlocked.push(`${WEAPONS[id].code} — ${camo.name}`);
        }
      }
    }

    const summary: MatchSummaryData = {
      victory,
      mode: this.matchConfig.mode,
      mapId: this.matchConfig.mapId,
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      playerKills: p.kills,
      playerDeaths: p.deaths,
      playerHeadshots: p.headshots,
      playerScore: p.score,
      playerLongestStreak: p.longestStreak,
      waveReached: this.matchConfig.mode === 'SURVIVAL' ? this.wave : 0,
      mvpName: mvp.name,
      mvpFaction: mvp.faction,
      mvpKills: mvp.kills,
      mvpScore: mvp.score,
      xpEarned,
      previousRank: prevRank,
      newRank,
      previousXp: prevXp,
      newXp,
      newCamosUnlocked,
      scoreboard,
    };
    this.lastMatchReplay = this.replayRecorder.buildReplay({
      mode: this.matchConfig.mode,
      mapId: this.matchConfig.mapId,
      durationSec: this.matchElapsed,
      playerKills: p.kills,
      playerDeaths: p.deaths,
      victory,
    });
    this.callbacks.onMatchEnd(summary, this.matchWeaponKillsDelta, this.matchWeaponStatsDelta);
  }

  private stepBot(bot: CombatActor, dt: number): void {
    const diff = BOT_DIFFICULTIES[this.matchConfig.difficulty];
    bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
    bot.aiCooldown = Math.max(0, bot.aiCooldown - dt);

    if (bot.reloading) {
      bot.reloadTimer -= dt;
      if (bot.reloadTimer <= 0) {
        bot.reloading = false;
        bot.ammo = WEAPONS[bot.weaponId].baseStats.magSize;
      }
    }

    // Acquire closest visible enemy (respects both solid LOS and active smoke clouds)
    let target: CombatActor | null = null;
    let bestDist = this.staticSurgeActive ? 28 : 42;
    for (const other of this.actors) {
      if (!other.alive || other.faction === bot.faction) continue;
      const d = Math.hypot(other.pos.x - bot.pos.x, other.pos.z - bot.pos.z);
      if (d < bestDist) {
        const eyeA = { x: bot.pos.x, y: bot.pos.y + 1.5, z: bot.pos.z };
        const eyeB = { x: other.pos.x, y: other.pos.y + 1.25, z: other.pos.z };
        if (hasLineOfSight(eyeA, eyeB, this.colliders) && !this.isSmokeOccluded(eyeA, eyeB)) {
          bestDist = d;
          target = other;
        }
      }
    }

    if (target) {
      if (bot.targetId !== target.id) {
        bot.targetId = target.id;
        bot.reactionTimer = diff.reactionSec;
      }
      bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);

      const dx = target.pos.x - bot.pos.x;
      const dz = target.pos.z - bot.pos.z;
      const distToTarget = Math.hypot(dx, dz) || 0.001;
      const desiredYaw = Math.atan2(-dx, -dz);
      let yawDiff = desiredYaw - bot.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      bot.yaw = dampBotYawToward(bot.yaw, desiredYaw, dt, this.matchConfig.difficulty);

      // Archetype-specific stance & engagement spacing
      const lowHpCrouch =
        bot.archetype === 'anchor' ? bot.hp < bot.maxHp * 0.55 : bot.hp < bot.maxHp * 0.35;
      bot.stance = bot.reloading || lowHpCrouch ? 'crouch' : 'stand';
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeDir = -bot.strafeDir;
        bot.strafeTimer = (bot.archetype === 'anchor' ? 1.5 : 0.9) + Math.random() * 1.4;
      }
      const strafeScale = bot.archetype === 'anchor' ? 0.45 : 1.0;
      let moveX = Math.cos(bot.yaw) * bot.strafeDir * diff.strafeSpeed * strafeScale;
      let moveZ = -Math.sin(bot.yaw) * bot.strafeDir * diff.strafeSpeed * strafeScale;

      const bb = bot.faction === 'helio' ? this.helioBlackboard : this.brineBlackboard;
      bb.reportEnemy(target.id, target.pos, this.matchElapsed);

      const dangerSources = [
        ...this.grenades
          .filter((g) => g.kind === 'frag')
          .map((g) => ({ kind: 'frag' as const, pos: g.pos, faction: g.faction, radius: 7 })),
        ...this.orbitalRods.map((r) => ({
          kind: 'orbital' as const,
          pos: r.target,
          faction: r.faction,
          radius: 10,
        })),
        ...this.turrets
          .filter((t) => t.faction !== bot.faction)
          .map((t) => ({ kind: 'turret' as const, pos: t.pos, faction: t.faction, radius: 8 })),
      ];

      const tactics = evaluateBotTactics({
        archetype: bot.archetype,
        pos: bot.pos,
        faction: bot.faction,
        hasActiveTarget: true,
        hpRatio: bot.hp / Math.max(1, bot.maxHp),
        reloading: bot.reloading,
        blackboard: bb,
        dangerSources,
        navNodes: this.currentMapDef.navNodes,
      });

      if (tactics.evadeDir) {
        moveX += tactics.evadeDir.x * diff.strafeSpeed * 1.4;
        moveZ += tactics.evadeDir.z * diff.strafeSpeed * 1.4;
      } else if (tactics.shouldRetreat) {
        moveX -= (dx / distToTarget) * diff.strafeSpeed * 0.9;
        moveZ -= (dz / distToTarget) * diff.strafeSpeed * 0.9;
      } else if (tactics.tactic === 'flank' && bot.archetype === 'rusher' && distToTarget > 9) {
        moveX += (dx / distToTarget) * diff.strafeSpeed * 0.85;
        moveZ += (dz / distToTarget) * diff.strafeSpeed * 0.85;
      } else if (bot.archetype === 'breacher' && distToTarget > 12) {
        moveX += (dx / distToTarget) * diff.strafeSpeed * 0.55;
        moveZ += (dz / distToTarget) * diff.strafeSpeed * 0.55;
      } else if (bot.archetype === 'marksman' && distToTarget < 14) {
        moveX -= (dx / distToTarget) * diff.strafeSpeed * 0.65;
        moveZ -= (dz / distToTarget) * diff.strafeSpeed * 0.65;
      }

      const hasActiveBotFrag = this.grenades.some((g) => g.ownerId === bot.id && g.kind === 'frag');
      const grenadeTarget = !hasActiveBotFrag
        ? shouldBotThrowGrenade({
            cooldownSec: bot.aiCooldown,
            knownEnemyPos: target.pos,
            botPos: bot.pos,
            alliesPositions: this.actors
              .filter((a) => a.alive && a.faction === bot.faction && a.id !== bot.id)
              .map((a) => a.pos),
            roll: Math.random() * 45,
          })
        : null;
      if (grenadeTarget) {
        const gMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        const start = { x: bot.pos.x, y: bot.pos.y + 1.4, z: bot.pos.z };
        gMesh.position.set(start.x, start.y, start.z);
        this.dynamicGroup.add(gMesh);
        this.grenades.push({
          id: this.nextEventId++,
          kind: 'frag',
          ownerId: bot.id,
          faction: bot.faction,
          pos: start,
          vel: { x: (dx / distToTarget) * 14, y: 5.5, z: (dz / distToTarget) * 14 },
          fuse: 2.2,
          bounces: 0,
          mesh: gMesh,
        });
      }

      const res = resolvePlayerPhysics(
        bot.pos,
        bot.vy,
        moveX * dt,
        moveZ * dt,
        0.38,
        getStanceHeight(bot.stance),
        dt,
        this.colliders,
        this.currentMapDef.bounds,
        this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
      );
      bot.pos = { x: res.x, y: res.y, z: res.z };
      bot.vy = res.vy;
      bot.burstBloom = Math.max(0, bot.burstBloom - dt * 1.8);

      if (
        bot.reactionTimer <= 0 &&
        bot.flashedTimer <= 0 &&
        !bot.reloading &&
        bot.fireCooldown <= 0 &&
        bot.aiCooldown <= 0 &&
        Math.abs(yawDiff) < 0.28
      ) {
        this.fireBotWeapon(bot, target, diff.spreadDeg + bot.burstBloom);
        bot.burstBloom = Math.min(6, bot.burstBloom + diff.recoilBloomPerShot);
        bot.aiBurstCount++;
        const maxB = diff.burstMin + Math.floor(Math.random() * (diff.burstMax - diff.burstMin + 1));
        if (bot.aiBurstCount >= maxB) {
          bot.aiBurstCount = 0;
          bot.aiCooldown = diff.burstCooldown;
        }
      }
    } else {
      bot.targetId = null;
      bot.stance = 'stand';
      // Navigate via A* waypoints
      bot.pathTimer -= dt;
      if (bot.path.length === 0 || bot.pathTimer <= 0) {
        bot.pathTimer = 3.5 + Math.random() * 2.5;
        this.assignBotGoal(bot);
      }

      if (bot.path.length > 0) {
        const node = bot.path[0];
        const dx = node.x - bot.pos.x;
        const dz = node.z - bot.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.8) {
          bot.path.shift();
        } else {
          const speed = bot.archetype === 'rusher' ? 5.6 : bot.archetype === 'marksman' ? 4.3 : 4.9;
          const desiredYaw = Math.atan2(-dx, -dz);
          let yd = desiredYaw - bot.yaw;
          while (yd > Math.PI) yd -= Math.PI * 2;
          while (yd < -Math.PI) yd += Math.PI * 2;
          bot.yaw += yd * Math.min(1, 6 * dt);
          const vx = (dx / dist) * speed;
          const vz = (dz / dist) * speed;
          const res = resolvePlayerPhysics(
            bot.pos,
            bot.vy,
            vx * dt,
            vz * dt,
            0.38,
            1.78,
            dt,
            this.colliders,
            this.currentMapDef.bounds,
            this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
          );
          bot.pos = { x: res.x, y: res.y, z: res.z };
          bot.vy = res.vy;
          const prevPhase = Math.floor(bot.gaitPhase / Math.PI);
          bot.gaitPhase += speed * dt * 1.45;
          if (
            this.player &&
            bot.faction !== this.player.faction &&
            Math.floor(bot.gaitPhase / Math.PI) !== prevPhase
          ) {
            const dPlayer = Math.hypot(bot.pos.x - this.player.pos.x, bot.pos.z - this.player.pos.z);
            if (dPlayer < 22) {
              const occ = computeAudioOcclusion(
                { x: this.player.pos.x, y: this.player.pos.y + 1.6, z: this.player.pos.z },
                { x: bot.pos.x, y: bot.pos.y + 0.4, z: bot.pos.z },
                this.colliders
              );
              this.sound.playFootstep('concrete', speed > 5.1, this.staticSurgeActive, bot.pos, occ);
            }
          }
        }
      }

      // Unstuck recovery
      bot.stuckTimer += dt;
      if (bot.stuckTimer > 1.8) {
        const moved = Math.hypot(bot.pos.x - bot.lastPosCheck.x, bot.pos.z - bot.lastPosCheck.z);
        if (moved < 0.7) {
          this.assignBotGoal(bot);
        }
        bot.lastPosCheck = { ...bot.pos };
        bot.stuckTimer = 0;
      }
    }
  }

  private assignBotGoal(bot: CombatActor): void {
    const nodes = this.currentMapDef.navNodes;
    if (nodes.length === 0) return;
    const start = findNearestNode(nodes, bot.pos);
    if (!start) return;

    const dirOverride = this.squadDirector.evaluateDirective(
      {
        id: bot.id,
        faction: bot.faction,
        alive: bot.alive,
        pos: bot.pos,
        suppression: 0,
        flashedSec: bot.flashedTimer,
        inSmoke: this.isSmokeOccluded(bot.pos, { x: bot.pos.x, y: bot.pos.y + 0.5, z: bot.pos.z }),
        hpRatio: bot.hp / Math.max(1, bot.maxHp),
      },
      nodes,
      this.matchElapsed
    );
    let goalPos: Vec3 | null = dirOverride.goalPos;
    if (!goalPos && this.matchConfig.mode === 'DOM') {
      const f = this.currentMapDef.domFlags[Math.floor(Math.random() * this.currentMapDef.domFlags.length)];
      goalPos = { x: f.x, y: f.y, z: f.z };
    } else if (!goalPos && this.matchConfig.mode === 'HP' && this.currentMapDef.hardpoints.length > 0) {
      const hp = this.currentMapDef.hardpoints[this.hpIndex % this.currentMapDef.hardpoints.length];
      goalPos = { x: hp.x, y: hp.y, z: hp.z };
    } else if (!goalPos && this.matchConfig.mode === 'SEARCH' && this.searchMode) {
      const site = this.searchMode.sites[Math.floor(Math.random() * this.searchMode.sites.length)];
      goalPos = { x: site.x, y: site.y, z: site.z };
    } else if (!goalPos && this.matchConfig.mode === 'SURVIVAL' && this.player) {
      goalPos = { x: this.player.pos.x + (Math.random() - 0.5) * 6, y: 0, z: this.player.pos.z + (Math.random() - 0.5) * 6 };
    }

    const goal = goalPos
      ? findNearestNode(nodes, goalPos)
      : nodes[Math.floor(Math.random() * nodes.length)];
    if (!goal) return;
    bot.path = computeAStarPath(nodes, start.id, goal.id);
  }

  private fireBotWeapon(bot: CombatActor, target: CombatActor, spreadDeg: number): void {
    const def = WEAPONS[bot.weaponId];
    if (bot.ammo <= 0) {
      bot.reloading = true;
      bot.reloadTimer = def.baseStats.reloadTimeSec;
      return;
    }
    bot.ammo--;
    bot.fireCooldown = Math.max(0.14, 60 / def.baseStats.fireRateRpm);
    bot.lastFireTime = this.matchElapsed;
    bot.lastShotPos = { ...bot.pos };

    const origin = { x: bot.pos.x, y: bot.pos.y + 1.48, z: bot.pos.z };
    const tgtPos = { x: target.pos.x, y: target.pos.y + 1.2, z: target.pos.z };
    _vecA.set(tgtPos.x - origin.x, tgtPos.y - origin.y, tgtPos.z - origin.z).normalize();
    const sRad = THREE.MathUtils.degToRad(spreadDeg);
    _vecA.x += (Math.random() - 0.5) * 2 * sRad;
    _vecA.y += (Math.random() - 0.5) * 2 * sRad;
    _vecA.z += (Math.random() - 0.5) * 2 * sRad;
    _vecA.normalize();
    const dir = _vecA;

    if (this.player) {
      const dToPlayer = Math.hypot(bot.pos.x - this.player.pos.x, bot.pos.z - this.player.pos.z);
      if (dToPlayer < 52) {
        const botEarPos = { x: bot.pos.x, y: bot.pos.y + 1.45, z: bot.pos.z };
        const occlusion = computeAudioOcclusion(
          { x: this.player.pos.x, y: this.player.pos.y + 1.6, z: this.player.pos.z },
          botEarPos,
          this.colliders
        );
        this.sound.playGunshot(
          def.weaponClass,
          false,
          this.isPositionIndoor(bot.pos),
          Math.max(0.08, 1 - dToPlayer / 52) * 0.65,
          botEarPos,
          occlusion
        );
      }
    }

    const scaledStats = {
      ...def.baseStats,
      damage: def.baseStats.damage * (this.matchConfig.difficulty === 'recruit' ? 0.52 : this.matchConfig.difficulty === 'regular' ? 0.68 : 0.85),
    };
    this.resolveBallisticShot(bot, origin, { x: dir.x, y: dir.y, z: dir.z }, origin, def, scaledStats);
  }

  private stepInfected(inf: CombatActor, dt: number): void {
    inf.meleeCooldown = Math.max(0, inf.meleeCooldown - dt);
    const targets = this.actors.filter((a) => a.alive && a.faction === 'helio');
    if (targets.length === 0) return;

    let closest = targets[0];
    let bestD = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.pos.x - inf.pos.x, t.pos.z - inf.pos.z);
      if (d < bestD) {
        bestD = d;
        closest = t;
      }
    }

    const dx = closest.pos.x - inf.pos.x;
    const dz = closest.pos.z - inf.pos.z;
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    inf.yaw = Math.atan2(-dx, -dz);
    const spd =
      inf.infectedType === 'crawler'
        ? 6.4
        : inf.infectedType === 'brute'
          ? 3.1
          : 4.5 + Math.min(2.2, this.wave * 0.25);

    const res = resolvePlayerPhysics(
      inf.pos,
      inf.vy,
      (dx / dist) * spd * dt,
      (dz / dist) * spd * dt,
      0.42,
      inf.infectedType === 'crawler' ? 0.85 : 1.78,
      dt,
      this.colliders,
      this.currentMapDef.bounds,
      this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
    );
    inf.pos = { x: res.x, y: res.y, z: res.z };
    inf.vy = res.vy;
    inf.gaitPhase += spd * dt * 1.9;

    if (dist < 1.65 && inf.meleeCooldown <= 0) {
      inf.meleeCooldown = 1.05;
      const dmg = inf.infectedType === 'brute' ? 32 : inf.infectedType === 'crawler' ? 24 : 18;
      this.applyDamage(closest, dmg, inf, 'CLAW', false, false, true, false);
    }
  }

  private stepDomination(dt: number): void {
    const mode = this.modeController;
    if (!(mode instanceof DominationMode)) return;
    const prevOwners = { ...this.domOwners };
    const snap = mode.step(
      dt,
      this.actors.map((a) => ({
        id: a.id,
        faction: a.faction,
        x: a.pos.x,
        z: a.pos.z,
        alive: a.alive,
        isPlayer: a.isPlayer,
      }))
    );
    this.scoreHelio = snap.scoreHelio;
    this.scoreBrine = snap.scoreBrine;
    for (const obj of snap.objectives) {
      const id = obj.id as 'A' | 'B' | 'C';
      this.domOwners[id] = obj.owner;
      this.domProgress[id] = obj.progress;
      if (prevOwners[id] !== obj.owner && obj.owner === 'helio') {
        if (this.player && Math.hypot(this.player.pos.x - obj.x, this.player.pos.z - obj.z) <= 4.5) {
          this.player.captures++;
          this.player.score += 200;
          this.player.streakPoints += 150;
          this.pushPopup(`FLAG ${id} SECURED`, 200, 'cyan');
        }
        this.announce(`Flag ${id} secured.`);
      } else if (prevOwners[id] !== obj.owner && obj.owner === 'brine') {
        this.announce(`Enemy captured Flag ${id}.`);
      }
    }
  }

  private stepHardpoint(dt: number): void {
    const mode = this.modeController;
    if (!(mode instanceof HardpointMode)) return;
    const prevIndex = this.hpIndex;
    const snap = mode.step(
      dt,
      this.actors.map((a) => ({
        id: a.id,
        faction: a.faction,
        x: a.pos.x,
        z: a.pos.z,
        alive: a.alive,
        isPlayer: a.isPlayer,
      }))
    );
    this.scoreHelio = snap.scoreHelio;
    this.scoreBrine = snap.scoreBrine;
    const activeIdx = snap.objectives.findIndex((o) => o.active);
    if (activeIdx >= 0) {
      this.hpIndex = activeIdx;
      this.hpTimer = snap.objectives[activeIdx].timeRemaining ?? this.hpTimer;
      if (activeIdx !== prevIndex) {
        const hp = snap.objectives[activeIdx];
        if (this.hardpointRing) this.hardpointRing.position.set(hp.x, hp.y + 0.06, hp.z);
        this.announce(`Hardpoint relocated to ${hp.label}.`);
      }
    }
  }

  private stepKillConfirmed(dt: number): void {
    const mode = this.modeController;
    if (!(mode instanceof KillConfirmedMode)) return;
    const snap = mode.step(dt);
    this.scoreHelio = snap.scoreHelio;
    this.scoreBrine = snap.scoreBrine;

    const tags = mode.getTags();
    const aliveIds = new Set<number>();
    for (const tag of tags) {
      aliveIds.add(tag.id);
      const mesh = this.dogTagMeshes.get(tag.id);
      if (mesh) {
        mesh.rotation.y += dt * 2.8;
        mesh.position.y = tag.pos.y + Math.sin(this.matchElapsed * 3.5 + tag.id) * 0.14;
      }
      // Check actor pickup
      for (const a of this.actors) {
        if (!a.alive || a.isInfected) continue;
        if (Math.hypot(a.pos.x - tag.pos.x, a.pos.z - tag.pos.z) <= 1.75) {
          const outcome = mode.collectTag(tag.id, a.faction, a.isPlayer);
          if (outcome === 'confirm') {
            a.score += 75;
            a.streakPoints += 50;
            if (a.isPlayer) {
              this.tagsConfirmed++;
              this.pushPopup('KILL CONFIRMED', 75, 'cyan');
              this.sound.playUiCue('confirm');
            }
          } else if (outcome === 'deny') {
            a.score += 50;
            if (a.isPlayer) {
              this.tagsDenied++;
              this.pushPopup('KILL DENIED', 50, 'amber');
              this.sound.playUiCue('hover');
            }
          }
          break;
        }
      }
    }

    for (const [id, mesh] of this.dogTagMeshes.entries()) {
      if (!aliveIds.has(id) || !mode.getTags().some((t) => t.id === id)) {
        this.dynamicGroup.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.dogTagMeshes.delete(id);
      }
    }
  }

  private stepSurvival(dt: number): void {
    const aliveInf = this.actors.filter((a) => a.isInfected && a.alive).length;
    if (this.waveIntermission > 0) {
      this.waveIntermission -= dt;
      if (this.waveIntermission <= 0) {
        if (this.modeController instanceof SurvivalMode) {
          this.wave = this.modeController.advanceWave();
          this.credits = this.modeController.getCredits();
          this.outageWave = isOutageWave(this.wave);
          if (this.outageWave && !this.staticSurgeActive) {
            this.triggerStaticSurge();
            this.announce(`Wave ${this.wave} — Power outage storm incoming.`);
          } else {
            this.announce(`Wave ${this.wave} incoming.`);
          }
        } else {
          this.wave++;
          this.announce(`Wave ${this.wave} incoming.`);
        }
        this.waveSpawnRemaining = 5 + this.wave * 3;
        this.waveSpawnTimer = 0.5;
        this.pushPopup(`WAVE ${this.wave}`, 250, this.outageWave ? 'cyan' : 'amber');
      }
      return;
    }
    if (this.waveSpawnRemaining > 0) {
      this.waveSpawnTimer -= dt;
      if (this.waveSpawnTimer <= 0 && aliveInf < 12) {
        this.spawnInfected();
        this.waveSpawnRemaining--;
        this.waveSpawnTimer = Math.max(0.6, 2.0 - this.wave * 0.14);
      }
    } else if (aliveInf === 0) {
      this.waveIntermission = 7.0;
      this.pushPopup(`WAVE ${this.wave} CLEARED`, 500, 'cyan');
      this.announce('Wave cleared. Resupply now.');
    }
  }

  private stepRangeTargets(dt: number): void {
    this.rangeDrillController.step(dt);
    if (this.modeController instanceof RangeMode) {
      const rangeMode = this.modeController;
      rangeMode.step(dt);
      if (rangeMode.getDrillId() === 'tracking' && this.player && !rangeMode.isDrillFinished()) {
        const tgt = this.rangeDrillController.getPrimaryCenter();
        if (tgt) {
          _raycaster.setFromCamera(_ndcCenter, this.camera);
          const toTgt = _vecA.subVectors(tgt, _raycaster.ray.origin);
          const dist = toTgt.length();
          toTgt.normalize();
          const onTarget = toTgt.dot(_raycaster.ray.direction) > Math.cos(Math.atan2(0.85, Math.max(4, dist)));
          rangeMode.recordTrackingFrame(dt, onTarget);
        }
      }
      if (rangeMode.isDrillFinished() && !this.rangeDrillCompletionReported && rangeMode.getDrillId() !== 'free') {
        this.rangeDrillCompletionReported = true;
        const st = rangeMode.getStats();
        const drillId = rangeMode.getDrillId() as Exclude<RangeDrillId, 'free'>;
        this.callbacks.onRangeDrillComplete?.({
          drillId,
          score: st.drillScore ?? 0,
          accuracyPct: st.drillAccuracyPct ?? 0,
          dateIso: new Date().toISOString().slice(0, 10),
        });
        this.sound.playUiCue('streak');
        this.announce('Drill complete.');
      }
    }
    for (const rt of this.rangeTargets) {
      if (rt.downTimer > 0) {
        rt.downTimer -= dt;
        if (rt.downTimer <= 0) {
          rt.hp = rt.maxHp;
          rt.mesh.rotation.x = 0;
        }
        continue;
      }
      if (rt.speed > 0) {
        rt.phase += dt * rt.speed;
        rt.mesh.position.x = rt.baseX + Math.sin(rt.phase) * rt.amp;
      }
    }
  }

  private stepGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      const tick = stepGrenadeKinematics(g, dt, this.currentMapDef.bounds, 0.12);
      g.mesh.position.set(g.pos.x, g.pos.y, g.pos.z);

      if (tick.detonate) {
        this.detonateGrenade(g);
        this.dynamicGroup.remove(g.mesh);
        this.grenades.splice(i, 1);
      }
    }
  }

  private isSmokeOccluded(a: Vec3, b: Vec3): boolean {
    if (this.smokeZones.length === 0) return false;
    return isSegmentSmokeOccluded(a, b, this.smokeZones);
  }

  private detonateGrenade(g: ThrownGrenade): void {
    const owner = this.actors.find((a) => a.id === g.ownerId) ?? null;
    if (g.kind === 'smoke') {
      this.particles.spawnSmokeCloud(g.pos, 14);
      this.smokeZones.push({ x: g.pos.x, y: g.pos.y + 1.4, z: g.pos.z, radius: 4.8, remaining: 11.0 });
      return;
    }
    const occlusion = this.player
      ? computeAudioOcclusion(
          { x: this.player.pos.x, y: this.player.pos.y + 1.6, z: this.player.pos.z },
          g.pos,
          this.colliders
        )
      : undefined;
    if (g.kind === 'flash') {
      const distP = this.player ? Math.hypot(this.player.pos.x - g.pos.x, this.player.pos.z - g.pos.z) : 10;
      this.sound.playExplosion(0.45, g.pos, occlusion);
      if (distP < 12) {
        const conc = (1 - distP / 12) * 0.9;
        this.sound.triggerConcussion(conc);
        this.concussionAlpha = Math.max(this.concussionAlpha, conc);
      }
      this.particles.spawnImpact(g.pos, { x: 0, y: 1, z: 0 }, 'spark', 12);
      for (const a of this.actors) {
        if (!a.alive) continue;
        const d = Math.hypot(a.pos.x - g.pos.x, a.pos.z - g.pos.z);
        if (d < 10) {
          a.flashedTimer = Math.max(a.flashedTimer, (1 - d / 10) * 3.0);
        }
      }
      return;
    }
    const distP = this.player ? Math.hypot(this.player.pos.x - g.pos.x, this.player.pos.z - g.pos.z) : 10;
    this.sound.playExplosion(Math.max(0.25, 1 - distP / 45), g.pos, occlusion);
    this.particles.spawnExplosion(g.pos, 6);
    this.lightPool.spawnPulse(g.pos, 0xff9f43, 6.5, 18, 0.36);
    if (this.player && distP < 18) {
      this.cameraRig.addShake(Math.max(0.15, (1 - distP / 18) * 0.7));
      if (distP < 12) {
        const conc = (1 - distP / 12) * 0.85;
        this.sound.triggerConcussion(conc);
        this.sound.playBlastTinnitus(conc * 0.85);
        this.concussionAlpha = Math.max(this.concussionAlpha, conc);
      }
    }

    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.faction === g.faction && !a.isPlayer) continue;
      const d = Math.hypot(a.pos.x - g.pos.x, a.pos.z - g.pos.z);
      let dmg = computeBlastFalloffDamage(d, 6.8, 145);
      if (dmg > 0) {
        if (a.isPlayer && this.hasPlayerPerk('reactive_weave')) dmg = Math.round(dmg * 0.55);
        this.applyDamage(a, dmg, owner, 'FRAG', false, false, false, false);
      }
    }
  }

  private stepTurrets(dt: number): void {
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i];
      t.life -= dt;
      t.fireCooldown -= dt;
      if (t.life <= 0 || t.hp <= 0) {
        this.dynamicGroup.remove(t.rig.root);
        this.turrets.splice(i, 1);
        continue;
      }

      const candidate = selectNearestTurretTarget(t.pos, t.faction, this.actors, 26);
      const best =
        candidate &&
        hasLineOfSight(
          { x: t.pos.x, y: t.pos.y + 1.1, z: t.pos.z },
          { x: candidate.pos.x, y: candidate.pos.y + 1.1, z: candidate.pos.z },
          this.colliders
        )
          ? this.actors.find((a) => a.id === candidate.id) ?? null
          : null;

      if (best) {
        const ang = Math.atan2(-(best.pos.x - t.pos.x), -(best.pos.z - t.pos.z));
        t.yaw = ang;
        t.rig.head.rotation.y = ang;
        if (t.fireCooldown <= 0) {
          t.fireCooldown = 0.22;
          t.rig.muzzlePoint.getWorldPosition(_vecA);
          const owner = this.actors.find((a) => a.id === t.ownerId) ?? null;
          this.particles.spawnTracer({ x: _vecA.x, y: _vecA.y, z: _vecA.z }, { x: best.pos.x, y: best.pos.y + 1.1, z: best.pos.z }, false, 0.1);
          this.sound.playGunshot('AR', false, false, 0.4, t.pos);
          this.applyDamage(best, 22, owner, 'TURRET', false, false, false, true);
        }
      } else {
        t.yaw += dt * 0.9;
        t.rig.head.rotation.y = t.yaw;
      }
    }
  }

  private stepOrbitalRods(dt: number): void {
    for (let i = this.orbitalRods.length - 1; i >= 0; i--) {
      const r = this.orbitalRods[i];
      const tick = stepOrbitalRodKinematics(r.y, r.delay, dt, 78);
      r.y = tick.y;
      r.delay = tick.delay;
      if (r.delay > 0) continue;
      r.mesh.position.set(r.target.x, r.y, r.target.z);
      if (tick.detonate) {
        this.sound.playExplosion(1.0, r.target);
        this.particles.spawnExplosion(r.target, 9.5);
        this.cameraRig.addShake(0.85);
        if (this.player && Math.hypot(this.player.pos.x - r.target.x, this.player.pos.z - r.target.z) < 22) {
          this.sound.triggerConcussion(0.9);
          this.concussionAlpha = Math.max(this.concussionAlpha, 0.78);
        }
        const owner = this.actors.find((a) => a.id === r.ownerId) ?? null;
        for (const a of this.actors) {
          if (!a.alive || a.faction === r.faction) continue;
          const d = Math.hypot(a.pos.x - r.target.x, a.pos.z - r.target.z);
          const dmg = computeBlastFalloffDamage(d, 10.5, 260);
          if (dmg > 0) {
            this.applyDamage(a, dmg, owner, 'ORBITAL', false, false, false, true);
          }
        }
        this.dynamicGroup.remove(r.mesh, r.ring);
        this.orbitalRods.splice(i, 1);
      }
    }
  }

  private animateAtmosphere(dt: number): void {
    this.dustPhase += dt;
    if (this.textures.skyUniforms) {
      this.textures.skyUniforms.uTime.value += dt;
    }
    if (this.textures.waterUniforms) {
      this.textures.waterUniforms.uTime.value += dt;
    }
    if (this.textures.puddleUniforms) {
      this.textures.puddleUniforms.uTime.value += dt;
      this.textures.puddleUniforms.uStormBlend.value = this.activeStormBlend;
    }
    this.textures.applyWetness(this.activeAtmoWetness);
    this.atmosphereRenderer.update(
      this.lightningFlash,
      this.activeBoltSeed,
      (this.currentMapDef.bounds.minX + this.currentMapDef.bounds.maxX) * 0.5,
      (this.currentMapDef.bounds.minZ + this.currentMapDef.bounds.maxZ) * 0.5
    );
    if (this.dustPoints && this.dustBaseY) {
      this.dustTickAccum += dt;
      if (!this.isSoftwareGl || this.dustTickAccum >= 0.18) {
        this.dustTickAccum = 0;
        const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < this.dustBaseY.length; i++) {
          posAttr.setY(i, this.dustBaseY[i] + Math.sin(this.dustPhase * 0.55 + i * 0.7) * 0.35);
        }
        posAttr.needsUpdate = true;
      }
      const mat = this.dustPoints.material as THREE.PointsMaterial;
      mat.opacity = this.staticSurgeActive ? 0.62 : 0.38;
    }
    if (this.rainLines && this.rainPositions) {
      const showRain = this.staticSurgeActive || this.activeRainDensity > 0.08;
      if (this.rainLines.visible !== showRain) {
        this.rainLines.visible = showRain;
      }
      if (showRain) {
        const attr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = this.rainPositions;
        const fall = dt * 26;
        for (let i = 0; i < arr.length; i += 6) {
          let y = arr[i + 1] - fall;
          if (y < 0.2) y = 18;
          arr[i + 1] = y;
          arr[i + 4] = y - 0.92;
        }
        const drawVerts = Math.floor(
          (arr.length / 3) * Math.min(1, Math.max(0.25, this.activeRainDensity)) *
            this.qualityGovernor.getSnapshot().rainDensityScale
        );
        this.rainLines.geometry.setDrawRange(0, Math.max(0, drawVerts - (drawVerts % 2)));
        attr.needsUpdate = true;
      }
    }
    for (let i = 0; i < this.exhaustFans.length; i++) {
      this.exhaustFans[i].rotation.z += dt * (2.6 + i * 0.5);
    }
    for (let i = 0; i < this.rotatingLandmarks.length; i++) {
      const lm = this.rotatingLandmarks[i];
      lm.obj.rotation[lm.axis] += dt * lm.speed;
    }
    for (const led of this.serverLedMeshes) {
      const on = Math.sin(this.dustPhase * 7 + led.phase) > -0.3;
      led.mat.color.setHex(on ? led.baseHex : 0x111827);
    }
  }

  private updateVisuals(dt: number): void {
    if (this.orbitalRing) this.orbitalRing.rotation.z += dt * 0.01;
    this.animateAtmosphere(dt);

    if (this.player) {
      const sp = this.currentMapDef.sunPos;
      this.sunLight.target.position.set(this.player.pos.x, 0, this.player.pos.z);
      this.sunLight.position.set(this.player.pos.x + sp.x * 0.72, sp.y, this.player.pos.z + sp.z * 0.72);
    }

    if (this.lastEnvSurge !== this.staticSurgeActive) {
      this.refreshEnvironment(this.currentMapDef, this.staticSurgeActive);
    }

    const targetFogHex = this.staticSurgeActive ? this.currentMapDef.surgeFogHex : this.currentMapDef.fogHex;
    const targetFogDensity = this.staticSurgeActive ? this.currentMapDef.surgeFogDensity : this.currentMapDef.fogDensity;
    const fog = this.scene.fog as THREE.FogExp2;
    if (fog) {
      _color.set(targetFogHex);
      fog.color.lerp(_color, dt * 2.2);
      fog.density = THREE.MathUtils.lerp(fog.density, targetFogDensity, dt * 2.2);
      (this.scene.background as THREE.Color)?.copy(fog.color);
    }
    const targetSun = this.staticSurgeActive ? this.currentMapDef.sunIntensity * 0.34 : this.currentMapDef.sunIntensity;
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, targetSun, dt * 3.5);

    for (const em of this.emergencyLights) {
      em.light.intensity = this.staticSurgeActive
        ? em.baseIntensity * (0.4 + 0.9 * Math.abs(Math.sin(this.matchElapsed * 6.5 + em.phase)))
        : em.baseIntensity * 0.55;
    }

    for (const fv of this.flagVisuals) {
      const owner = this.domOwners[fv.id];
      const hex = owner === 'helio' ? 0x22d3ee : owner === 'brine' ? 0xef4444 : owner === 'contested' ? 0xf59e0b : 0xe2e8f0;
      fv.ringMat.color.setHex(hex);
      fv.beamMat.color.setHex(hex);
    }

    // Drive live 3D barrel-tip emissive glow from barrelGlow
    if (this.viewmodel?.weaponRig?.barrelGlowMat) {
      const gMat = this.viewmodel.weaponRig.barrelGlowMat;
      if (this.barrelGlow > 0.02) {
        computeBarrelGlowColor(this.barrelGlow, this.barrelGlowColor);
        gMat.emissive.copy(this.barrelGlowColor);
        gMat.emissiveIntensity = this.barrelGlow * 2.2;
      } else {
        gMat.emissiveIntensity = 0;
      }
    }

    if (this.phase === 'live') {
      for (const a of this.actors) {
        if (a.isPlayer || !a.rig) continue;
        if (!a.alive) {
          a.rig.root.visible = a.koTimer > 0;
          const rag = this.ragdolls.get(a.id);
          if (rag) {
            const flY = sampleFloorHeight(
              rag.pos.x,
              rag.pos.z,
              rag.pos.y + 0.5,
              this.colliders,
              this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
            );
            stepRagdollState(rag, flY, dt);
            a.rig.root.position.set(rag.pos.x, rag.pos.y, rag.pos.z);
            a.rig.root.rotation.x = rag.rotX;
            a.rig.root.rotation.z = rag.rotZ;
          } else {
            a.rig.root.rotation.x = THREE.MathUtils.lerp(a.rig.root.rotation.x, -Math.PI * 0.45, dt * 10);
          }
          continue;
        }
        this.ragdolls.delete(a.id);
        a.rig.root.visible = true;
        a.rig.root.rotation.x = 0;
        a.rig.root.rotation.z = 0;
        const groundY = sampleFloorHeight(
          a.pos.x,
          a.pos.z,
          a.pos.y + 0.6,
          this.colliders,
          this.currentMapDef.hasWaterPit ? this.currentMapDef.waterPitBounds : undefined
        );
        const footOff = computeFootGroundOffset(a.pos.y, groundY, 0.35);
        a.rig.root.position.set(a.pos.x, a.pos.y + footOff, a.pos.z);
        a.rig.root.rotation.y = a.yaw;
        const swing = 0.55;
        const ikL = solveTwoBoneIK(0.76 + Math.sin(a.gaitPhase) * 0.14, 0.44, 0.44, 1);
        const ikR = solveTwoBoneIK(0.76 - Math.sin(a.gaitPhase) * 0.14, 0.44, 0.44, 1);
        a.rig.leftLeg.rotation.x = Math.sin(a.gaitPhase) * swing + ikL.hipAngleX * 0.18;
        a.rig.rightLeg.rotation.x = -Math.sin(a.gaitPhase) * swing + ikR.hipAngleX * 0.18;
        a.rig.hips.position.y = a.stance === 'crouch' ? 0.62 : 0.9;
        a.hitFlinch = Math.max(0, a.hitFlinch - dt * 6.5);
        const peekLean = a.targetId ? a.strafeDir * 0.14 : 0;
        const aimOff = computeUpperBodyAimOffset(a.pitch, peekLean);
        a.rig.torso.rotation.z = THREE.MathUtils.lerp(a.rig.torso.rotation.z, aimOff.spineYaw, dt * 8);
        a.rig.torso.rotation.x = aimOff.spinePitch - a.hitFlinch * 0.24;
        a.rig.head.rotation.x = aimOff.headPitch - a.hitFlinch * 0.34;
        a.rig.head.rotation.y = aimOff.headYaw;
        if (a.rig.hitFlashTimer > 0) {
          a.rig.hitFlashTimer -= dt;
          a.rig.armorMat.emissive.setHex(0xffffff);
          a.rig.armorMat.emissiveIntensity = 0.55;
        } else {
          a.rig.armorMat.emissiveIntensity = 0;
        }
      }
    }
  }

  private startReload(): void {
    const p = this.player;
    if (!p || !p.alive || p.reloading) return;
    const stats = this.getPlayerWeaponStats();
    const spec = beginTacticalReload(
      {
        magAmmo: p.ammo,
        chamberRound: this.chamberRound,
        reserveAmmo: p.reserveAmmo,
        magSize: stats.magSize,
      },
      stats.reloadTimeSec
    );
    if (!spec) return;
    p.reloading = true;
    p.reloadTimer = spec.durationSec;
    this.activeReloadDurationSec = spec.durationSec;
    this.activeReloadIsEmpty = spec.isEmptyReload;
    this.lastReloadStage = 'out';
    this.sound.playWeaponReloadStage(WEAPONS[p.weaponId].weaponClass, 'out');
  }

  private finishReload(): void {
    const p = this.player;
    if (!p) return;
    const stats = this.getPlayerWeaponStats();
    const next = finishTacticalReload(
      {
        magAmmo: p.ammo,
        chamberRound: this.chamberRound,
        reserveAmmo: p.reserveAmmo,
        magSize: stats.magSize,
      },
      this.activeReloadIsEmpty
    );
    p.ammo = next.magAmmo;
    p.reserveAmmo = next.reserveAmmo;
    this.chamberRound = next.chamberRound;
    p.reloading = false;
    this.lastReloadStage = 'none';
    if (this.activeSlot === 'primary') {
      this.primaryAmmo = p.ammo;
      this.primaryReserve = p.reserveAmmo;
    } else {
      this.secondaryAmmo = p.ammo;
      this.secondaryReserve = p.reserveAmmo;
    }
    this.sound.playWeaponReloadStage(WEAPONS[p.weaponId].weaponClass, 'in');
  }

  private swapWeaponSlot(slot: 'primary' | 'secondary'): void {
    const p = this.player;
    if (!p || this.activeSlot === slot) return;
    if (this.activeSlot === 'primary') {
      this.primaryAmmo = p.ammo;
      this.primaryReserve = p.reserveAmmo;
    } else {
      this.secondaryAmmo = p.ammo;
      this.secondaryReserve = p.reserveAmmo;
    }
    this.activeSlot = slot;
    p.weaponId = slot === 'primary' ? this.primaryWeaponId : this.matchConfig.loadout.secondaryWeapon;
    p.ammo = slot === 'primary' ? this.primaryAmmo : this.secondaryAmmo;
    p.reserveAmmo = slot === 'primary' ? this.primaryReserve : this.secondaryReserve;
    p.reloading = false;
    p.burstQueue = 0;
    this.viewmodelSwapTimer = this.hasPlayerPerk('rapid_rig') ? 0.22 : 0.34;
    this.rebuildViewmodel();
    this.sound.playReloadClick('bolt');
  }

  private performMelee(): void {
    const p = this.player;
    if (!p || !p.alive || this.viewmodelMeleeTimer > 0) return;
    this.viewmodelMeleeTimer = 0.32;
    this.sound.playReloadClick('bolt');
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    // Allow melee-breaching nearby sliding blast doors
    if (
      this.worldProps.tryMeleeBreachDoor(p.pos, (_pos, opening) => {
        this.sound.playBlastDoorSlide(opening);
        this.pushPopup('DOOR BREACHED', 25, 'amber');
      })
    ) {
      return;
    }
    for (const a of this.actors) {
      if (!a.alive || a.faction === p.faction) continue;
      const dx = a.pos.x - p.pos.x;
      const dz = a.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.8) {
        const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.01, d);
        if (dot > 0.35) {
          this.applyDamage(a, 145, p, 'BLADE', false, false, true, false);
          break;
        }
      }
    }
  }

  private releaseGrenade(): void {
    const p = this.player;
    if (!p || !p.alive || this.grenadesLeft <= 0) {
      this.grenadeCookTimer = -1;
      return;
    }
    this.grenadesLeft--;
    const fuseLeft = Math.max(0.4, 2.8 - Math.max(0, this.grenadeCookTimer));
    this.grenadeCookTimer = -1;
    this.spawnGrenade('frag', fuseLeft);
  }

  private throwTactical(): void {
    if (!this.player || !this.player.alive || this.tacticalLeft <= 0) return;
    this.tacticalLeft--;
    this.spawnGrenade(this.matchConfig.loadout.tactical === 'smoke' ? 'smoke' : 'flash', 1.4);
  }

  private spawnGrenade(kind: ThrownGrenade['kind'], fuse: number): void {
    const p = this.player!;
    const dir = _fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const color = kind === 'frag' ? 0xef4444 : kind === 'smoke' ? 0x94a3b8 : 0x22d3ee;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.4 })
    );
    const start = { x: p.pos.x + dir.x * 0.5, y: p.pos.y + getEyeOffset(p.stance) - 0.1, z: p.pos.z + dir.z * 0.5 };
    mesh.position.set(start.x, start.y, start.z);
    this.dynamicGroup.add(mesh);
    this.grenades.push({
      id: this.nextEventId++,
      kind,
      ownerId: p.id,
      faction: p.faction,
      pos: start,
      vel: { x: dir.x * 16, y: dir.y * 16 + 4.5, z: dir.z * 16 },
      fuse,
      bounces: 0,
      mesh,
    });
    this.sound.playReloadClick('out');
  }

  private tryInteractSurvival(): boolean {
    if (!this.player || !this.player.alive) return false;
    if (
      this.worldProps.tryInteractDoor(this.player.pos, (_pos, opening) => {
        this.sound.playBlastDoorSlide(opening);
      })
    ) {
      return true;
    }
    if (this.matchConfig.mode !== 'SURVIVAL') return false;
    const prompt = this.getSurvivalInteractPrompt();
    if (!prompt) return false;
    const survival = this.modeController instanceof SurvivalMode ? this.modeController : null;
    const spendCredits = (amt: number): boolean => {
      if (survival) {
        if (!survival.spendCredits(amt)) return false;
        this.credits = survival.getCredits();
        return true;
      }
      if (this.credits < amt) return false;
      this.credits -= amt;
      return true;
    };
    const p = this.player;
    for (const t of this.turrets) {
      if (t.hp < 100 && Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z) < 3.2) {
        if (!spendCredits(TURRET_REPAIR_COST)) return false;
        t.hp = 140;
        t.life = Math.max(t.life, 35);
        this.sound.playUiCue('confirm');
        this.pushPopup('TURRET REPAIRED', 0, 'cyan');
        return true;
      }
    }
    for (const wb of this.currentMapDef.wallBuys) {
      if (Math.hypot(p.pos.x - wb.x, p.pos.z - wb.z) < 3.0) {
        if (!spendCredits(wb.cost)) return false;
        this.primaryWeaponId = wb.weaponId;
        this.activeSlot = 'primary';
        p.weaponId = wb.weaponId;
        const st = this.getPlayerWeaponStats('primary');
        p.ammo = st.magSize;
        p.reserveAmmo = st.magSize * 5;
        this.primaryAmmo = p.ammo;
        this.primaryReserve = p.reserveAmmo;
        this.rebuildViewmodel();
        this.sound.playUiCue('confirm');
        this.pushPopup(`EQUIPPED ${wb.label}`, 0, 'amber');
        return true;
      }
    }

    const mc = this.currentMapDef.mysteryCratePos;
    if (mc && Math.hypot(p.pos.x - mc.x, p.pos.z - mc.z) < 3.0) {
      if (!spendCredits(950)) return false;
      const pick = PRIMARY_WEAPON_IDS[Math.floor(Math.random() * PRIMARY_WEAPON_IDS.length)];
      this.primaryWeaponId = pick;
      this.activeSlot = 'primary';
      p.weaponId = pick;
      const st = this.getPlayerWeaponStats('primary');
      p.ammo = st.magSize;
      p.reserveAmmo = st.magSize * 5;
      this.primaryAmmo = p.ammo;
      this.primaryReserve = p.reserveAmmo;
      this.rebuildViewmodel();
      this.sound.playUiCue('streak');
      this.pushPopup(`RELAY CRATE: ${WEAPONS[pick].name}`, 0, 'cyan');
      return true;
    }

    for (const pt of this.currentMapDef.perkTerminals) {
      if (Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) < 3.0 && !this.hasPlayerPerk(pt.perkId)) {
        if (!spendCredits(pt.cost)) return false;
        this.purchasedPerks.add(pt.perkId);
        this.sound.playUiCue('streak');
        this.pushPopup(`PERK ACTIVE: ${pt.label}`, 0, 'cyan');
        return true;
      }
    }
    return false;
  }

  private getSurvivalInteractPrompt(): GameHUDState['interactPrompt'] {
    if (!this.player || !this.player.alive) return null;
    const p = this.player;
    const doorPrompt = this.worldProps.getNearbyDoorPrompt(p.pos);
    if (doorPrompt) {
      return { label: doorPrompt.label, affordable: true };
    }
    if (this.matchConfig.mode === 'SEARCH' && this.searchMode) {
      if (this.searchMode.phase === 'live' && p.faction === this.searchMode.attackingFaction) {
        const site = this.searchMode.findNearbySite(p.pos);
        if (site) return { label: `[HOLD T] PLANT CHARGE · SITE ${site.id}`, affordable: true };
      } else if (this.searchMode.phase === 'planted' && p.faction !== this.searchMode.attackingFaction) {
        const site = this.searchMode.findNearbySite(p.pos);
        if (site && site.id === this.searchMode.bombPlantedSite) {
          return { label: `[HOLD T] DEFUSE CHARGE · SITE ${site.id}`, affordable: true };
        }
      }
    }
    if (this.matchConfig.mode !== 'SURVIVAL') return null;
    for (const t of this.turrets) {
      if (t.hp < 100 && Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z) < 3.2) {
        return {
          label: '[T] REPAIR TURRET',
          cost: TURRET_REPAIR_COST,
          affordable: this.credits >= TURRET_REPAIR_COST,
        };
      }
    }
    for (const wb of this.currentMapDef.wallBuys) {
      if (Math.hypot(p.pos.x - wb.x, p.pos.z - wb.z) < 3.0) {
        return { label: `[T] BUY ${wb.label}`, cost: wb.cost, affordable: this.credits >= wb.cost };
      }
    }
    const mc = this.currentMapDef.mysteryCratePos;
    if (mc && Math.hypot(p.pos.x - mc.x, p.pos.z - mc.z) < 3.0) {
      return { label: `[T] RELAY WEAPON CRATE`, cost: 950, affordable: this.credits >= 950 };
    }
    for (const pt of this.currentMapDef.perkTerminals) {
      if (Math.hypot(p.pos.x - pt.x, p.pos.z - pt.z) < 3.0 && !this.hasPlayerPerk(pt.perkId)) {
        return { label: `[T] ${pt.label}`, cost: pt.cost, affordable: this.credits >= pt.cost };
      }
    }
    return null;
  }

  public setRangeDrill(drillId: RangeDrillId): void {
    if (this.matchConfig.mode !== 'RANGE' || !(this.modeController instanceof RangeMode)) return;
    this.modeController.setDrill(drillId);
    this.rangeDrillCompletionReported = false;
    this.rangeDrillController.configureDrill(drillId);
    this.pushPopup(drillId === 'free' ? 'FREE RANGE' : `${drillId.toUpperCase()} DRILL START`, 0, 'cyan');
    this.emitHudSnapshot();
  }

  public resetRangeDrill(): void {
    if (this.matchConfig.mode !== 'RANGE' || !(this.modeController instanceof RangeMode)) return;
    const drillId = this.modeController.getDrillId();
    this.modeController.reset();
    this.rangeDrillCompletionReported = false;
    this.rangeDrillController.configureDrill(drillId);
    this.emitHudSnapshot();
  }

  public setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public addVirtualLook(dx: number, dy: number): void {
    if (!this.player || !this.player.alive || this.paused) return;
    const sens = this.settings.mouseSensitivity * 0.0032 * (this.adsProgress > 0.35 ? this.settings.adsSensitivityMult : 1);
    const inv = this.settings.invertY ? -1 : 1;
    this.player.yaw -= dx * sens;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sens * inv, -Math.PI * 0.46, Math.PI * 0.46);
  }

  public setVirtualAction(
    action: 'fire' | 'ads' | 'sprint' | 'jump' | 'crouch' | 'reload' | 'swap',
    active: boolean
  ): void {
    const p = this.player;
    if (action === 'fire') {
      this.virtualFire = active;
      if (active && p?.alive && WEAPONS[p.weaponId].isSemiAuto && p.fireCooldown <= 0 && !p.reloading) {
        this.firePlayerWeapon();
      }
    } else if (action === 'ads') {
      this.virtualAds = active;
    } else if (action === 'sprint') {
      this.virtualSprint = active;
    } else if (active && p?.alive) {
      if (action === 'jump' && Math.abs(p.vy) < 0.05 && canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)) {
        p.stance = 'stand';
        p.vy = 7.6;
      } else if (action === 'crouch') {
        p.stance = p.stance === 'crouch' ? 'stand' : 'crouch';
      } else if (action === 'reload') {
        this.startReload();
      } else if (action === 'swap') {
        this.swapWeaponSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
      }
    }
  }

  private dropOrbitalRod(): void {
    if (!this.orbitalTargeting || this.orbitalStrikesLeft <= 0 || !this.player) return;
    this.orbitalStrikesLeft--;
    const target = { x: this.dronePos.x, y: 0, z: this.dronePos.z };
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 7, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    mesh.position.set(target.x, 45, target.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.2, 32),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(target.x, 0.08, target.z);
    this.dynamicGroup.add(mesh, ring);
    this.orbitalRods.push({
      target,
      ownerId: this.player.id,
      faction: this.player.faction,
      y: 45,
      delay: 0.25,
      mesh,
      ring,
    });
    this.sound.playUiCue('confirm');
    if (this.orbitalStrikesLeft <= 0) {
      this.orbitalTargeting = false;
    }
  }

  private getBind(action: KeybindAction): string {
    return this.settings.keybinds?.[action] ?? DEFAULT_KEYBINDS[action];
  }

  private matchesAction(action: KeybindAction, code: string): boolean {
    const bound = this.getBind(action);
    if (code === bound) return true;
    if (action === 'sprint' && bound === 'ShiftLeft' && code === 'ShiftRight') return true;
    if (action === 'crouch' && bound === 'KeyC' && code === 'ControlLeft') return true;
    return false;
  }

  private isActionHeld(action: KeybindAction): boolean {
    const bound = this.getBind(action);
    if (this.keys.has(bound)) return true;
    if (action === 'moveForward' && bound === 'KeyW' && this.keys.has('ArrowUp')) return true;
    if (action === 'moveBackward' && bound === 'KeyS' && this.keys.has('ArrowDown')) return true;
    if (action === 'moveLeft' && bound === 'KeyA' && this.keys.has('ArrowLeft')) return true;
    if (action === 'moveRight' && bound === 'KeyD' && this.keys.has('ArrowRight')) return true;
    if (action === 'sprint' && bound === 'ShiftLeft' && this.keys.has('ShiftRight')) return true;
    if (action === 'crouch' && bound === 'KeyC' && this.keys.has('ControlLeft')) return true;
    return false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.appMode !== 'match') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === 'Escape') {
      if (this.modalOpen) return;
      if (this.orbitalTargeting) {
        this.orbitalTargeting = false;
        return;
      }
      this.setPaused(!this.paused);
      return;
    }
    if (this.paused) return;

    if (this.phase === 'killcam' || this.phase === 'final_killcam') {
      if (e.code === 'Space' || this.matchesAction('jump', e.code) || this.matchesAction('interact', e.code)) {
        this.skipKillcam();
      }
      return;
    }

    const wasHeld = this.keys.has(e.code);
    this.keys.add(e.code);
    const p = this.player;
    if (!p || !p.alive) return;

    if (!wasHeld) {
      if (this.matchesAction('sprint', e.code)) {
        if (this.inputBuffer.registerSprintTap(performance.now()) && this.tacSprintEnergy > 0.25) {
          this.tacSprinting = true;
        }
      } else if (this.matchesAction('reload', e.code)) {
        if (
          this.matchConfig.mode === 'RANGE' &&
          this.modeController instanceof RangeMode &&
          this.modeController.getDrillId() !== 'free' &&
          this.modeController.isDrillFinished()
        ) {
          this.resetRangeDrill();
        } else {
          this.startReload();
        }
      } else if (this.matchesAction('jump', e.code)) {
        const clearAbove = canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders);
        if (p.stance === 'slide') {
          if (clearAbove) {
            p.stance = 'stand';
            this.slideTimer = 0;
            p.vy = 7.8;
          }
        } else if (p.stance !== 'stand') {
          if (clearAbove) p.stance = 'stand';
        } else if (Math.abs(p.vy) < 0.05) {
          p.vy = 7.6;
        }
      } else if (this.matchesAction('crouch', e.code)) {
        const horiz = Math.hypot(p.vel.x, p.vel.z);
        if (this.isActionHeld('sprint') && horiz > 5.2 && this.slideTimer <= 0) {
          this.slideTimer = 0.55;
          const len = Math.max(0.01, horiz);
          this.slideDir = { x: p.vel.x / len, y: 0, z: p.vel.z / len };
          this.sound.playSlideScrape(this.lastCasingGround);
          this.sound.playClothRustle(0.08);
        } else {
          if (p.stance === 'crouch') {
            if (canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)) {
              p.stance = 'stand';
              this.sound.playClothRustle(0.035);
            }
          } else {
            p.stance = 'crouch';
            this.sound.playClothRustle(0.035);
          }
        }
      } else if (this.matchesAction('prone', e.code)) {
        if (p.stance === 'prone') {
          if (canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)) {
            p.stance = 'stand';
            this.sound.playClothRustle(0.055);
          }
        } else {
          p.stance = 'prone';
          this.sound.playClothRustle(0.055);
        }
      } else if (this.matchesAction('swapPrimary', e.code)) {
        this.swapWeaponSlot('primary');
      } else if (this.matchesAction('swapSecondary', e.code)) {
        this.swapWeaponSlot('secondary');
      } else if (this.matchesAction('toggleCamera', e.code)) {
        this.toggleCameraMode();
      } else if (this.matchesAction('toggleBodycam', e.code)) {
        this.cameraMode = this.cameraMode === 'BODYCAM' ? 'FPP' : 'BODYCAM';
        if (p.rig) p.rig.root.visible = false;
      } else if (this.matchesAction('swapShoulder', e.code)) {
        this.shoulderSide = this.shoulderSide === 1 ? -1 : 1;
      } else if (this.matchesAction('melee', e.code)) {
        this.performMelee();
      } else if (this.matchesAction('inspect', e.code)) {
        this.viewmodelInspectTimer = 2.2;
      } else if (this.matchesAction('grenade', e.code)) {
        if (this.grenadesLeft > 0) this.grenadeCookTimer = 0;
      } else if (this.matchesAction('tactical', e.code)) {
        this.throwTactical();
      } else if (this.matchesAction('streakRecon', e.code)) {
        this.triggerScorestreak('recon_drone');
      } else if (this.matchesAction('streakTurret', e.code)) {
        this.triggerScorestreak('auto_turret');
      } else if (this.matchesAction('streakOrbital', e.code)) {
        this.triggerScorestreak('orbital_strike');
      } else if (this.matchesAction('interact', e.code)) {
        this.tryInteractSurvival();
      } else if (e.code === 'KeyN') {
        this.toggleFireMode();
      } else if (e.code === 'KeyM') {
        const nextVol = this.settings.masterVolume > 0.05 ? 0 : 0.72;
        this.updateSettings({ ...this.settings, masterVolume: nextVol });
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (this.matchesAction('grenade', e.code) && this.grenadeCookTimer >= 0) {
      this.releaseGrenade();
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.appMode !== 'match' || this.paused) return;
    this.sound.unlock();
    if (!this.pointerLocked && !this.usingDragFallback) {
      this.requestPointerLockSafe();
    }
    if (e.button === 0) {
      if (this.orbitalTargeting) {
        this.dropOrbitalRod();
        return;
      }
      this.mouseDownLeft = true;
      this.lastDragPos = { x: e.clientX, y: e.clientY };
      if (this.player?.alive && this.phase === 'live') {
        const def = WEAPONS[this.player.weaponId];
        if ((def.isSemiAuto || this.fireMode === 'semi') && this.player.fireCooldown <= 0 && !this.player.reloading) {
          this.firePlayerWeapon();
        }
      }
    } else if (e.button === 2) {
      this.mouseDownRight = true;
      if (this.settings.toggleAds) {
        this.adsToggleState = !this.adsToggleState;
      }
    } else if (e.button === 1) {
      // Tactical ping
      _raycaster.setFromCamera(_ndcCenter, this.camera);
      const hit = raycastWorld(
        { x: _raycaster.ray.origin.x, y: _raycaster.ray.origin.y, z: _raycaster.ray.origin.z },
        { x: _raycaster.ray.direction.x, y: _raycaster.ray.direction.y, z: _raycaster.ray.direction.z },
        90,
        this.colliders
      );
      if (hit) {
        if (this.pingPos) this.dynamicGroup.remove(this.pingPos.mesh);
        const m = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.32, 0),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b })
        );
        m.position.set(hit.point.x, hit.point.y + 0.8, hit.point.z);
        this.dynamicGroup.add(m);
        this.pingPos = { pos: hit.point, timer: 8, mesh: m };
        this.sound.playUiCue('hover');
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.mouseDownLeft = false;
      this.lastDragPos = null;
    } else if (e.button === 2) {
      this.mouseDownRight = false;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (this.appMode !== 'match' || this.paused || !this.player || !this.player.alive) return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.usingDragFallback && (this.mouseDownLeft || this.mouseDownRight || e.buttons > 0)) {
      if (this.lastDragPos) {
        dx = e.clientX - this.lastDragPos.x;
        dy = e.clientY - this.lastDragPos.y;
      }
      this.lastDragPos = { x: e.clientX, y: e.clientY };
    } else {
      return;
    }

    const adsMult = THREE.MathUtils.lerp(1.0, this.settings.adsSensitivityMult, this.adsProgress);
    const sens = 0.0022 * this.settings.mouseSensitivity * adsMult;
    const inv = this.settings.invertY ? -1 : 1;

    this.player.yaw -= dx * sens;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - dy * sens * inv, -Math.PI * 0.46, Math.PI * 0.46);
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00055, -0.04, 0.04);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00055, -0.035, 0.035);
  }

  private handleWheel(): void {
    if (this.appMode !== 'match' || this.paused || !this.player?.alive) return;
    this.swapWeaponSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
  }

  private handlePointerLockChange(): void {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.usingDragFallback = false;
    }
    this.emitHudSnapshot();
  }

  private handleWindowBlur(): void {
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.lastDragPos = null;
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postProcessor?.setSize(w, h);
  }

  public toggleFireMode(): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const def = WEAPONS[p.weaponId];
    const allowed: FireMode[] =
      def.baseStats.fireModes && def.baseStats.fireModes.length > 0
        ? def.baseStats.fireModes
        : def.isSemiAuto
          ? ['semi']
          : def.baseStats.burstCount > 1
            ? ['burst', 'semi']
            : ['auto', 'semi'];
    const next = cycleFireMode(this.fireMode, allowed);
    if (next !== this.fireMode) {
      this.fireMode = next;
      this.sound.playReloadClick('bolt');
      this.pushPopup(`FIRE MODE: ${next.toUpperCase()}`, 0, 'cyan');
      this.emitHudSnapshot();
    }
  }

  public purchaseSearchItem(itemId: SearchShopItem['id']): boolean {
    if (!this.searchMode || !this.player) return false;
    const ok = this.searchMode.purchaseItem(itemId);
    if (!ok) return false;
    if (itemId === 'armor_plate') this.player.armor = Math.min(100, this.player.armor + 50);
    if (itemId === 'frag_pack') this.grenadesLeft += 1;
    if (itemId === 'tactical_pack') this.tacticalLeft += 1;
    this.sound.playUiCue('confirm');
    this.emitHudSnapshot();
    return true;
  }

  public issueSquadOrder(order: SquadOrderId): void {
    if (!this.player) return;
    const fwdX = -Math.sin(this.player.yaw);
    const fwdZ = -Math.cos(this.player.yaw);
    const targetPos =
      order === 'regroup'
        ? { ...this.player.pos }
        : {
            x: this.player.pos.x + fwdX * 14,
            y: this.player.pos.y,
            z: this.player.pos.z + fwdZ * 14,
          };
    this.squadDirector.issueOrder(this.player.faction, order, targetPos, this.matchElapsed);
    this.sound.playRadioChatter(this.matchElapsed + 1);
    for (const a of this.actors) {
      if (!a.isPlayer && a.alive && a.faction === this.player.faction) {
        this.assignBotGoal(a);
      }
    }
    this.emitHudSnapshot();
  }

  public getLastMatchReplay(): FullMatchReplay | null {
    return this.lastMatchReplay;
  }

  private buildScoreboard(): EntityScoreEntry[] {
    return buildSortedScoreboard(this.actors);
  }

  private projectWorldMarker(id: string, pos: Vec3, label: string, color: WorldMarkerHUD['color'], sublabel?: string): WorldMarkerHUD | null {
    if (!this.player) return null;
    _proj.set(pos.x, pos.y, pos.z);
    _proj.project(this.camera);
    return ndcToWorldMarker(id, _proj, pos, this.player.pos, label, color, sublabel);
  }

  private emitHudSnapshot(): void {
    const p = this.player;
    if (!p) return;
    const stats = this.getPlayerWeaponStats();
    const def = WEAPONS[p.weaponId];

    // Objectives & world markers
    const objectives: ObjectiveStateHUD[] = [];
    const worldMarkers: WorldMarkerHUD[] = [];
    const minimapBlips: MinimapBlip[] = [];

    if (this.matchConfig.mode === 'DOM') {
      for (const f of this.currentMapDef.domFlags) {
        const owner = this.domOwners[f.id];
        objectives.push({
          id: f.id,
          label: f.id,
          owner,
          progress: this.domProgress[f.id],
          x: f.x,
          y: f.y,
          z: f.z,
        });
        minimapBlips.push({ x: f.x, z: f.z, yaw: 0, kind: 'flag', label: f.id, owner });
        const m = this.projectWorldMarker(f.id, { x: f.x, y: f.y + 3.2, z: f.z }, f.id, owner === 'helio' ? 'cyan' : owner === 'brine' ? 'red' : owner === 'contested' ? 'amber' : 'white');
        if (m) worldMarkers.push(m);
      }
    } else if (this.matchConfig.mode === 'HP' && this.currentMapDef.hardpoints.length > 0) {
      const hp = this.currentMapDef.hardpoints[this.hpIndex];
      const nextHp = this.currentMapDef.hardpoints[(this.hpIndex + 1) % this.currentMapDef.hardpoints.length];
      objectives.push({
        id: hp.id,
        label: hp.label,
        owner: 'neutral',
        progress: this.hpTimer / 45,
        x: hp.x,
        y: hp.y,
        z: hp.z,
        active: true,
        timeRemaining: Math.ceil(this.hpTimer),
      });
      minimapBlips.push({ x: hp.x, z: hp.z, yaw: 0, kind: 'hardpoint', label: 'HP' });
      const m = this.projectWorldMarker('hp', { x: hp.x, y: hp.y + 2.4, z: hp.z }, 'HARDPOINT', 'amber', `${Math.ceil(this.hpTimer)}s`);
      if (m) worldMarkers.push(m);
      if (this.hpTimer <= 10) {
        const nm = this.projectWorldMarker('hp_next', { x: nextHp.x, y: nextHp.y + 2.0, z: nextHp.z }, 'NEXT', 'cyan');
        if (nm) worldMarkers.push(nm);
      }
    }

    // Actor blips on radar
    for (const a of this.actors) {
      if (a.isPlayer || !a.alive) continue;
      if (a.faction === 'helio') {
        minimapBlips.push({ x: a.pos.x, z: a.pos.z, yaw: a.yaw, kind: 'ally' });
      } else if (a.isInfected) {
        minimapBlips.push({ x: a.pos.x, z: a.pos.z, yaw: a.yaw, kind: 'infected' });
      } else {
        const recentlyFired = this.matchElapsed - a.lastFireTime < 1.8;
        const uavReveal = this.reconDroneSec > 0;
        if (recentlyFired || uavReveal) {
          minimapBlips.push({ x: a.pos.x, z: a.pos.z, yaw: a.yaw, kind: 'enemy' });
        }
      }
    }

    for (const t of this.turrets) {
      minimapBlips.push({ x: t.pos.x, z: t.pos.z, yaw: t.yaw, kind: 'turret' });
    }
    if (this.pingPos) {
      minimapBlips.push({ x: this.pingPos.pos.x, z: this.pingPos.pos.z, yaw: 0, kind: 'ping' });
      const pm = this.projectWorldMarker('ping', { x: this.pingPos.pos.x, y: this.pingPos.pos.y + 1.2, z: this.pingPos.pos.z }, 'PING', 'amber');
      if (pm) worldMarkers.push(pm);
    }

    if (this.matchConfig.mode === 'KC' && this.modeController instanceof KillConfirmedMode) {
      for (const tag of this.modeController.getTags()) {
        minimapBlips.push({
          x: tag.pos.x,
          z: tag.pos.z,
          yaw: 0,
          kind: tag.victimFaction === 'helio' ? 'dogtag_ally' : 'dogtag_enemy',
        });
      }
    }

    // Nearest frag warning
    let grenadeWarning: GameHUDState['grenadeWarning'] = null;
    for (const g of this.grenades) {
      if (g.kind === 'frag') {
        const d = Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z);
        if (d < 9.5) {
          _proj.set(g.pos.x, g.pos.y + 0.3, g.pos.z).project(this.camera);
          const pos = clampScreenWarning(_proj, d);
          grenadeWarning = {
            sx: pos.sx,
            sy: pos.sy,
            distance: Math.round(d),
          };
          break;
        }
      }
    }

    const killcam: KillcamHUDState | null =
      this.phase === 'killcam' || this.phase === 'final_killcam'
        ? this.killcamDirector.getHudState()
        : null;

    if (this.calloutCaption && performance.now() - this.calloutCaption.timestamp > 4000) {
      this.calloutCaption = null;
    }
    const isSniperScoped =
      this.adsProgress > 0.72 &&
      def.weaponClass === 'SR' &&
      this.matchConfig.loadout.attachments.optic === 'sniper_var';

    this.callbacks.onHudUpdate({
      mode: this.matchConfig.mode,
      mapId: this.matchConfig.mapId,
      difficulty: this.matchConfig.difficulty,
      phase: this.phase,
      pointerLocked: this.pointerLocked,
      usingDragFallback: this.usingDragFallback,
      hp: Math.max(0, Math.round(p.hp)),
      maxHp: p.maxHp,
      armor: p.armor,
      stance: p.stance,
      sprinting: this.tacSprinting || (this.isActionHeld('sprint') && Math.hypot(p.vel.x, p.vel.z) > 4),
      tacSprintEnergy: this.tacSprintEnergy,
      adsProgress: this.adsProgress,
      leanAmount: this.cameraRig.currentLean,
      cameraMode: this.orbitalTargeting ? 'DRONE' : this.cameraMode,
      shoulderSide: this.shoulderSide,
      weaponId: p.weaponId,
      weaponName: def.name,
      weaponCode: def.code,
      weaponSlot: this.activeSlot,
      ammo: p.ammo,
      magSize: stats.magSize,
      reserveAmmo: p.reserveAmmo,
      reloading: p.reloading,
      reloadProgress: p.reloading ? 1 - Math.max(0, p.reloadTimer / Math.max(0.2, this.activeReloadDurationSec)) : 0,
      grenades: this.grenadesLeft,
      grenadeCooking: this.grenadeCookTimer >= 0 ? Math.min(1, this.grenadeCookTimer / 2.8) : 0,
      tacticalCount: this.tacticalLeft,
      tacticalType: this.matchConfig.loadout.tactical,
      flashedAlpha: Math.min(0.9, p.flashedTimer / 1.5),
      spreadDeg: THREE.MathUtils.lerp(stats.hipSpread, stats.adsSpread, this.adsProgress),
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      targetScore: this.targetScore,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      matchElapsedSec: this.matchElapsed,
      playerYawRad: p.yaw,
      playerPos: { ...p.pos },
      streakPoints: p.streakPoints,
      streakKills: p.streak,
      streaksReady: { ...this.streaksReady },
      streaksActive: {
        reconDroneSec: Math.ceil(this.reconDroneSec),
        turretActive: this.turrets.length > 0,
        orbitalTargeting: this.orbitalTargeting,
        orbitalStrikesLeft: this.orbitalStrikesLeft,
      },
      staticSurgeActive: this.staticSurgeActive,
      staticSurgeRemaining: Math.ceil(Math.max(0, this.staticSurgeTimer)),
      staticSurgeTriggered: this.staticSurgeTriggered,
      highAlertDir: this.highAlertDir,
      credits: this.credits,
      wave: this.wave,
      infectedRemaining: this.waveSpawnRemaining + this.actors.filter((a) => a.isInfected && a.alive).length,
      waveIntermissionSec: Math.ceil(Math.max(0, this.waveIntermission)),
      interactPrompt: this.getSurvivalInteractPrompt(),
      objectives,
      worldMarkers,
      minimapBlips,
      minimapSweepAngle: this.minimapSweepAngle,
      minimapStaticNoise: this.minimapStaticNoise,
      scoreboard: this.buildScoreboard(),
      killfeed: [...this.killfeed],
      popups: [...this.popups],
      lastHitmarker: this.lastHitmarker,
      damageIndicators: [...this.damageIndicators],
      grenadeWarning,
      killcam,
      rangeStats:
        this.matchConfig.mode === 'RANGE' && this.modeController instanceof RangeMode
          ? this.modeController.getStats()
          : null,
      isSniperScoped,
      holdingBreath: isSniperScoped && this.isActionHeld('sprint'),
      barrelObstructed: this.barrelObstructed,
      barrelHeat: Math.max(this.barrelHeat, Math.min(1, this.rapidFireHeat / 3.5)),
      laserActive: this.laserActive,
      outageWave: this.outageWave,
      calloutCaption: this.calloutCaption,
      tagsConfirmed: this.tagsConfirmed,
      tagsDenied: this.tagsDenied,
      concussionAlpha: this.concussionAlpha,
      lightningFlash: this.lightningFlash,
      bounds: this.currentMapDef.bounds,
      fps: this.currentFps,
      frameTimeMs: Math.round(this.lastFrameMs * 10) / 10,
      simTimeMs: Math.round(this.lastSimMs * 100) / 100,
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      activeActors: this.actors.length,
      activeParticles: this.particles.getActiveParticleCount(),
      fireMode: this.fireMode,
      chamberRound: this.chamberRound,
      barrelGlow: this.barrelGlow,
      suppressionLevel: this.suppressionLevel,
      activeSquadOrder: this.squadDirector.getActiveOrder('helio', this.matchElapsed)?.order ?? null,
      activeMapEvent:
        this.activeMapEvent && (this.activeMapEvent.phase === 'telegraph' || this.activeMapEvent.phase === 'active')
          ? {
              id: this.activeMapEvent.id,
              label: this.activeMapEvent.label,
              phase: this.activeMapEvent.phase,
              timeRemainingSec: this.activeMapEvent.timeRemainingSec,
            }
          : null,
      searchState:
        this.matchConfig.mode === 'SEARCH' && this.searchMode
          ? {
              round: this.searchMode.round,
              maxRounds: SEARCH_WIN_ROUNDS * 2 - 1,
              phase: this.searchMode.phase,
              roundsHelio: this.searchMode.roundsHelio,
              roundsBrine: this.searchMode.roundsBrine,
              attackingFaction: this.searchMode.attackingFaction,
              bombPlantedSite: this.searchMode.bombPlantedSite,
              bombTimerSec: this.searchMode.bombTimerSec,
              buyCredits: this.searchMode.buyCredits,
              defuseKitOwned: this.searchMode.defuseKitOwned,
              plantProgress: Math.max(this.searchMode.plantProgress, this.searchMode.defuseProgress),
            }
          : null,
      gunGameState:
        this.matchConfig.mode === 'GUNGAME' && this.gunGameMode
          ? (() => {
              const leader = this.gunGameMode.getLeader();
              const leaderActor = this.actors.find((a) => a.id === leader.id);
              const myTier = this.gunGameMode.getTier('player');
              const nextWeaponName =
                myTier + 1 >= this.gunGameMode.maxTier
                  ? 'TACTICAL BLADE'
                  : WEAPONS[this.gunGameMode.getWeaponForTier(myTier + 1)].name;
              return {
                tier: myTier,
                maxTier: this.gunGameMode.maxTier,
                leaderName: leaderActor?.name ?? '—',
                leaderTier: leader.tier,
                nextWeaponName,
              };
            })()
          : null,
      replayAvailable: this.lastMatchReplay !== null,
      snapshotTime: performance.now(),
    });
  }

  public dispose(): void {
    this.isDisposed = true;
    this.cancelScheduledFrame();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    this.renderer.domElement.removeEventListener('wheel', this.onWheelBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.resizeObserver?.disconnect();
    this.exitPointerLockSafe();
    this.clearDynamicState();
    this.removeViewmodel();
    disposeObjectTree(this.fppLegs, (m) => this.textures.isSharedMaterial(m));
    this.scene.remove(this.fppLegs);
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.particles.dispose();
    this.lightPool.dispose(this.scene);
    if (this.postProcessor) {
      this.postProcessor.dispose();
      this.postProcessor = null;
    }
    this.atmosphereRenderer.dispose(this.scene);
    this.rangeDrillController.dispose();
    this.textures.dispose();
    this.sound.dispose();
    this.renderer.dispose();
  }
}
