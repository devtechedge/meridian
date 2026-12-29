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
import { SoundEngine } from '../audio/SoundEngine';
import { InputBufferState } from './InputManager';
import { FIRING_RANGE_MAP, MAPS } from '../data/maps';
import { disposeObjectTree } from '../rendering/Disposal';
import { AtmosphereSystem } from '../world/AtmosphereSystem';
import {
  CAMOS,
  PERKS,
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
  buildBollard,
  buildCableReel,
  buildDestructibleProp,
  buildDomFlagBeacon,
  buildEuroPallet,
  buildIbcTote,
  buildOilDrum,
  buildOperatorRig,
  buildReconDrone,
  buildSandbagWall,
  buildShippingCarton,
  buildTrafficCone,
  buildViewmodelRig,
} from '../rendering/MeshBuilders';
import { TextureFactory } from '../rendering/TextureFactory';
import {
  AABB,
  BotArchetype,
  CameraMode,
  DamageIndicatorItem,
  DestructibleKind,
  EntityScoreEntry,
  FactionId,
  GameHUDState,
  HitZone,
  HitmarkerEvent,
  InfectedType,
  KillcamEntitySnap,
  KillcamFrame,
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
  ScorePopupItem,
  ScorestreakId,
  Stance,
  UserSettings,
  Vec3,
  WeaponId,
  WeaponStats,
  WorldMarkerHUD,
} from '../types';
import { CameraRig } from './CameraRig';
import { KillcamBuffer } from './KillcamBuffer';
import { ParticlePool } from './ParticlePool';
import {
  boxDefToAABB,
  canStand,
  chooseBestSpawn,
  classifyHitZone,
  destructibleToAABB,
  getEyeOffset,
  getHitZoneMultiplier,
  getStanceHeight,
  hasLineOfSight,
  raycastWorld,
  resolvePlayerPhysics,
  sampleFloorHeight,
} from './Physics';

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

