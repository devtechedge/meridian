import * as THREE from 'three';
import { AABB, CameraMode, Vec3 } from '../types';
import { raycastWorld } from './Physics';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _eye = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export interface CameraRigInput {
  playerPos: Vec3;
  eyeHeight: number;
  yaw: number;
  pitch: number;
  mode: CameraMode;
  shoulderSide: 1 | -1;
  leanTarget: number; // -1..1
  adsProgress: number; // 0..1
  sprinting: boolean;
  tacSprinting: boolean;
  sliding: boolean;
  baseFov: number;
  opticZoomFov: number;
  speedRatio: number;
  moveTime: number;
  dt: number;
  colliders: AABB[];
  dronePos?: Vec3;
  droneYaw?: number;
}

/**
 * Ocular Multi-Angle Rig supporting FPP, Corner Lean, TPP Over-the-Shoulder (with anti-clipping
 * spring-arm raycast), Bodycam, Drone/Orbital Strike, and Killcam framing.
 */
export class CameraRig {
  public recoilPitch = 0;
  public recoilYaw = 0;
  public recoilPitchVel = 0;
  public recoilYawVel = 0;
  public trauma = 0;
  public currentLean = 0;
  public currentTppBlend = 0;
  public currentShoulder = 1;
  public currentFov = 80;

  public addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitchVel += pitchKick * 16;
    this.recoilYawVel += yawKick * 12;
    this.trauma = Math.min(1, this.trauma + Math.min(0.28, pitchKick * 3.5));
  }

  public addShake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public reset(): void {
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.recoilPitchVel = 0;
    this.recoilYawVel = 0;
    this.trauma = 0;
    this.currentLean = 0;
    this.currentTppBlend = 0;
  }

  public update(camera: THREE.PerspectiveCamera, input: CameraRigInput): {
    aimOrigin: Vec3;
    aimDir: Vec3;
    leanAmount: number;
    bobOffset: number;
  } {
    const dt = input.dt;

    // Spring-damped recoil recovery
    const stiffness = 135;
    const damping = 18;
    const pForce = -this.recoilPitch * stiffness - this.recoilPitchVel * damping;
    const yForce = -this.recoilYaw * stiffness - this.recoilYawVel * damping;
    this.recoilPitchVel += pForce * dt;
    this.recoilYawVel += yForce * dt;
    this.recoilPitch += this.recoilPitchVel * dt;
    this.recoilYaw += this.recoilYawVel * dt;

    // Trauma decay
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shakeMag = this.trauma * this.trauma;
    const shakePitch = (Math.random() - 0.5) * 0.03 * shakeMag;
    const shakeYaw = (Math.random() - 0.5) * 0.025 * shakeMag;
    const shakeRoll = (Math.random() - 0.5) * 0.035 * shakeMag;

    // Smooth lean clamped against walls
    const leanLambda = 12;
    const maxLean = 0.42;
    let allowedLean = input.leanTarget;
    if (Math.abs(input.leanTarget) > 0.05 && input.mode !== 'DRONE') {
      _right.set(Math.cos(input.yaw), 0, -Math.sin(input.yaw));
      const hit = raycastWorld(
        { x: input.playerPos.x, y: input.playerPos.y + input.eyeHeight, z: input.playerPos.z },
        { x: _right.x * Math.sign(input.leanTarget), y: 0, z: _right.z * Math.sign(input.leanTarget) },
        maxLean + 0.22,
        input.colliders
      );
      if (hit) {
        const avail = Math.max(0, (hit.distance - 0.22) / maxLean);
        allowedLean = Math.sign(input.leanTarget) * Math.min(Math.abs(input.leanTarget), avail);
      }
    }
    this.currentLean = THREE.MathUtils.damp(this.currentLean, allowedLean, leanLambda, dt);
    this.currentShoulder = THREE.MathUtils.damp(this.currentShoulder, input.shoulderSide, 10, dt);

    const tppTarget = input.mode === 'TPP' ? 1 : 0;
    this.currentTppBlend = THREE.MathUtils.damp(this.currentTppBlend, tppTarget, 11, dt);

    // FOV calculation per mode
    let targetFov = input.baseFov;
    if (input.mode === 'BODYCAM') {
      targetFov = Math.max(input.baseFov + 14, 96);
    } else if (input.mode === 'DRONE') {
      targetFov = 62;
    } else {
      const sprintBonus = input.tacSprinting ? 9 : input.sprinting ? 4.5 : input.sliding ? 6 : 0;
      const adsTarget = input.mode === 'TPP' ? Math.max(46, input.opticZoomFov * 1.1) : input.opticZoomFov;
      targetFov = THREE.MathUtils.lerp(input.baseFov + sprintBonus, adsTarget, input.adsProgress);
    }
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 14, dt);
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    // Drone / Orbital Strike camera
    if (input.mode === 'DRONE' && input.dronePos) {
      camera.position.set(input.dronePos.x, input.dronePos.y, input.dronePos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.set(-Math.PI * 0.44, input.droneYaw ?? 0, 0);
      _forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      return {
        aimOrigin: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        aimDir: { x: _forward.x, y: _forward.y, z: _forward.z },
        leanAmount: 0,
        bobOffset: 0,
      };
    }

    // Standard Yaw/Pitch with recoil + shake
    const effYaw = input.yaw + this.recoilYaw + shakeYaw;
    const effPitch = THREE.MathUtils.clamp(
      input.pitch + this.recoilPitch + shakePitch,
      -Math.PI * 0.46,
      Math.PI * 0.46
    );
    const leanRoll = -this.currentLean * 0.19 + (input.sliding ? -0.07 : 0) + shakeRoll;

    _euler.set(effPitch, effYaw, leanRoll, 'YXZ');
    camera.quaternion.setFromEuler(_euler);
    _forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _right.crossVectors(_forward, _up).normalize();

    const bobAmp = input.speedRatio * (1 - input.adsProgress * 0.78) * (input.mode === 'BODYCAM' ? 0.045 : 0.028);
    const bobOffset = Math.sin(input.moveTime * 11) * bobAmp;

    // Eye base position with lean offset
    _eye.set(
      input.playerPos.x + _right.x * this.currentLean * maxLean,
      input.playerPos.y + input.eyeHeight + bobOffset,
      input.playerPos.z + _right.z * this.currentLean * maxLean
    );

    if (input.mode === 'BODYCAM') {
      // Slightly chest/shoulder mounted off-axis view
      _eye.y -= 0.14;
      _eye.addScaledVector(_right, 0.13);
      _eye.addScaledVector(_forward, 0.14);
    }

    if (this.currentTppBlend > 0.01) {
      // Third-person spring-arm over-the-shoulder with wall collision raycast
      const dist = THREE.MathUtils.lerp(2.45, 1.38, input.adsProgress) * this.currentTppBlend;
      const latOffset = THREE.MathUtils.lerp(0.68, 0.48, input.adsProgress) * this.currentShoulder * this.currentTppBlend;
      const upOffset = THREE.MathUtils.lerp(0.42, 0.22, input.adsProgress) * this.currentTppBlend;

      _desired
        .copy(_eye)
        .addScaledVector(_right, latOffset)
        .addScaledVector(_up, upOffset)
        .addScaledVector(_forward, -dist);

      const armDir = _desired.clone().sub(_eye);
      const armLen = armDir.length();
      if (armLen > 0.05) {
        armDir.divideScalar(armLen);
        const wallHit = raycastWorld(
          { x: _eye.x, y: _eye.y, z: _eye.z },
          { x: armDir.x, y: armDir.y, z: armDir.z },
          armLen + 0.2,
          input.colliders,
          true
        );
        if (wallHit) {
          const safeDist = Math.max(0.28, wallHit.distance - 0.25);
          _desired.copy(_eye).addScaledVector(armDir, safeDist);
        }
      }
      camera.position.copy(_desired);
    } else {
      camera.position.copy(_eye);
    }

    return {
      aimOrigin: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      aimDir: { x: _forward.x, y: _forward.y, z: _forward.z },
      leanAmount: this.currentLean,
      bobOffset,
    };
  }
}