interface DestructibleState {
  id: string;
  kind: DestructibleKind;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mesh: THREE.Group;
  aabb: AABB;
  broken: boolean;
}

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
  onMatchEnd: (summary: MatchSummaryData, weaponKillsDelta: Partial<Record<string, number>>) => void;
  onPauseChange: (paused: boolean) => void;
  onNotification?: (text: string) => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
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
  private frameId = 0;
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
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envKey = '';
  private lastEnvSurge = false;
  private waterNormalTex: THREE.CanvasTexture | null = null;
  private dustPoints: THREE.Points | null = null;
  private dustBaseY: Float32Array | null = null;
  private dustPhase = 0;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private exhaustFans: THREE.Group[] = [];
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
  private inputBuffer = new InputBufferState();
  private helioBlackboard = new FactionBlackboard();
  private brineBlackboard = new FactionBlackboard();
  private lightningFlash = 0;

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
  private domTickAccum = 0;
  private hpIndex = 0;
  private hpTimer = 45;
  private hpTickAccum = 0;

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
  private lastShiftTap = 0;
  private slideTimer = 0;
  private slideDir: Vec3 = { x: 0, y: 0, z: 0 };
  private cameraMode: CameraMode = 'FPP';
  private shoulderSide: 1 | -1 = 1;
  private leanInput = 0;
  private hitstopTimer = 0;
  private highAlertDir: number | null = null;

  // Killcam playback
  private killcamFrames: KillcamFrame[] = [];
  private killcamT = 0;
  private killcamDuration = 4.5;
  private killcamRate = 0.75;
  private killcamKillerId = '';
  private killcamKillerName = '';
  private killcamKillerFaction: FactionId = 'brine';
  private killcamWeaponName = '';
  private killcamIsHeadshot = false;
  private killcamPlayedShots = new Set<number>();

  // Firing range stats
  private rangeLastDamage = 0;
  private rangeLastZone: HitZone | null = null;
  private rangeLastDistance = 0;
  private rangeHits = 0;
  private rangeHeadshots = 0;
  private rangeDamageLog: Array<{ t: number; dmg: number }> = [];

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
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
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
  }

  public playUiCue(kind: 'hover' | 'confirm' | 'streak'): void {
    this.sound.unlock();
    this.sound.playUiCue(kind);
  }

  public enterMenuShowcase(mapId: MapId, loadout: LoadoutSlot): void {
    this.sound.stopStormBed();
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
    this.timeRemaining = config.mode === 'RANGE' ? 3600 : config.mode === 'TDM' ? 480 : config.mode === 'DOM' ? 600 : config.mode === 'HP' ? 300 : 9999;
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.targetScore = config.mode === 'TDM' ? 75 : config.mode === 'DOM' ? 200 : config.mode === 'HP' ? 250 : 9999;
    this.domOwners = { A: 'neutral', B: 'neutral', C: 'neutral' };
    this.domProgress = { A: 0, B: 0, C: 0 };
    this.hpIndex = 0;
    this.hpTimer = 45;
    this.staticSurgeTriggered = false;
    this.staticSurgeActive = false;
    this.staticSurgeTimer = 0;
    this.reconDroneSec = 0;
    this.orbitalTargeting = false;
    this.orbitalStrikesLeft = 0;
    this.credits = 500;
    this.wave = 1;
    this.waveSpawnRemaining = 6;
    this.waveSpawnTimer = 0.8;
    this.waveIntermission = 0;
    this.purchasedPerks.clear();
    this.streaksReady = { recon_drone: false, auto_turret: false, orbital_strike: false };
    this.matchWeaponKillsDelta = {};
    this.killfeed = [];
    this.popups = [];
    this.damageIndicators = [];
    this.rangeDamageLog = [];
    this.rangeHits = 0;
    this.rangeHeadshots = 0;
    this.rangeLastDamage = 0;
    this.rangeLastZone = null;
    this.rangeLastDistance = 0;
    this.cameraMode = this.settings.defaultCameraMode;
    this.activeSlot = 'primary';
    this.primaryWeaponId = config.loadout.primaryWeapon;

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
      // 5 allied bots + 6 enemy bots (6v6)
      const archPool: BotArchetype[] = ['rusher', 'anchor', 'marksman', 'breacher', 'anchor', 'rusher'];
      for (let i = 0; i < 5; i++) {
        const sp = mapDef.spawnsHelio[(i + 1) % mapDef.spawnsHelio.length];
        this.spawnBot('helio', archPool[i], BOT_CALLSIGNS_HELIO[i], sp);
      }
      for (let i = 0; i < 6; i++) {
        const sp = mapDef.spawnsBrine[i % mapDef.spawnsBrine.length];
        this.spawnBot('brine', archPool[i], BOT_CALLSIGNS_BRINE[i], sp);
      }
      this.announce(config.mode === 'TDM' ? 'Team Deathmatch. Weapons hot.' : config.mode === 'DOM' ? 'Domination. Secure objectives.' : 'Hardpoint active.');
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
    this.actors = [];
    this.player = null;
    this.showcaseOperator = null;
    this.colliders = [];
    this.destructibles = [];
    this.grenades = [];
    this.turrets = [];
    this.orbitalRods = [];
    this.rangeTargets = [];
    this.flagVisuals = [];
    this.hardpointRing = null;
    this.reconDroneMesh = null;
    this.emergencyLights = [];
    this.interactMarkers = [];
    this.pingPos = null;
    this.orbitalRing = null;
    this.waterNormalTex = null;
    this.dustPoints = null;
    this.dustBaseY = null;
    this.rainLines = null;
    this.rainPositions = null;
    this.exhaustFans = [];
    this.serverLedMeshes = [];
    this.smokeZones = [];
    this.atmosphere.reset();
    this.inputBuffer.reset();
    this.helioBlackboard.clear();
    this.brineBlackboard.clear();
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
    this.viewmodel = buildViewmodelRig(wId, attach, camo, this.textures, 'helio');
    this.viewmodel.root.position.set(0.18, -0.17, -0.32);
    this.camera.add(this.viewmodel.root);
  }

  private loadMapGeometry(mapDef: MapDefinition): void {
    this.currentMapDef = mapDef;
    this.particles.setFloorLookup((x, z, y) =>
      sampleFloorHeight(x, z, y, this.colliders, mapDef.hasWaterPit ? mapDef.waterPitBounds : undefined)
    );
    this.scene.background = new THREE.Color(mapDef.fogHex);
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

    // Real-time GLSL Rayleigh/Mie sky dome + drifting volumetric FBM clouds + broken orbital ring
    const sunDir = new THREE.Vector3(mapDef.sunPos.x, mapDef.sunPos.y, mapDef.sunPos.z).normalize();
    const sky = this.textures.createSkyDome(mapDef.skyTopHex, mapDef.skyHorizonHex, sunDir);
    this.mapGroup.add(sky);
    this.orbitalRing = this.textures.createOrbitalRing();
    this.mapGroup.add(this.orbitalRing);

    // Extended surrounding floor ground so outdoor arenas never sit over void
    const extGeo = new THREE.PlaneGeometry(360, 360);
    const extMat = this.textures.getFloorMaterial(mapDef.floorMaterial, 140, 140);
    const extFloor = new THREE.Mesh(extGeo, extMat);
    extFloor.rotation.x = -Math.PI / 2;
    extFloor.position.y = -0.02;
    extFloor.receiveShadow = true;
    this.mapGroup.add(extFloor);

    // Playable tactical floor slab
    const spanX = mapDef.bounds.maxX - mapDef.bounds.minX + 4;
    const spanZ = mapDef.bounds.maxZ - mapDef.bounds.minZ + 4;
    const floorMat = this.textures.getFloorMaterial(mapDef.floorMaterial, spanX, spanZ);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(spanX, spanZ), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(
      (mapDef.bounds.minX + mapDef.bounds.maxX) * 0.5,
      0,
      (mapDef.bounds.minZ + mapDef.bounds.maxZ) * 0.5
    );
    floor.receiveShadow = true;
    this.mapGroup.add(floor);

    // Flooded drydock pit with custom GLSL Fresnel water shader & submerged concrete basin
    if (mapDef.hasWaterPit && mapDef.waterPitBounds) {
      const wb = mapDef.waterPitBounds;
      const basin = new THREE.Mesh(
        new THREE.PlaneGeometry(wb.w, wb.d),
        new THREE.MeshStandardMaterial({ color: 0x0b1a22, roughness: 0.92, metalness: 0.04 })
      );
      basin.rotation.x = -Math.PI / 2;
      basin.position.set(wb.x, 0.008, wb.z);
      this.mapGroup.add(basin);

      this.waterNormalTex = null;
      const waterMat = this.textures.createRealisticWaterMaterial(
        sunDir,
        mapDef.sunHex,
        mapDef.skyHorizonHex
      );
      const water = new THREE.Mesh(new THREE.PlaneGeometry(wb.w, wb.d), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(wb.x, 0.032, wb.z);
      this.mapGroup.add(water);
    }

    // Shared architectural steel, girder, coping, and security fence materials
    const aoMat = this.textures.getContactShadowMaterial();
    const girderMat = this.textures.getGirderSteelMaterial();
    const trimSteelMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.44, metalness: 0.78 });
    const galvanizedMat = new THREE.MeshStandardMaterial({ color: 0x8b95a1, roughness: 0.36, metalness: 0.85 });
    const fixtureMat = new THREE.MeshBasicMaterial({ color: 0xffe4b0 });
    const copingMat = new THREE.MeshStandardMaterial({ color: 0x5d6268, roughness: 0.88, metalness: 0.06 });
    const chainLinkMat = this.textures.getChainLinkMaterial();

    // Distant multi-tier glass curtain-wall skyscrapers & industrial port silhouettes
    const stackMat = girderMat;
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dist = 78 + (i % 3) * 18;
      const h = 20 + (i % 4) * 11;
      const w = 11 + (i % 3) * 5.5;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const tGroup = new THREE.Group();
      tGroup.position.set(tx, -1, tz);
      tGroup.rotation.y = -ang;

      // Primary curtain-wall glass tower mass
      const facadeMat = this.textures.getSkyscraperFacadeMaterial(i % 4);
      const mainTower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.78), facadeMat);
      mainTower.position.y = h * 0.5;
      tGroup.add(mainTower);

      // Stepped penthouse mechanical core
      const upperH = h * (0.18 + (i % 2) * 0.12);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, upperH, w * 0.52), stackMat);
      upper.position.set((i % 2 === 0 ? -1 : 1) * w * 0.08, h + upperH * 0.5, 0);
      tGroup.add(upper);

      // Parapet trim ledge around roof edge
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, w * 0.78 + 0.35), copingMat);
      parapet.position.y = h + 0.18;
      tGroup.add(parapet);

      // Tall cooling stack / industrial exhaust or tower crane jib
      if (i % 3 === 0) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.75, h * 0.65, 12), stackMat);
        stack.position.set(w * 0.25, h + h * 0.24, w * 0.18);
        tGroup.add(stack);
      }
      if (i % 4 === 1) {
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.85, 14, 0.85), trimSteelMat);
        mast.position.set(0, h + upperH + 6.5, 0);
        const jib = new THREE.Mesh(new THREE.BoxGeometry(20, 0.75, 0.85), stackMat);
        jib.position.set(5.5, h + upperH + 12.2, 0);
        tGroup.add(mast, jib);
      }

      // Rooftop mast + aviation warning beacon
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 7.5, 6), galvanizedMat);
      antenna.position.set(0, h + upperH + 3.7, 0);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 8, 8),
        i % 2 === 0 ? redBeaconMat : amberBeaconMat
      );
      beacon.position.set(0, h + upperH + 7.5, 0);
      tGroup.add(antenna, beacon);

      this.mapGroup.add(tGroup);
    }

    // Soft additive worklight beam cone material
    const beamConeCanvas = document.createElement('canvas');
    beamConeCanvas.width = 64;
    beamConeCanvas.height = 128;
    const bctx = beamConeCanvas.getContext('2d')!;
    const bg = bctx.createLinearGradient(0, 0, 0, 128);
    bg.addColorStop(0, 'rgba(255, 224, 168, 0.55)');
    bg.addColorStop(0.55, 'rgba(255, 210, 140, 0.16)');
    bg.addColorStop(1, 'rgba(255, 200, 120, 0)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 64, 128);
    const beamConeTex = new THREE.CanvasTexture(beamConeCanvas);
    const worklightConeMat = new THREE.MeshBasicMaterial({
      map: beamConeTex,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Build solids, architectural trims, steel crane trusses, cargo doors, perimeter chain-link fences & AABBs
    for (const s of mapDef.solids) {
      const isOverheadBeam = s.id.includes('beam') || s.id === 'gantry';
      const isCraneLeg = s.id.startsWith('crane_') && !isOverheadBeam;
      const isConcreteWall =
        s.material === 'concrete' && !isOverheadBeam && !isCraneLeg && Math.max(s.w, s.d) >= 4.0;
      const mat = isOverheadBeam || isCraneLeg
        ? girderMat
        : isConcreteWall
          ? this.textures.getFloorMaterial('concrete', Math.max(s.w, s.d) * 0.9, Math.max(4, s.h * 2.2))
          : this.textures.getSurfaceMaterial(s.material);
      if (s.isRamp && s.rampDir) {
        // Smooth inclined steel ramp deck matching computeRampHeight + side guardrails
        const group = new THREE.Group();
        const run = s.rampDir === 'px' || s.rampDir === 'nx' ? s.w : s.d;
        const width = s.rampDir === 'px' || s.rampDir === 'nx' ? s.d : s.w;
        const length = Math.hypot(run, s.h);
        const angle = Math.atan2(s.h, run);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, length), mat);
        const railL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, length), girderMat);
        railL.position.set(-width * 0.5 + 0.08, 0.2, 0);
        const railR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, length), girderMat);
        railR.position.set(width * 0.5 - 0.08, 0.2, 0);
        const cleatCount = Math.max(4, Math.floor(length / 1.4));
        const rampDeck = new THREE.Group();
        rampDeck.rotation.order = 'YXZ';
        rampDeck.add(deck, railL, railR);
        // Tubular steel handrails on ramp flanks
        for (const side of [-1, 1]) {
          const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, length), galvanizedMat);
          topRail.position.set(side * (width * 0.5 - 0.08), 1.05, 0);
          rampDeck.add(topRail);
          for (let pi = 0; pi <= 3; pi++) {
            const pz = -length * 0.45 + (pi / 3) * (length * 0.9);
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), galvanizedMat);
            post.position.set(side * (width * 0.5 - 0.08), 0.6, pz);
            rampDeck.add(post);
          }
        }
        for (let ci = 1; ci < cleatCount; ci++) {
          const cz = -length * 0.5 + (ci / cleatCount) * length;
          const cleat = new THREE.Mesh(new THREE.BoxGeometry(width - 0.34, 0.04, 0.08), trimSteelMat);
          cleat.position.set(0, 0.13, cz);
          rampDeck.add(cleat);
        }
        rampDeck.position.set(s.x, s.y + s.h * 0.5 - 0.08, s.z);
        if (s.rampDir === 'nz') {
          rampDeck.rotation.y = 0;
        } else if (s.rampDir === 'pz') {
          rampDeck.rotation.y = Math.PI;
        } else if (s.rampDir === 'px') {
          rampDeck.rotation.y = -Math.PI / 2;
        } else {
          rampDeck.rotation.y = Math.PI / 2;
        }
        rampDeck.rotation.x = angle;
        group.add(rampDeck);
        const baseSupport = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.94, s.h * 0.45, s.d * 0.45), mat);
        baseSupport.position.set(
          s.x + (s.rampDir === 'px' ? s.w * 0.22 : s.rampDir === 'nx' ? -s.w * 0.22 : 0),
          s.y + s.h * 0.225,
          s.z + (s.rampDir === 'pz' ? s.d * 0.22 : s.rampDir === 'nz' ? -s.d * 0.22 : 0)
        );
        group.add(baseSupport);
        this.mapGroup.add(group);
      } else {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), mat);
        mesh.position.set(s.x, s.y + s.h * 0.5, s.z);
        mesh.castShadow = s.castShadow !== false && !this.isSoftwareGl;
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);

        // Grounded AO contact skirt under grounded structural blocks
        if (s.y <= 0.05 && s.h >= 0.8 && s.w >= 1 && s.d >= 1) {
          const ao = new THREE.Mesh(new THREE.PlaneGeometry(s.w + 1.0, s.d + 1.0), aoMat);
          ao.rotation.x = -Math.PI / 2;
          ao.position.set(s.x, 0.016, s.z);
          this.mapGroup.add(ao);
        }

        // Weathered base concrete plinth & riveted collar on crane gantry legs
        if (isCraneLeg) {
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.48, 0.85, s.d + 0.48), copingMat);
          plinth.position.set(s.x, 0.425, s.z);
          const collar = new THREE.Mesh(
            new THREE.BoxGeometry(s.w + 0.22, 0.26, s.d + 0.22),
            trimSteelMat
          );
          collar.position.set(s.x, 0.94, s.z);
          const hazardBand = new THREE.Mesh(
            new THREE.BoxGeometry(s.w + 0.08, 0.55, s.d + 0.08),
            this.textures.getSurfaceMaterial('caution')
          );
          hazardBand.position.set(s.x, 1.38, s.z);
          this.mapGroup.add(plinth, collar, hazardBand);
        }

        // Baked directional cool blue-slate sun shadow so every structure grounds firmly on concrete
        if (s.y <= 0.05 && s.h >= 0.9 && s.w >= 1 && s.d >= 1 && !s.id.startsWith('w_')) {
          const shLen = Math.min(8.5, s.h * 1.15);
          const sh = new THREE.Mesh(
            new THREE.PlaneGeometry(shLen, Math.max(s.w, s.d) * 0.94),
            this.textures.getDirectionalShadowMaterial()
          );
          sh.rotation.x = -Math.PI / 2;
          const sunAng = Math.atan2(-sunDir.z, -sunDir.x);
          sh.rotation.z = -sunAng;
          sh.position.set(
            s.x - sunDir.x * (shLen * 0.45 + Math.min(s.w, s.d) * 0.25),
            0.014,
            s.z - sunDir.z * (shLen * 0.45 + Math.min(s.w, s.d) * 0.25)
          );
          this.mapGroup.add(sh);
        }

        // Low concrete bunker/cover architectural coping lip & weathered hazard corner strips
        if (s.material === 'concrete' && s.h <= 1.6 && s.h >= 0.9 && s.w >= 2.5) {
          const cap = new THREE.Mesh(
            new THREE.BoxGeometry(s.w + 0.14, 0.12, s.d + 0.14),
            copingMat
          );
          cap.position.set(s.x, s.y + s.h - 0.04, s.z);
          this.mapGroup.add(cap);
          const cautionMat = this.textures.getSurfaceMaterial('caution');
          for (const sx of [-1, 1]) {
            const strip = new THREE.Mesh(
              new THREE.BoxGeometry(0.18, s.h * 0.55, s.d + 0.04),
              cautionMat
            );
            strip.position.set(s.x + sx * (s.w * 0.5 - 0.06), s.y + s.h * 0.45, s.z);
            this.mapGroup.add(strip);
          }
        }

        // Perimeter seawall coping cap + concrete buttress pilasters + bulkhead amber lights + barbed-wire fence
        if (s.id === 'w_north' || s.id === 'w_south' || s.id === 'w_west' || s.id === 'w_east') {
          const coping = new THREE.Mesh(
            new THREE.BoxGeometry(s.w + 0.28, 0.26, s.d + 0.28),
            copingMat
          );
          coping.position.set(s.x, s.y + s.h + 0.13, s.z);
          this.mapGroup.add(coping);

          const isAlongX = s.w > s.d;
          const fenceLen = isAlongX ? s.w : s.d;
          const fenceH = 2.4;
          const fenceGeo = new THREE.PlaneGeometry(fenceLen, fenceH);
          const fenceMesh = new THREE.Mesh(fenceGeo, chainLinkMat);
          fenceMesh.position.set(s.x, s.y + s.h + 0.26 + fenceH * 0.5, s.z);
          if (!isAlongX) fenceMesh.rotation.y = Math.PI / 2;
          this.mapGroup.add(fenceMesh);

          const topRail = new THREE.Mesh(
            new THREE.BoxGeometry(isAlongX ? fenceLen : 0.09, 0.09, isAlongX ? 0.09 : fenceLen),
            galvanizedMat
          );
          topRail.position.set(s.x, s.y + s.h + 0.26 + fenceH, s.z);
          this.mapGroup.add(topRail);

          // Horizontal galvanized conduit pipe running along inside wall face
          const inward = s.id === 'w_north' ? 1.06 : s.id === 'w_south' ? -1.06 : s.id === 'w_west' ? 1.06 : -1.06;
          const conduit = new THREE.Mesh(
            new THREE.BoxGeometry(isAlongX ? fenceLen : 0.08, 0.08, isAlongX ? 0.08 : fenceLen),
            galvanizedMat
          );
          conduit.position.set(isAlongX ? s.x : s.x + inward, 3.6, isAlongX ? s.z + inward : s.z);
          this.mapGroup.add(conduit);

          // Dark damp tide/splash grime band along bottom 0.9m of seawall
          const grimeMat = new THREE.MeshBasicMaterial({ color: 0x161b21, transparent: true, opacity: 0.42 });
          const grime = new THREE.Mesh(
            new THREE.PlaneGeometry(fenceLen, 0.95),
            grimeMat
          );
          grime.position.set(isAlongX ? s.x : s.x + inward * 0.98, 0.475, isAlongX ? s.z + inward * 0.98 : s.z);
          if (s.id === 'w_south') grime.rotation.y = Math.PI;
          else if (s.id === 'w_west') grime.rotation.y = Math.PI / 2;
          else if (s.id === 'w_east') grime.rotation.y = -Math.PI / 2;
          this.mapGroup.add(grime);

          const postCount = Math.max(4, Math.floor(fenceLen / 8));
          for (let pi = 0; pi <= postCount; pi++) {
            const frac = pi / postCount - 0.5;
            const px = isAlongX ? s.x + frac * fenceLen : s.x;
            const pz = isAlongX ? s.z : s.z + frac * fenceLen;
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, fenceH + 0.15, 6), galvanizedMat);
            post.position.set(px, s.y + s.h + 0.26 + fenceH * 0.5, pz);
            // Angled barbed-wire extension arm on fence posts
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 5), galvanizedMat);
            arm.position.set(isAlongX ? px : px + inward * 0.14, s.y + s.h + 0.26 + fenceH + 0.2, isAlongX ? pz + inward * 0.14 : pz);
            if (isAlongX) arm.rotation.x = inward > 0 ? 0.58 : -0.58;
            else arm.rotation.z = inward > 0 ? -0.58 : 0.58;
            this.mapGroup.add(post, arm);

            // Concrete vertical buttress pilaster & caged bulkhead amber lamp every 2nd bay
            if (pi % 2 === 0 && pi > 0 && pi < postCount) {
              const pil = new THREE.Mesh(
                new THREE.BoxGeometry(isAlongX ? 0.9 : 0.55, s.h, isAlongX ? 0.55 : 0.9),
                copingMat
              );
              pil.position.set(isAlongX ? px : s.x + inward * 0.96, s.h * 0.5, isAlongX ? s.z + inward * 0.96 : pz);
              const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.18), fixtureMat);
              lamp.position.set(isAlongX ? px : s.x + inward * 1.24, 4.15, isAlongX ? s.z + inward * 1.24 : pz);
              this.mapGroup.add(pil, lamp);
            }
          }
        }

        // Architectural corner castings, roof ribs, galvanized double-door locking bars & ISO container placards
        if (
          (s.material === 'container_amber' ||
            s.material === 'container_teal' ||
            s.material === 'container_slate') &&
          s.h >= 2.4 &&
          s.w >= 2.5
        ) {
          const postW = 0.22;
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              const post = new THREE.Mesh(new THREE.BoxGeometry(postW, s.h + 0.06, postW), trimSteelMat);
              post.position.set(
                s.x + sx * (s.w * 0.5 - 0.04),
                s.y + s.h * 0.5,
                s.z + sz * (s.d * 0.5 - 0.04)
              );
              this.mapGroup.add(post);
            }
          }
          const roofLip = new THREE.Mesh(
            new THREE.BoxGeometry(s.w + 0.08, 0.14, s.d + 0.08),
            trimSteelMat
          );
          roofLip.position.set(s.x, s.y + s.h - 0.04, s.z);
          this.mapGroup.add(roofLip);

          // ISO serial/tare/hazard placard on container flank
          if (s.d >= 6 && s.w <= 4.5) {
            const code = s.material === 'container_amber' ? 'MAEU 482910' : s.material === 'container_teal' ? 'MSCU 773109' : 'HLXU 219044';
            const placMat = this.textures.getContainerPlacardMaterial(code);
            for (const sideX of [-1, 1]) {
              const plac = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), placMat);
              plac.position.set(s.x + sideX * (s.w * 0.5 + 0.03), s.y + s.h * 0.56, s.z - s.d * 0.22);
              plac.rotation.y = sideX > 0 ? Math.PI / 2 : -Math.PI / 2;
              this.mapGroup.add(plac);
            }
            for (const dirZ of [-1, 1]) {
              const endZ = s.z + dirZ * (s.d * 0.5 + 0.035);
              const seam = new THREE.Mesh(new THREE.BoxGeometry(0.06, s.h - 0.28, 0.04), trimSteelMat);
              seam.position.set(s.x, s.y + s.h * 0.5, endZ);
              this.mapGroup.add(seam);
              for (const rx of [-0.95, -0.36, 0.36, 0.95]) {
                const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, s.h - 0.34, 6), galvanizedMat);
                rod.position.set(s.x + rx, s.y + s.h * 0.5, endZ + dirZ * 0.025);
                this.mapGroup.add(rod);
                const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.05), trimSteelMat);
                handle.position.set(s.x + rx + 0.06, s.y + 1.05, endZ + dirZ * 0.045);
                this.mapGroup.add(handle);
              }
              for (const hy of [0.55, s.h * 0.5, s.h - 0.55]) {
                for (const hx of [-s.w * 0.45, s.w * 0.45]) {
                  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), trimSteelMat);
                  hinge.position.set(s.x + hx, s.y + hy, endZ);
                  this.mapGroup.add(hinge);
                }
              }
            }
          }
        }

        // Elevated catwalk perimeter guardrails
        if (s.id === 'cat_w' || s.id === 'cat_e') {
          const deckY = s.y + s.h;
          const sideSign = s.id === 'cat_w' ? 1 : -1;
          const railX = s.x + sideSign * (s.w * 0.5 - 0.08);
          const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, s.d), galvanizedMat);
          midRail.position.set(railX, deckY + 0.52, s.z);
          const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, s.d), galvanizedMat);
          topRail.position.set(railX, deckY + 1.05, s.z);
          this.mapGroup.add(midRail, topRail);
          for (let ri = -3; ri <= 3; ri++) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.08, 0.06), galvanizedMat);
            post.position.set(railX, deckY + 0.54, s.z + (ri / 3) * (s.d * 0.48));
            this.mapGroup.add(post);
          }
        }

        // Overhead crane beams: underside I-beam cross-ribs, yellow warning end fascia, hoist cables & warm volumetric floodlight cones
        if (isOverheadBeam) {
          // Underside structural I-beam cross-girders breaking up flat slab underside
          const ribCount = Math.max(4, Math.floor(Math.max(s.w, s.d) / 6));
          for (let ri = 0; ri <= ribCount; ri++) {
            const rf = ri / ribCount - 0.5;
            const rib = new THREE.Mesh(
              new THREE.BoxGeometry(s.d > s.w ? s.w : 0.42, 0.55, s.d > s.w ? 0.42 : s.d),
              trimSteelMat
            );
            rib.position.set(
              s.d > s.w ? s.x : s.x + rf * s.w * 0.92,
              s.y - 0.28,
              s.d > s.w ? s.z + rf * s.d * 0.92 : s.z
            );
            this.mapGroup.add(rib);
          }
          const lightCount = s.d > s.w ? 3 : 4;
          for (let li = 0; li < lightCount; li++) {
            const frac = (li + 0.5) / lightCount - 0.5;
            const housing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.52), trimSteelMat);
            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.36), fixtureMat);
            const lx = s.d > s.w ? s.x : s.x + frac * s.w * 0.72;
            const lz = s.d > s.w ? s.z + frac * s.d * 0.72 : s.z;
            housing.position.set(lx, s.y - 0.14, lz);
            lens.position.set(lx, s.y - 0.26, lz);
            this.mapGroup.add(housing, lens);

            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(3.2, 7.2, 12, 1, true),
              worklightConeMat
            );
            cone.position.set(lx, s.y - 3.85, lz);
            this.mapGroup.add(cone);
          }
          if (s.id === 'crane_wbeam' || s.id === 'crane_ebeam') {
            const cableX = s.id === 'crane_wbeam' ? s.x + 1.8 : s.x - 1.8;
            for (const cz of [-7, 7]) {
              const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 7.5, 6), galvanizedMat);
              cable.position.set(cableX, s.y - 3.75, cz);
              const spreader = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.45), girderMat);
              spreader.position.set(cableX, s.y - 7.5, cz);
              this.mapGroup.add(cable, spreader);
            }
          }
        }
      }
      this.colliders.push(boxDefToAABB(s));
    }

    // Industrial port dressing: crane diagonal X-bracing, drums, pallets, cones, sandbags, decals & golden-hour sunbeams
    if (mapDef.id === 'drydock') {
      // Diagonal steel cross-bracing between gantry crane legs
      for (const sideX of [-31, 31]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 36.2), girderMat);
        brace.position.set(sideX, 15.2, 0);
        const lowerBrace = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 36.2), girderMat);
        lowerBrace.position.set(sideX, 9.8, 0);
        this.mapGroup.add(brace, lowerBrace);
        for (const bz of [-12, 0, 12]) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 8.2), girderMat);
          diag.position.set(sideX, 12.5, bz);
          diag.rotation.x = bz === 0 ? 0.65 : -0.65;
          this.mapGroup.add(diag);
        }
      }

      // Oil drum clusters positioned beside containers & warehouses (sightlines unobstructed)
      const drumSpecs: Array<[number, number, 'red_haz' | 'blue_ind' | 'olive_fuel']> = [
        [-14.6, 15.8, 'red_haz'], [-14.0, 15.1, 'blue_ind'], [-14.9, 14.9, 'olive_fuel'],
        [14.6, 15.8, 'olive_fuel'], [14.1, 15.0, 'red_haz'],
        [-14.5, -15.6, 'blue_ind'], [-15.0, -14.8, 'olive_fuel'],
        [14.6, -15.4, 'red_haz'],
        [-19.5, 31.2, 'red_haz'], [-19.0, 32.0, 'blue_ind'],
        [19.4, 31.4, 'olive_fuel'], [19.1, 32.2, 'red_haz'],
        [-19.4, -31.5, 'blue_ind'], [19.4, -31.2, 'olive_fuel'],
      ];
      for (const [dx, dz, variant] of drumSpecs) {
        const drum = buildOilDrum(variant, this.textures);
        drum.position.set(dx, 0, dz);
        drum.rotation.y = ((dx * 17 + dz * 31) % 628) / 100;
        this.mapGroup.add(drum);
      }

      // Stacked Euro-pallets near loading bays
      const palletCoords: Array<[number, number, number]> = [
        [-20.2, 29.0, 0.14], [20.2, 29.0, -0.22],
        [-14.2, 4.8, 0.08], [14.2, -4.8, -0.15],
        [-26.8, 14.5, 0.42], [26.8, -14.5, -0.35],
      ];
      for (const [px, pz, rot] of palletCoords) {
        const p1 = buildEuroPallet(this.textures);
        p1.position.set(px, 0, pz);
        p1.rotation.y = rot;
        this.mapGroup.add(p1);
        const p2 = buildEuroPallet(this.textures);
        p2.position.set(px + 0.06, 0.145, pz - 0.04);
        p2.rotation.y = rot + 0.18;
        this.mapGroup.add(p2);
      }

      // High-visibility weathered traffic cones framing ramps & flooded pit corners
      const coneCoords: Array<[number, number]> = [
        [-9.8, 7.6], [9.8, 7.6], [-9.8, -7.6], [9.8, -7.6],
        [-21.8, 15.2], [21.8, -15.2], [-1.8, 20.5], [1.8, 20.5],
      ];
      for (const [cx, cz] of coneCoords) {
        const cone = buildTrafficCone();
        cone.position.set(cx, 0, cz);
        this.mapGroup.add(cone);
      }

      // Tactical sandbag wall accents flanking spawn bunkers
      const bagSpecs: Array<[number, number, number, number]> = [
        [-12.6, 25.4, 2.2, 0.25], [12.6, 25.4, 2.2, -0.25],
        [-12.6, -25.4, 2.2, -0.25], [12.6, -25.4, 2.2, 0.25],
      ];
      for (const [bx, bz, blen, brot] of bagSpecs) {
        const wall = buildSandbagWall(blen, this.textures);
        wall.position.set(bx, 0, bz);
        wall.rotation.y = brot;
        this.mapGroup.add(wall);
      }

      // Painted port ground decals (BAY 09 markings, cast-iron grates, oil slicks)
      const bayMat = this.textures.getGroundDecalMaterial('bay');
      for (const [gx, gz, gw, gd, grot] of [
        [0, 18.5, 5.2, 3.4, 0],
        [0, -18.5, 5.2, 3.4, Math.PI],
        [0, 28.0, 5.2, 3.4, 0],
        [0, -28.0, 5.2, 3.4, Math.PI],
      ] as Array<[number, number, number, number, number]>) {
        const d = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), bayMat);
        d.rotation.x = -Math.PI / 2;
        d.rotation.z = grot;
        d.position.set(gx, 0.015, gz);
        this.mapGroup.add(d);
      }

      const grateMat = this.textures.getGroundDecalMaterial('grate');
      for (const [gx, gz] of [
        [-11.8, 10.5], [11.8, 10.5], [-11.8, -10.5], [11.8, -10.5],
        [-11.8, 24.0], [11.8, 24.0],
      ] as Array<[number, number]>) {
        const g = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), grateMat);
        g.rotation.x = -Math.PI / 2;
        g.position.set(gx, 0.014, gz);
        this.mapGroup.add(g);
      }

      const oilMat = this.textures.getGroundDecalMaterial('oil');
      for (const [ox, oz, os, orot] of [
        [-5.5, 22.5, 3.6, 0.4], [6.5, 16.5, 3.2, 1.2],
        [-14.0, 13.0, 2.8, 2.1], [14.2, -13.0, 3.0, 0.7], [3.8, -23.0, 3.4, 1.8],
      ] as Array<[number, number, number, number]>) {
        const o = new THREE.Mesh(new THREE.PlaneGeometry(os, os * 0.78), oilMat);
        o.rotation.x = -Math.PI / 2;
        o.rotation.z = orot;
        o.position.set(ox, 0.013, oz);
        this.mapGroup.add(o);
      }

      // Subtle slanted golden-hour volumetric sunbeam shafts across central canyon
      const shaftCanvas = document.createElement('canvas');
      shaftCanvas.width = 128;
      shaftCanvas.height = 256;
      const sctx = shaftCanvas.getContext('2d')!;
      const sg = sctx.createRadialGradient(64, 128, 8, 64, 128, 120);
      sg.addColorStop(0, 'rgba(255, 222, 168, 0.28)');
      sg.addColorStop(0.55, 'rgba(255, 206, 145, 0.08)');
      sg.addColorStop(1, 'rgba(255, 200, 130, 0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 128, 256);
      const shaftTex = new THREE.CanvasTexture(shaftCanvas);
      const shaftMat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      for (const [sx, sy, sz] of [
        [-4, 10.5, 4],
        [6, 11.2, -6],
        [0, 10.8, 16],
      ] as Array<[number, number, number]>) {
        const shaft = new THREE.Mesh(new THREE.PlaneGeometry(11, 30), shaftMat);
        shaft.position.set(sx, sy, sz);
        shaft.rotation.set(0.14, 0.42, -0.58);
        this.mapGroup.add(shaft);
      }

      // Overhead catenary sagging power cables strung between gantry crane beams
      const cableMat = new THREE.MeshBasicMaterial({ color: 0x161a1f });
      for (const [cz, sag] of [[-18, 2.2], [-2, 1.8], [18, 2.4]] as Array<[number, number]>) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-24, 15.8, cz),
          new THREE.Vector3(0, 15.8 - sag, cz + 0.6),
          new THREE.Vector3(24, 15.8, cz),
        ]);
        const cGeo = new THREE.TubeGeometry(curve, 18, 0.045, 5, false);
        this.mapGroup.add(new THREE.Mesh(cGeo, cableMat));
      }

      // Custom GLSL Fresnel reflective rain puddles scattered across wet port concrete
      const puddleMat = this.textures.createRainPuddleMaterial(sunDir, mapDef.sunHex, mapDef.skyHorizonHex);
      for (const [px, pz, pw, pd, prot] of [
        [-4.2, 19.5, 6.4, 4.2, 0.3],
        [5.8, 14.5, 5.2, 3.6, -0.5],
        [-12.2, 21.0, 4.8, 3.2, 1.1],
        [10.5, 22.8, 5.8, 3.8, 0.7],
        [2.4, -19.5, 6.2, 4.0, -0.4],
      ] as Array<[number, number, number, number, number]>) {
        const puddle = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), puddleMat);
        puddle.rotation.x = -Math.PI / 2;
        puddle.rotation.z = prot;
        puddle.position.set(px, 0.019, pz);
        this.mapGroup.add(puddle);
      }

      // Safety steel bollards flanking central alley & spawn bunker mouths
      for (const [bx, bz] of [
        [-11.2, 26.8], [11.2, 26.8], [-11.2, -26.8], [11.2, -26.8],
        [-14.2, 18.8], [14.2, 18.8], [-14.2, -18.8], [14.2, -18.8],
      ] as Array<[number, number]>) {
        const bol = buildBollard();
        bol.position.set(bx, 0, bz);
        this.mapGroup.add(bol);
      }

      // Heavy industrial wooden mooring/power cable reels & translucent 1000L IBC liquid totes
      for (const [rx, rz, rot] of [
        [-19.8, 25.4, 0.3], [19.8, -25.4, 1.1], [-26.2, 18.5, -0.4],
      ] as Array<[number, number, number]>) {
        const reel = buildCableReel(this.textures);
        reel.position.set(rx, 0, rz);
        reel.rotation.y = rot;
        this.mapGroup.add(reel);
      }

      for (const [tx, tz, rot] of [
        [-19.6, 34.8, 0.12], [19.6, 34.8, -0.18], [-19.6, -34.8, 0.25], [19.6, -34.8, -0.1],
      ] as Array<[number, number, number]>) {
        const tote = buildIbcTote(this.textures);
        tote.position.set(tx, 0, tz);
        tote.rotation.y = rot;
        this.mapGroup.add(tote);
      }

      // Stacked cardboard shipping cartons sealed with packing tape near warehouses
      for (const [cx, cz, ry] of [
        [-14.4, 24.4, 0.22], [14.4, 24.6, -0.18], [-14.4, -24.4, 0.4],
      ] as Array<[number, number, number]>) {
        const b1 = buildShippingCarton();
        b1.position.set(cx, 0, cz);
        b1.rotation.y = ry;
        const b2 = buildShippingCarton();
        b2.position.set(cx + 0.1, 0.42, cz - 0.05);
        b2.rotation.y = ry + 0.32;
        this.mapGroup.add(b1, b2);
      }
    }

    // Subtle atmospheric drifting dust motes / coastal sea mist
    const moteCount = mapDef.id === 'relay' ? 140 : 180;
    const motePos = new Float32Array(moteCount * 3);
    const moteBaseY = new Float32Array(moteCount);
    const spanXm = mapDef.bounds.maxX - mapDef.bounds.minX;
    const spanZm = mapDef.bounds.maxZ - mapDef.bounds.minZ;
    for (let i = 0; i < moteCount; i++) {
      // Deterministic pseudo-random distribution
      const rx = ((i * 9301 + 49297) % 233280) / 233280;
      const ry = ((i * 7193 + 12347) % 233280) / 233280;
      const rz = ((i * 5471 + 81919) % 233280) / 233280;
      motePos[i * 3] = mapDef.bounds.minX + rx * spanXm;
      const py = 0.6 + ry * 12;
      motePos[i * 3 + 1] = py;
      moteBaseY[i] = py;
      motePos[i * 3 + 2] = mapDef.bounds.minZ + rz * spanZm;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: mapDef.id === 'relay' ? 0xbce6ff : 0xf1ece2,
      map: this.textures.getSoftParticleTexture(),
      size: 0.22,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dustPoints = new THREE.Points(moteGeo, moteMat);
    this.dustBaseY = moteBaseY;
    this.mapGroup.add(this.dustPoints);

    // Wind-angled rain streak sheet (visible during Static Surge)
    const rainCount = 320;
    const rainPos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = ((i * 7919 + 1231) % 9973) / 9973;
      const ry = ((i * 6271 + 4441) % 9973) / 9973;
      const rz = ((i * 4219 + 8887) % 9973) / 9973;
      const px = mapDef.bounds.minX + rx * spanXm;
      const py = ry * 18;
      const pz = mapDef.bounds.minZ + rz * spanZm;
      const idx = i * 6;
      rainPos[idx] = px;
      rainPos[idx + 1] = py;
      rainPos[idx + 2] = pz;
      rainPos[idx + 3] = px + 0.14;
      rainPos[idx + 4] = py - 0.92;
      rainPos[idx + 5] = pz + 0.08;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xa5c8e0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = this.staticSurgeActive;
    this.rainPositions = rainPos;
    this.mapGroup.add(this.rainLines);

    // Low-draw-call InstancedMesh micro-clutter across ALL maps (wheel stops, rubble chips, conduit boxes)
    const dummy = new THREE.Object3D();
    const stopGeo = new THREE.BoxGeometry(1.65, 0.13, 0.22);
    const stopMat = new THREE.MeshStandardMaterial({ color: 0x62666b, roughness: 0.92, metalness: 0.04 });
    const stopCount = 12;
    const stopInst = new THREE.InstancedMesh(stopGeo, stopMat, stopCount);
    stopInst.castShadow = true;
    stopInst.receiveShadow = true;
    for (let i = 0; i < stopCount; i++) {
      const rx = ((i * 3571 + 211) % 997) / 997;
      const rz = ((i * 5801 + 907) % 997) / 997;
      const side = i % 2 === 0 ? 1 : -1;
      dummy.position.set(
        THREE.MathUtils.lerp(mapDef.bounds.minX + 4, mapDef.bounds.maxX - 4, rx),
        0.065,
        side * (Math.abs(mapDef.bounds.maxZ) * 0.42 + rz * 6)
      );
      dummy.rotation.set(0, ((i % 3) - 1) * 0.06, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stopInst.setMatrixAt(i, dummy.matrix);
    }
    stopInst.instanceMatrix.needsUpdate = true;
    this.mapGroup.add(stopInst);

    const chipGeo = new THREE.DodecahedronGeometry(0.065, 0);
    const chipMat = new THREE.MeshStandardMaterial({ color: 0x4b4e52, roughness: 0.96, metalness: 0.02 });
    const chipCount = 72;
    const chipInst = new THREE.InstancedMesh(chipGeo, chipMat, chipCount);
    chipInst.receiveShadow = true;
    for (let i = 0; i < chipCount; i++) {
      const rx = ((i * 9301 + 49297) % 233280) / 233280;
      const rz = ((i * 5471 + 81919) % 233280) / 233280;
      const sc = 0.55 + ((i * 29) % 10) * 0.14;
      dummy.position.set(
        mapDef.bounds.minX + 2 + rx * (spanXm - 4),
        0.025,
        mapDef.bounds.minZ + 2 + rz * (spanZm - 4)
      );
      dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
      dummy.scale.set(sc * 1.35, sc * 0.55, sc);
      dummy.updateMatrix();
      chipInst.setMatrixAt(i, dummy.matrix);
    }
    chipInst.instanceMatrix.needsUpdate = true;
    this.mapGroup.add(chipInst);

    const boxGeo = new THREE.BoxGeometry(0.32, 0.24, 0.18);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.52, metalness: 0.65 });
    const boxCount = 10;
    const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, boxCount);
    for (let i = 0; i < boxCount; i++) {
      const edgeX = i % 2 === 0 ? mapDef.bounds.minX + 0.55 : mapDef.bounds.maxX - 0.55;
      const rz = (i + 0.5) / boxCount;
      dummy.position.set(edgeX, 1.35, mapDef.bounds.minZ + 4 + rz * (spanZm - 8));
      dummy.rotation.set(0, Math.PI * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boxInst.setMatrixAt(i, dummy.matrix);
    }
    boxInst.instanceMatrix.needsUpdate = true;
    this.mapGroup.add(boxInst);

    // Map-specific animated mechanical details (exhaust fans + server LEDs on Relay Spire / Iron Crossing)
    if (mapDef.id === 'relay' || mapDef.id === 'iron_crossing') {
      const fanHousingMat = new THREE.MeshStandardMaterial({ color: 0x252b34, roughness: 0.5, metalness: 0.78 });
      const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.8 });
      const ledColors = [0x22d3ee, 0x22c55e, 0xf59e0b];
      for (let i = 0; i < 3; i++) {
        const housing = new THREE.Group();
        housing.position.set(-14 + i * 14, 5.2, mapDef.bounds.minZ + 0.45);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 18), fanHousingMat);
        housing.add(rim);
        const rotor = new THREE.Group();
        for (let b = 0; b < 4; b++) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.02), fanBladeMat);
          blade.rotation.z = (b * Math.PI) / 2;
          blade.position.set(Math.sin(-(b * Math.PI) / 2) * 0.31, Math.cos((b * Math.PI) / 2) * 0.31, 0);
          rotor.add(blade);
        }
        housing.add(rotor);
        this.exhaustFans.push(rotor);
        this.mapGroup.add(housing);

        const ledHex = ledColors[i % ledColors.length];
        const ledMat = new THREE.MeshBasicMaterial({ color: ledHex });
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.04), ledMat);
        led.position.set(-12 + i * 12, 2.2, mapDef.bounds.maxZ - 0.3);
        this.mapGroup.add(led);
        this.serverLedMeshes.push({ mat: ledMat, phase: i * 1.7, baseHex: ledHex });
      }
    }

    // Build destructible props
    for (const d of mapDef.destructibles) {
      const group = buildDestructibleProp(d.kind, d.w, d.h, d.d, this.textures);
      group.position.set(d.x, d.y, d.z);
      this.mapGroup.add(group);
      const aabb = destructibleToAABB(d);
      this.colliders.push(aabb);
      this.destructibles.push({
        id: d.id,
        kind: d.kind,
        hp: d.hp,
        maxHp: d.hp,
        x: d.x,
        y: d.y,
        z: d.z,
        w: d.w,
        h: d.h,
        d: d.d,
        mesh: group,
        aabb,
        broken: false,
      });
    }

    // Accent lights (budgeted to max 5 point lights)
    const maxLights = Math.min(5, mapDef.accentLights.length);
    for (let i = 0; i < maxLights; i++) {
      const l = mapDef.accentLights[i];
      const pt = new THREE.PointLight(new THREE.Color(l.color), l.intensity, l.distance, 1.5);
      pt.position.set(l.x, l.y, l.z);
      this.mapGroup.add(pt);
      if (l.emergency) {
        this.emergencyLights.push({ light: pt, baseIntensity: l.intensity, phase: i * 1.9 });
      }
    }

    // Mode-specific world beacons
    if (this.matchConfig.mode === 'DOM') {
      for (const f of mapDef.domFlags) {
        const visual = buildDomFlagBeacon(f.id, f.radius);
        visual.group.position.set(f.x, f.y, f.z);
        this.mapGroup.add(visual.group);
        this.flagVisuals.push({ id: f.id, ...visual });
      }
    } else if (this.matchConfig.mode === 'HP' && mapDef.hardpoints.length > 0) {
      const hp0 = mapDef.hardpoints[0];
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.hardpointRing = new THREE.Mesh(new THREE.RingGeometry(hp0.radius - 0.25, hp0.radius, 40), ringMat);
      this.hardpointRing.rotation.x = -Math.PI / 2;
      this.hardpointRing.position.set(hp0.x, hp0.y + 0.06, hp0.z);
      this.mapGroup.add(this.hardpointRing);
    } else if (this.matchConfig.mode === 'SURVIVAL') {
      // Wall-buy glowing plaques
      for (const wb of mapDef.wallBuys) {
        const plaque = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.42, 0.08),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.8 })
        );
        plaque.position.set(wb.x, wb.y, wb.z);
        plaque.rotation.y = wb.rotY;
        this.mapGroup.add(plaque);
        this.interactMarkers.push(plaque);
      }
      // Mystery Relay Weapon Crate
      if (mapDef.mysteryCratePos) {
        const crate = new THREE.Group();
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 0.9, 0.95),
          new THREE.MeshStandardMaterial({ color: 0x1b3a4b, emissive: 0x0e7490, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.65 })
        );
        box.position.y = 0.45;
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.3, 14, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })
        );
        beam.position.y = 7.4;
        crate.add(box, beam);
        crate.position.set(mapDef.mysteryCratePos.x, mapDef.mysteryCratePos.y, mapDef.mysteryCratePos.z);
        this.mapGroup.add(crate);
      }

      // Perk Terminals
      for (const pt of mapDef.perkTerminals) {
        const term = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 2.0, 0.7),
          new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            emissive: new THREE.Color(PERKS[pt.perkId].accentHex),
            emissiveIntensity: 0.6,
            roughness: 0.35,
            metalness: 0.7,
          })
        );
        term.position.set(pt.x, pt.y + 1.0, pt.z);
        this.mapGroup.add(term);
      }
    }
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

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.loop(performance.now()));
    } else {
      this.frameId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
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
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 75);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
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

    this.renderer.render(this.scene, this.camera);
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
    this.lastFrameMs = this.lastFrameMs * 0.85 + Math.min(100, rawDt * 1000) * 0.15;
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
    // Static Surge storm atmosphere, sheet lightning, and delayed thunder
    const atmo = this.atmosphere.step(dt, this.staticSurgeActive);
    this.lightningFlash = atmo.lightningFlash;
    if (atmo.thunderDue) {
      this.sound.playThunder(atmo.thunderDue.intensity);
    }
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

    // Scorestreaks ticking
    if (this.reconDroneSec > 0) {
      this.reconDroneSec = Math.max(0, this.reconDroneSec - dt);
      this.minimapSweepAngle += dt * 3.1;
      if (this.reconDroneMesh) {
        const ang = this.matchElapsed * 0.55;
        this.reconDroneMesh.position.set(Math.cos(ang) * 26, 21, Math.sin(ang) * 26);
        this.reconDroneMesh.rotation.y = -ang;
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
    else if (this.matchConfig.mode === 'SURVIVAL') this.stepSurvival(dt);
    else if (this.matchConfig.mode === 'RANGE') this.stepRangeTargets(dt);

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
      this.killcamBuffer.pushFrame(this.matchElapsed, snaps);
    }

    // Prune aged popups / damage indicators
    const now = performance.now();
    this.damageIndicators = this.damageIndicators.filter((d) => now - d.timestamp < 950);
    this.popups = this.popups.filter((p) => now - p.timestamp < 2400);
    this.killfeed = this.killfeed.filter((k) => now - k.timestamp < 6500);

    // Check match end conditions
    if (this.matchConfig.mode !== 'RANGE' && this.matchConfig.mode !== 'SURVIVAL') {
      if (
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
      // Drone targeting pan with WASD
      const panSpeed = 24;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.dronePos.z -= panSpeed * dt;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.dronePos.z += panSpeed * dt;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.dronePos.x -= panSpeed * dt;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.dronePos.x += panSpeed * dt;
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
    const moveFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const wantsSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && moveFwd > 0 && !this.mouseDownRight && !this.adsToggleState;
    const isAdsWanted = this.settings.toggleAds ? this.adsToggleState : this.mouseDownRight;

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
        const wantsCrouch = this.keys.has('KeyC') || this.keys.has('ControlLeft');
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
    if (moveRes.canMantle && this.keys.has('Space') && moveFwd > 0) {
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

    // Smooth ADS progress
    const adsRate = 1000 / stats.adsTimeMs;
    const targetAds = isAdsWanted && !wantsSprint ? 1 : 0;
    this.adsProgress = THREE.MathUtils.damp(this.adsProgress, targetAds, adsRate * 2.2, dt);

    // Lean input (Q / E)
    this.leanInput = (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);

    // Reload timer
    if (p.reloading) {
      p.reloadTimer -= dt;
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
    } else if (this.mouseDownLeft && !p.reloading && this.viewmodelSwapTimer <= 0 && this.grenadeCookTimer < 0) {
      const def = WEAPONS[p.weaponId];
      if (!def.isSemiAuto && p.fireCooldown <= 0) {
        if (def.baseStats.burstCount > 1) {
          this.firePlayerWeapon();
          p.burstQueue = def.baseStats.burstCount - 1;
          p.burstTimer = 60 / stats.fireRateRpm;
          p.fireCooldown = def.baseStats.burstDelayMs / 1000;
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
    const holdingBreath = isSnipScoped && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));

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
      shakeScale: this.settings.screenShakeScale,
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
      if (this.rapidFireHeat > 0) {
        this.rapidFireHeat = Math.max(0, this.rapidFireHeat - dt * 0.85);
        if (this.rapidFireHeat > 1.35 && this.viewmodel.weaponRig?.muzzlePoint && Math.random() < dt * 7) {
          this.viewmodel.weaponRig.muzzlePoint.getWorldPosition(_vecA);
          this.particles.spawnBarrelSmoke({ x: _vecA.x, y: _vecA.y, z: _vecA.z });
        }
      }

      this.viewmodelSwapTimer = Math.max(0, this.viewmodelSwapTimer - dt);
      this.viewmodelInspectTimer = Math.max(0, this.viewmodelInspectTimer - dt);
      this.viewmodelMeleeTimer = Math.max(0, this.viewmodelMeleeTimer - dt);

      const hipPos = this.cameraMode === 'BODYCAM' ? { x: 0.12, y: -0.22, z: -0.28 } : { x: 0.19, y: -0.175, z: -0.34 };
      const opticOff = this.viewmodel.weaponRig?.opticAnchor ?? new THREE.Vector3(0, 0.06, 0);
      const adsPos = { x: -opticOff.x, y: -opticOff.y, z: -0.22 };

      this.viewmodel.root.position.set(
        THREE.MathUtils.lerp(hipPos.x, adsPos.x, this.adsProgress) + this.swayX * (1 - this.adsProgress * 0.72) * weightLag,
        THREE.MathUtils.lerp(hipPos.y, adsPos.y, this.adsProgress) +
          this.swayY * (1 - this.adsProgress * 0.72) * weightLag +
          rigOut.bobOffset * 0.45 +
          rigOut.landingOffset * 0.35 -
          this.viewmodelSwapTimer * 0.35,
        THREE.MathUtils.lerp(hipPos.z, adsPos.z, this.adsProgress) + this.viewmodelRecoilZ
      );

      let rotX = this.vmKickPitch;
      let rotY = 0;
      let rotZ = 0;
      let magOffsetY = 0;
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
      // Staged reload choreography: drop mag -> insert fresh mag -> bolt slap
      if (p.reloading) {
        const rp = THREE.MathUtils.clamp(1 - p.reloadTimer / Math.max(0.2, stats.reloadTimeSec), 0, 1);
        if (rp < 0.28) {
          const k = rp / 0.28;
          rotX -= k * 0.36;
          rotZ += k * 0.42;
          magOffsetY = -k * 0.24;
        } else if (rp < 0.7) {
          const k = (rp - 0.28) / 0.42;
          rotX -= 0.36 + Math.sin(k * Math.PI) * 0.08;
          rotZ += 0.42 - k * 0.1;
          magOffsetY = -0.24 * (1 - k);
        } else {
          const k = (rp - 0.7) / 0.3;
          rotX -= 0.36 * (1 - k);
          rotZ += 0.32 * (1 - k);
          boltPull = Math.sin(k * Math.PI) * 0.065;
        }
      }
      if (Math.abs(rigOut.leanAmount) > 0.1 && this.adsProgress > 0.3) {
        rotZ += rigOut.leanAmount * 0.35;
      }
      this.viewmodel.weaponPivot.rotation.set(rotX, rotY, rotZ);

      if (this.viewmodel.weaponRig?.boltGroup) {
        this.viewmodel.weaponRig.boltGroup.position.z = boltPull;
      }
      if (this.viewmodel.weaponRig?.magazineGroup) {
        this.viewmodel.weaponRig.magazineGroup.position.y = magOffsetY;
      }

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

    if (p.ammo <= 0) {
      this.startReload();
      return;
    }

    p.ammo--;
    if (this.activeSlot === 'primary') this.primaryAmmo = p.ammo;
    else this.secondaryAmmo = p.ammo;

    p.fireCooldown = 60 / stats.fireRateRpm;
    p.lastFireTime = this.matchElapsed;
    p.lastShotPos = { ...p.pos };
    this.playerShotCounter++;
    this.rapidFireHeat = Math.min(3.5, this.rapidFireHeat + 0.55);
    this.vmKickZVel += 1.08;
    this.vmKickPitchVel += def.recoilPitch * 16;
    this.vmBoltZ = 0.056;
    this.viewmodelFlashTimer = stats.suppressed ? 0.025 : 0.05;

    const recoilMult = 1 - (stats.recoilControl - 50) * 0.008;
    this.cameraRig.addRecoil(
      def.recoilPitch * recoilMult,
      (Math.random() - 0.35) * def.recoilYaw * recoilMult
    );

    const indoor = this.isPositionIndoor(p.pos);
    this.sound.playGunshot(def.weaponClass, stats.suppressed, indoor, 1.0);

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
        this.particles.spawnCasing({ x: _vecB.x, y: _vecB.y, z: _vecB.z }, { x: _vecC.x, y: _vecC.y, z: _vecC.z });
        this.sound.playCasingClink(this.lastCasingGround, 0.36 + Math.random() * 0.14);
      }
    }

    const baseSpread = THREE.MathUtils.lerp(stats.hipSpread, stats.adsSpread, this.adsProgress);
    const spreadRad = THREE.MathUtils.degToRad(baseSpread * (p.stance === 'prone' ? 0.65 : p.stance === 'crouch' ? 0.85 : 1.0));

    for (let pel = 0; pel < stats.pellets; pel++) {
      const sx = (Math.random() - 0.5) * 2 * spreadRad;
      const sy = (Math.random() - 0.5) * 2 * spreadRad;
      const dir = new THREE.Vector3(camDir.x, camDir.y, camDir.z);
      dir.x += sx;
      dir.y += sy;
      dir.normalize();
      this.resolveBallisticShot(
        p,
        camOrigin,
        { x: dir.x, y: dir.y, z: dir.z },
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
      const dest = this.destructibles.find((d) => d.id === worldHit.aabb.destructibleId && !d.broken);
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
    } else if (worldHit?.aabb.penetrable && stats.penetrationPower > 0.5) {
      wallbangApplied = true;
      endDist = maxDist;
    }

    // Firing Range targets
    if (this.matchConfig.mode === 'RANGE' && shooter.isPlayer) {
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
          this.rangeLastDamage = dmg;
          this.rangeLastZone = zone;
          this.rangeLastDistance = Math.round(hit.distance);
          this.rangeHits++;
          if (zone === 'head') this.rangeHeadshots++;
          this.rangeDamageLog.push({ t: this.matchElapsed, dmg });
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
        if (passDist < 2.4 && passDist > 0.25) {
          this.sound.playBulletWhiz(1 - passDist / 2.4, { x: cx, y: cy, z: cz });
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
    this.killcamBuffer.recordShot({
      t: this.matchElapsed,
      ox: muzzlePos.x,
      oy: muzzlePos.y,
      oz: muzzlePos.z,
      tx: endPos.x,
      ty: endPos.y,
      tz: endPos.z,
      shooterId: shooter.id,
    });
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
    dest.hp -= dmg;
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
    victim.hp -= amount;
    victim.lastHitTime = this.matchElapsed;
    if (attacker) victim.lastAttackerId = attacker.id;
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
      if (this.matchConfig.mode === 'SURVIVAL' && !killedNow) {
        this.credits += 15;
      }
    }

    if (victim.hp > 0) return false;

    // Elimination!
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.streakPoints = 0;
    victim.koTimer = 0.45;
    victim.respawnTimer = 3.6;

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
        if (this.matchConfig.mode === 'SURVIVAL') {
          this.credits += isHeadshot ? 120 : victim.infectedType === 'brute' ? 180 : 80;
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

      if (this.matchConfig.mode === 'TDM') {
        if (attacker.faction === 'helio') this.scoreHelio++;
        else this.scoreBrine++;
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
    this.phase = isFinal ? 'final_killcam' : 'killcam';
    this.killcamFrames = frames;
    this.killcamT = frames[0].t;
    this.killcamDuration = frames[frames.length - 1].t - frames[0].t;
    this.killcamRate = isFinal ? 0.5 : 0.75;
    this.killcamKillerId = killer.id;
    this.killcamKillerName = killer.name;
    this.killcamKillerFaction = killer.faction;
    this.killcamWeaponName = weaponCode;
    this.killcamIsHeadshot = isHeadshot;
    this.killcamPlayedShots.clear();
    if (this.viewmodel) this.viewmodel.root.visible = false;
  }

  private beginFinalKillcam(): void {
    if (this.phase === 'final_killcam' || this.phase === 'ended') return;
    const latest = this.killfeed[0];
    const killer = this.actors.find((a) => a.name === latest?.killerName) ?? this.actors[0];
    this.startKillcam(killer, latest?.weaponCode ?? 'AR-41', Boolean(latest?.isHeadshot), true);
  }

  private stepKillcamPlayback(dt: number): void {
    if (this.killcamFrames.length === 0) {
      if (this.phase === 'final_killcam') this.finalizeMatch();
      else this.finishKillcamAndRespawn();
      return;
    }
    this.killcamT += dt * this.killcamRate;
    const sample = this.killcamBuffer.sampleAt(this.killcamFrames, this.killcamT);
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
        actor.rig.root.visible = eA.alive && eA.id !== this.killcamKillerId;
        actor.rig.root.position.set(lx, ly, lz);
        actor.rig.root.rotation.y = yaw;
      }

      if (eA.id === this.killcamKillerId) {
        this.camera.position.set(lx, ly + getEyeOffset(eA.stance), lz);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(pitch, yaw, 0);
        this.camera.fov = 68;
        this.camera.updateProjectionMatrix();
      }
    }

    // Spawn recorded tracers
    for (const f of this.killcamFrames) {
      if (f.t <= this.killcamT && !this.killcamPlayedShots.has(f.t)) {
        this.killcamPlayedShots.add(f.t);
        for (const s of f.shots) {
          this.particles.spawnTracer({ x: s.ox, y: s.oy, z: s.oz }, { x: s.tx, y: s.ty, z: s.tz }, s.shooterId !== 'player', 0.25);
        }
      }
    }

    const lastT = this.killcamFrames[this.killcamFrames.length - 1].t;
    if (this.killcamT >= lastT) {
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
    this.callbacks.onMatchEnd(summary, this.matchWeaponKillsDelta);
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
      bot.yaw += yawDiff * Math.min(1, diff.aimSpeed * dt);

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

      if (bot.archetype === 'rusher' && distToTarget > 9) {
        moveX += (dx / distToTarget) * diff.strafeSpeed * 0.85;
        moveZ += (dz / distToTarget) * diff.strafeSpeed * 0.85;
      } else if (bot.archetype === 'breacher' && distToTarget > 12) {
        moveX += (dx / distToTarget) * diff.strafeSpeed * 0.55;
        moveZ += (dz / distToTarget) * diff.strafeSpeed * 0.55;
      } else if (bot.archetype === 'marksman' && distToTarget < 14) {
        moveX -= (dx / distToTarget) * diff.strafeSpeed * 0.65;
        moveZ -= (dz / distToTarget) * diff.strafeSpeed * 0.65;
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
          bot.gaitPhase += speed * dt * 1.45;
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

    let goalPos: Vec3 | null = null;
    if (this.matchConfig.mode === 'DOM') {
      const f = this.currentMapDef.domFlags[Math.floor(Math.random() * this.currentMapDef.domFlags.length)];
      goalPos = { x: f.x, y: f.y, z: f.z };
    } else if (this.matchConfig.mode === 'HP' && this.currentMapDef.hardpoints.length > 0) {
      const hp = this.currentMapDef.hardpoints[this.hpIndex % this.currentMapDef.hardpoints.length];
      goalPos = { x: hp.x, y: hp.y, z: hp.z };
    } else if (this.matchConfig.mode === 'SURVIVAL' && this.player) {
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
    const dir = new THREE.Vector3(tgtPos.x - origin.x, tgtPos.y - origin.y, tgtPos.z - origin.z).normalize();
    const sRad = THREE.MathUtils.degToRad(spreadDeg);
    dir.x += (Math.random() - 0.5) * 2 * sRad;
    dir.y += (Math.random() - 0.5) * 2 * sRad;
    dir.z += (Math.random() - 0.5) * 2 * sRad;
    dir.normalize();

    if (this.player) {
      const dToPlayer = Math.hypot(bot.pos.x - this.player.pos.x, bot.pos.z - this.player.pos.z);
      if (dToPlayer < 52) {
        this.sound.playGunshot(
          def.weaponClass,
          false,
          this.isPositionIndoor(bot.pos),
          Math.max(0.08, 1 - dToPlayer / 52) * 0.65,
          { x: bot.pos.x, y: bot.pos.y + 1.45, z: bot.pos.z }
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
    for (const f of this.currentMapDef.domFlags) {
      let helioCount = 0;
      let brineCount = 0;
      for (const a of this.actors) {
        if (!a.alive) continue;
        if (Math.hypot(a.pos.x - f.x, a.pos.z - f.z) <= f.radius) {
          if (a.faction === 'helio') helioCount++;
          else brineCount++;
        }
      }
      if (helioCount > 0 && brineCount > 0) {
        this.domOwners[f.id] = 'contested';
      } else if (helioCount > 0) {
        this.domProgress[f.id] = Math.min(1, this.domProgress[f.id] + dt * 0.28 * helioCount);
        if (this.domProgress[f.id] >= 1 && this.domOwners[f.id] !== 'helio') {
          this.domOwners[f.id] = 'helio';
          if (this.player && Math.hypot(this.player.pos.x - f.x, this.player.pos.z - f.z) <= f.radius) {
            this.player.captures++;
            this.player.score += 200;
            this.player.streakPoints += 150;
            this.pushPopup(`FLAG ${f.id} SECURED`, 200, 'cyan');
          }
          this.announce(`Flag ${f.id} secured.`);
        }
      } else if (brineCount > 0) {
        this.domProgress[f.id] = Math.max(-1, this.domProgress[f.id] - dt * 0.28 * brineCount);
        if (this.domProgress[f.id] <= -1 && this.domOwners[f.id] !== 'brine') {
          this.domOwners[f.id] = 'brine';
          this.announce(`Enemy captured Flag ${f.id}.`);
        }
      }
    }

    this.domTickAccum += dt;
    if (this.domTickAccum >= 1.25) {
      this.domTickAccum = 0;
      for (const f of this.currentMapDef.domFlags) {
        if (this.domOwners[f.id] === 'helio') this.scoreHelio += 2;
        else if (this.domOwners[f.id] === 'brine') this.scoreBrine += 2;
      }
    }
  }

  private stepHardpoint(dt: number): void {
    const hps = this.currentMapDef.hardpoints;
    if (hps.length === 0) return;
    this.hpTimer -= dt;
    if (this.hpTimer <= 0) {
      this.hpIndex = (this.hpIndex + 1) % hps.length;
      this.hpTimer = 45;
      const hp = hps[this.hpIndex];
      if (this.hardpointRing) this.hardpointRing.position.set(hp.x, hp.y + 0.06, hp.z);
      this.announce(`Hardpoint relocated to ${hp.label}.`);
    }
    const active = hps[this.hpIndex];
    let helio = 0;
    let brine = 0;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (Math.hypot(a.pos.x - active.x, a.pos.z - active.z) <= active.radius) {
        if (a.faction === 'helio') helio++;
        else brine++;
      }
    }
    this.hpTickAccum += dt;
    if (this.hpTickAccum >= 0.7) {
      this.hpTickAccum = 0;
      if (helio > 0 && brine === 0) this.scoreHelio += 2;
      else if (brine > 0 && helio === 0) this.scoreBrine += 2;
    }
  }

  private stepSurvival(dt: number): void {
    const aliveInf = this.actors.filter((a) => a.isInfected && a.alive).length;
    if (this.waveIntermission > 0) {
      this.waveIntermission -= dt;
      if (this.waveIntermission <= 0) {
        this.wave++;
        this.waveSpawnRemaining = 5 + this.wave * 3;
        this.waveSpawnTimer = 0.5;
        this.announce(`Wave ${this.wave} incoming.`);
        this.pushPopup(`WAVE ${this.wave}`, 250, 'amber');
        this.credits += 200;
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
    const cutoff = this.matchElapsed - 4.0;
    this.rangeDamageLog = this.rangeDamageLog.filter((e) => e.t >= cutoff);
  }

  private stepGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 18 * dt;
      const nx = g.pos.x + g.vel.x * dt;
      const ny = g.pos.y + g.vel.y * dt;
      const nz = g.pos.z + g.vel.z * dt;
      if (ny <= 0.12) {
        g.pos.y = 0.12;
        g.vel.y = Math.abs(g.vel.y) * 0.42;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
        g.bounces++;
      } else {
        g.pos.y = ny;
      }
      g.pos.x = THREE.MathUtils.clamp(nx, this.currentMapDef.bounds.minX + 0.5, this.currentMapDef.bounds.maxX - 0.5);
      g.pos.z = THREE.MathUtils.clamp(nz, this.currentMapDef.bounds.minZ + 0.5, this.currentMapDef.bounds.maxZ - 0.5);
      g.mesh.position.set(g.pos.x, g.pos.y, g.pos.z);

      if (g.fuse <= 0) {
        this.detonateGrenade(g);
        this.dynamicGroup.remove(g.mesh);
        this.grenades.splice(i, 1);
      }
    }
  }

  private isSmokeOccluded(a: Vec3, b: Vec3): boolean {
    if (this.smokeZones.length === 0) return false;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    if (abLenSq < 1e-4) return false;
    for (const s of this.smokeZones) {
      const t = Math.max(0, Math.min(1, ((s.x - a.x) * abx + (s.y - a.y) * aby + (s.z - a.z) * abz) / abLenSq));
      const cx = a.x + abx * t;
      const cy = a.y + aby * t;
      const cz = a.z + abz * t;
      const distSq = (cx - s.x) ** 2 + (cy - s.y) ** 2 + (cz - s.z) ** 2;
      if (distSq <= s.radius * s.radius) return true;
    }
    return false;
  }

  private detonateGrenade(g: ThrownGrenade): void {
    const owner = this.actors.find((a) => a.id === g.ownerId) ?? null;
    if (g.kind === 'smoke') {
      this.particles.spawnSmokeCloud(g.pos, 14);
      this.smokeZones.push({ x: g.pos.x, y: g.pos.y + 1.4, z: g.pos.z, radius: 4.8, remaining: 11.0 });
      return;
    }
    if (g.kind === 'flash') {
      const distP = this.player ? Math.hypot(this.player.pos.x - g.pos.x, this.player.pos.z - g.pos.z) : 10;
      this.sound.playExplosion(0.45, g.pos);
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
    this.sound.playExplosion(Math.max(0.25, 1 - distP / 45), g.pos);
    this.particles.spawnExplosion(g.pos, 6);
    if (this.player && distP < 18) {
      this.cameraRig.addShake(Math.max(0.15, (1 - distP / 18) * 0.7));
      if (distP < 12) {
        const conc = (1 - distP / 12) * 0.85;
        this.sound.triggerConcussion(conc);
        this.concussionAlpha = Math.max(this.concussionAlpha, conc);
      }
    }

    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.faction === g.faction && !a.isPlayer) continue;
      const d = Math.hypot(a.pos.x - g.pos.x, a.pos.z - g.pos.z);
      if (d < 6.8) {
        let dmg = (1 - d / 6.8) * 145;
        if (a.isPlayer && this.hasPlayerPerk('reactive_weave')) dmg *= 0.55;
        this.applyDamage(a, Math.round(dmg), owner, 'FRAG', false, false, false, false);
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

      let best: CombatActor | null = null;
      let bestDist = 26;
      for (const a of this.actors) {
        if (!a.alive || a.faction === t.faction) continue;
        const d = Math.hypot(a.pos.x - t.pos.x, a.pos.z - t.pos.z);
        if (d < bestDist && hasLineOfSight({ x: t.pos.x, y: t.pos.y + 1.1, z: t.pos.z }, { x: a.pos.x, y: a.pos.y + 1.1, z: a.pos.z }, this.colliders)) {
          bestDist = d;
          best = a;
        }
      }

      if (best) {
        const ang = Math.atan2(-(best.pos.x - t.pos.x), -(best.pos.z - t.pos.z));
        t.yaw = ang;
        t.rig.head.rotation.y = ang;
        if (t.fireCooldown <= 0) {
          t.fireCooldown = 0.22;
          t.rig.muzzlePoint.getWorldPosition(_vecA);
          const owner = this.actors.find((a) => a.id === t.ownerId) ?? null;
          this.particles.spawnTracer({ x: _vecA.x, y: _vecA.y, z: _vecA.z }, { x: best.pos.x, y: best.pos.y + 1.1, z: best.pos.z }, false, 0.1);
          this.sound.playGunshot('AR', false, false, 0.4);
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
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.y -= 78 * dt;
      r.mesh.position.set(r.target.x, r.y, r.target.z);
      if (r.y <= 0) {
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
          if (d < 10.5) {
            this.applyDamage(a, Math.round((1 - d / 10.5) * 260), owner, 'ORBITAL', false, false, false, true);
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
    }
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.032) % 1;
      this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * 0.018) % 1;
    }
    if (this.dustPoints && this.dustBaseY) {
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.dustBaseY.length; i++) {
        posAttr.setY(i, this.dustBaseY[i] + Math.sin(this.dustPhase * 0.55 + i * 0.7) * 0.35);
      }
      posAttr.needsUpdate = true;
      const mat = this.dustPoints.material as THREE.PointsMaterial;
      mat.opacity = this.staticSurgeActive ? 0.62 : 0.38;
    }
    if (this.rainLines && this.rainPositions) {
      this.rainLines.visible = this.staticSurgeActive;
      if (this.staticSurgeActive) {
        const attr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = this.rainPositions;
        const fall = dt * 26;
        for (let i = 0; i < arr.length; i += 6) {
          let y = arr[i + 1] - fall;
          if (y < 0.2) y = 18;
          arr[i + 1] = y;
          arr[i + 4] = y - 0.92;
        }
        attr.needsUpdate = true;
      }
    }
    for (let i = 0; i < this.exhaustFans.length; i++) {
      this.exhaustFans[i].rotation.z += dt * (2.6 + i * 0.5);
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
      fog.color.lerp(new THREE.Color(targetFogHex), dt * 2.2);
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

    if (this.phase === 'live') {
      for (const a of this.actors) {
        if (a.isPlayer || !a.rig) continue;
        if (!a.alive) {
          a.rig.root.visible = a.koTimer > 0;
          a.rig.root.rotation.x = THREE.MathUtils.lerp(a.rig.root.rotation.x, -Math.PI * 0.45, dt * 10);
          continue;
        }
        a.rig.root.visible = true;
        a.rig.root.rotation.x = 0;
        a.rig.root.position.set(a.pos.x, a.pos.y, a.pos.z);
        a.rig.root.rotation.y = a.yaw;
        const swing = 0.55;
        a.rig.leftLeg.rotation.x = Math.sin(a.gaitPhase) * swing;
        a.rig.rightLeg.rotation.x = -Math.sin(a.gaitPhase) * swing;
        a.rig.hips.position.y = a.stance === 'crouch' ? 0.62 : 0.9;
        a.hitFlinch = Math.max(0, a.hitFlinch - dt * 6.5);
        const peekLean = a.targetId ? a.strafeDir * 0.14 : 0;
        a.rig.torso.rotation.z = THREE.MathUtils.lerp(a.rig.torso.rotation.z, peekLean, dt * 8);
        a.rig.torso.rotation.x = -a.hitFlinch * 0.24;
        a.rig.head.rotation.x = -a.hitFlinch * 0.34;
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
    if (p.ammo >= stats.magSize || p.reserveAmmo <= 0) return;
    p.reloading = true;
    p.reloadTimer = stats.reloadTimeSec;
    this.sound.playReloadClick('out');
  }

  private finishReload(): void {
    const p = this.player;
    if (!p) return;
    const stats = this.getPlayerWeaponStats();
    const need = stats.magSize - p.ammo;
    const take = Math.min(need, p.reserveAmmo);
    p.ammo += take;
    p.reserveAmmo -= take;
    p.reloading = false;
    if (this.activeSlot === 'primary') {
      this.primaryAmmo = p.ammo;
      this.primaryReserve = p.reserveAmmo;
    } else {
      this.secondaryAmmo = p.ammo;
      this.secondaryReserve = p.reserveAmmo;
    }
    this.sound.playReloadClick('in');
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
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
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
    if (this.matchConfig.mode !== 'SURVIVAL' || !this.player || !this.player.alive) return false;
    const prompt = this.getSurvivalInteractPrompt();
    if (!prompt) return false;
    if (this.credits < (prompt.cost ?? 0)) return false;

    const p = this.player;
    for (const wb of this.currentMapDef.wallBuys) {
      if (Math.hypot(p.pos.x - wb.x, p.pos.z - wb.z) < 3.0) {
        this.credits -= wb.cost;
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
    if (mc && this.credits >= 950 && Math.hypot(p.pos.x - mc.x, p.pos.z - mc.z) < 3.0) {
      this.credits -= 950;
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
        this.credits -= pt.cost;
        this.purchasedPerks.add(pt.perkId);
        this.sound.playUiCue('streak');
        this.pushPopup(`PERK ACTIVE: ${pt.label}`, 0, 'cyan');
        return true;
      }
    }
    return false;
  }

  private getSurvivalInteractPrompt(): GameHUDState['interactPrompt'] {
    if (this.matchConfig.mode !== 'SURVIVAL' || !this.player || !this.player.alive) return null;
    const p = this.player;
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
      if (e.code === 'Space' || e.code === 'KeyF') this.skipKillcam();
      return;
    }

    const wasHeld = this.keys.has(e.code);
    this.keys.add(e.code);
    const p = this.player;
    if (!p || !p.alive) return;

    if (!wasHeld) {
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        const now = performance.now();
        if (now - this.lastShiftTap < 320 && this.tacSprintEnergy > 0.25) {
          this.tacSprinting = true;
        }
        this.lastShiftTap = now;
      } else if (e.code === 'KeyR') {
        this.startReload();
      } else if (e.code === 'Space') {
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
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        const horiz = Math.hypot(p.vel.x, p.vel.z);
        if ((this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && horiz > 5.2 && this.slideTimer <= 0) {
          this.slideTimer = 0.55;
          const len = Math.max(0.01, horiz);
          this.slideDir = { x: p.vel.x / len, y: 0, z: p.vel.z / len };
          this.sound.playFootstep('concrete', true, this.staticSurgeActive);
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
      } else if (e.code === 'KeyZ') {
        if (p.stance === 'prone') {
          if (canStand(p.pos, 0.38, getStanceHeight('stand'), this.colliders)) {
            p.stance = 'stand';
            this.sound.playClothRustle(0.055);
          }
        } else {
          p.stance = 'prone';
          this.sound.playClothRustle(0.055);
        }
      } else if (e.code === 'Digit1') {
        this.swapWeaponSlot('primary');
      } else if (e.code === 'Digit2') {
        this.swapWeaponSlot('secondary');
      } else if (e.code === 'KeyV') {
        this.toggleCameraMode();
      } else if (e.code === 'KeyB') {
        this.cameraMode = this.cameraMode === 'BODYCAM' ? 'FPP' : 'BODYCAM';
        if (p.rig) p.rig.root.visible = false;
      } else if (e.code === 'KeyX') {
        this.shoulderSide = this.shoulderSide === 1 ? -1 : 1;
      } else if (e.code === 'KeyF') {
        this.performMelee();
      } else if (e.code === 'KeyI') {
        this.viewmodelInspectTimer = 2.2;
      } else if (e.code === 'KeyG') {
        if (this.grenadesLeft > 0) this.grenadeCookTimer = 0;
      } else if (e.code === 'Digit4') {
        this.throwTactical();
      } else if (e.code === 'Digit5') {
        this.triggerScorestreak('recon_drone');
      } else if (e.code === 'Digit6') {
        this.triggerScorestreak('auto_turret');
      } else if (e.code === 'Digit7') {
        this.triggerScorestreak('orbital_strike');
      } else if (e.code === 'KeyT') {
        this.tryInteractSurvival();
      } else if (e.code === 'KeyM') {
        const nextVol = this.settings.masterVolume > 0.05 ? 0 : 0.72;
        this.updateSettings({ ...this.settings, masterVolume: nextVol });
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyG' && this.grenadeCookTimer >= 0) {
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
        if (def.isSemiAuto && this.player.fireCooldown <= 0 && !this.player.reloading) {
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
  }

  private buildScoreboard(): EntityScoreEntry[] {
    return this.actors
      .filter((a) => !a.isInfected)
      .map((a) => ({
        id: a.id,
        name: a.name,
        faction: a.faction,
        isPlayer: a.isPlayer,
        kills: a.kills,
        deaths: a.deaths,
        assists: a.assists,
        score: a.score,
        captures: a.captures,
        headshots: a.headshots,
        alive: a.alive,
        streak: a.streak,
        archetype: a.isPlayer ? undefined : a.archetype,
      }))
      .sort((a, b) => b.score - a.score || b.kills - a.kills);
  }

  private projectWorldMarker(id: string, pos: Vec3, label: string, color: WorldMarkerHUD['color'], sublabel?: string): WorldMarkerHUD | null {
    if (!this.player) return null;
    _proj.set(pos.x, pos.y, pos.z);
    _proj.project(this.camera);
    if (_proj.z < -1 || _proj.z > 1) return null;
    const sx = (_proj.x + 1) * 0.5;
    const sy = (-_proj.y + 1) * 0.5;
    if (sx < -0.05 || sx > 1.05 || sy < -0.05 || sy > 1.05) return null;
    const distance = Math.round(Math.hypot(pos.x - this.player.pos.x, pos.z - this.player.pos.z));
    return { id, label, sx, sy, distance, color, sublabel };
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

    // Nearest frag warning
    let grenadeWarning: GameHUDState['grenadeWarning'] = null;
    for (const g of this.grenades) {
      if (g.kind === 'frag') {
        const d = Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z);
        if (d < 9.5) {
          _proj.set(g.pos.x, g.pos.y + 0.3, g.pos.z).project(this.camera);
          grenadeWarning = {
            sx: THREE.MathUtils.clamp((_proj.x + 1) * 0.5, 0.12, 0.88),
            sy: THREE.MathUtils.clamp((-_proj.y + 1) * 0.5, 0.15, 0.85),
            distance: Math.round(d),
          };
          break;
        }
      }
    }

    const killcam: KillcamHUDState | null =
      this.phase === 'killcam' || this.phase === 'final_killcam'
        ? {
            active: true,
            isFinal: this.phase === 'final_killcam',
            killerName: this.killcamKillerName,
            killerFaction: this.killcamKillerFaction,
            weaponName: this.killcamWeaponName,
            isHeadshot: this.killcamIsHeadshot,
            timeRemaining: Math.max(0, (this.killcamFrames[this.killcamFrames.length - 1]?.t ?? 0) - this.killcamT),
            duration: this.killcamDuration,
            playbackRate: this.killcamRate,
            canSkip: this.phase === 'killcam',
          }
        : null;

    const totalDps = Math.round(this.rangeDamageLog.reduce((s, e) => s + e.dmg, 0) / 4);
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
      sprinting: this.tacSprinting || ((this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && Math.hypot(p.vel.x, p.vel.z) > 4),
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
      reloadProgress: p.reloading ? 1 - Math.max(0, p.reloadTimer / stats.reloadTimeSec) : 0,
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
        this.matchConfig.mode === 'RANGE'
          ? {
              lastDamage: this.rangeLastDamage,
              lastZone: this.rangeLastZone,
              lastDistance: this.rangeLastDistance,
              dps: totalDps,
              hits: this.rangeHits,
              headshots: this.rangeHeadshots,
            }
          : null,
      isSniperScoped,
      holdingBreath: isSniperScoped && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')),
      barrelObstructed: this.barrelObstructed,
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
      snapshotTime: performance.now(),
    });
  }

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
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
    this.textures.dispose();
    this.sound.dispose();
    this.renderer.dispose();
  }
}
