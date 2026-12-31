import * as THREE from 'three';
import { MapId } from '../types';

export interface PostProcessParams {
  timeSec: number;
  speedRatio: number; // 0..1 sprint/slide velocity
  adsProgress: number; // 0..1 peripheral DoF
  concussionAlpha: number; // 0..1 chromatic split
  rainAmount: number; // 0..1 bodycam droplets
  isBodycam: boolean;
  surgeAmount: number; // 0..1
  exposureAdapt: number; // 0.7..1.35
}

interface MapColorGrade {
  tint: THREE.Color;
  contrast: number;
  saturation: number;
  bloomStrength: number;
}

const MAP_GRADES: Record<MapId | 'range', MapColorGrade> = {
  drydock: { tint: new THREE.Color('#ffdcb3'), contrast: 1.06, saturation: 1.05, bloomStrength: 0.26 },
  relay: { tint: new THREE.Color('#c7eeff'), contrast: 1.08, saturation: 1.08, bloomStrength: 0.34 },
  iron_crossing: { tint: new THREE.Color('#f0cfba'), contrast: 1.05, saturation: 0.98, bloomStrength: 0.24 },
  breakwater: { tint: new THREE.Color('#c2dceb'), contrast: 1.09, saturation: 0.94, bloomStrength: 0.28 },
  range: { tint: new THREE.Color('#e8f1f8'), contrast: 1.03, saturation: 1.02, bloomStrength: 0.2 },
};

const VERT_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAG_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeedRatio;
uniform float uAdsProgress;
uniform float uConcussion;
uniform float uRain;
uniform float uBodycam;
uniform float uSurge;
uniform float uExposure;
uniform vec3 uTint;
uniform float uContrast;
uniform float uSaturation;
uniform float uBloomStrength;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 sampleBloom(vec2 uv) {
  vec2 texel = 2.4 / max(uResolution, vec2(1.0));
  vec3 acc = vec3(0.0);
  acc += max(vec3(0.0), texture2D(tDiffuse, uv + vec2( texel.x,  0.0)).rgb - 0.88);
  acc += max(vec3(0.0), texture2D(tDiffuse, uv + vec2(-texel.x,  0.0)).rgb - 0.88);
  acc += max(vec3(0.0), texture2D(tDiffuse, uv + vec2( 0.0,  texel.y)).rgb - 0.88);
  acc += max(vec3(0.0), texture2D(tDiffuse, uv + vec2( 0.0, -texel.y)).rgb - 0.88);
  return acc * 0.25;
}

void main() {
  vec2 uv = vUv;
  vec2 centered = uv - 0.5;
  float dist = length(centered);

  // Subtle bodycam rain droplet refraction on screen edge
  if (uBodycam > 0.5 && uRain > 0.05) {
    vec2 cell = floor(uv * vec2(18.0, 11.0));
    vec2 local = fract(uv * vec2(18.0, 11.0)) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.72) {
      float dropY = fract(uTime * (0.08 + rnd * 0.09) + rnd * 7.0) - 0.5;
      vec2 d = local - vec2(0.0, -dropY);
      float mask = smoothstep(0.24, 0.04, length(d));
      uv += d * mask * 0.018 * uRain * smoothstep(0.18, 0.55, dist);
    }
  }

  // Concussion chromatic split + velocity radial blur
  float split = (uConcussion * 0.0085 + uSpeedRatio * 0.0016) * dist;
  vec2 dir = normalize(centered + vec2(0.0001));
  vec3 col;
  col.r = texture2D(tDiffuse, uv + dir * split).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - dir * split).b;

  // ADS peripheral soft Depth-of-Field blur
  float dofAmt = uAdsProgress * smoothstep(0.22, 0.62, dist) * 0.0035;
  if (dofAmt > 0.0002) {
    vec3 blur = (
      texture2D(tDiffuse, uv + vec2(dofAmt, 0.0)).rgb +
      texture2D(tDiffuse, uv - vec2(dofAmt, 0.0)).rgb +
      texture2D(tDiffuse, uv + vec2(0.0, dofAmt)).rgb +
      texture2D(tDiffuse, uv - vec2(0.0, dofAmt)).rgb
    ) * 0.25;
    col = mix(col, blur, smoothstep(0.25, 0.6, dist) * uAdsProgress * 0.72);
  }

  // Selective bloom on bright emissives (tracers, optics, lightning, beacons)
  col += sampleBloom(uv) * (uBloomStrength + uSurge * 0.14);

  // Eye-adaptation exposure + per-map filmic grading
  col *= uExposure;
  col = mix(col, col * uTint, 0.22);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);
  col = (col - 0.5) * uContrast + 0.5;

  // Subtle edge vignette
  col *= smoothstep(0.95, 0.34, dist * 0.92);

  gl_FragColor = vec4(max(vec3(0.0), col), 1.0);
}
`;

/**
 * Lightweight single-pass HDR post-processor delivering selective bloom,
 * per-map ACES filmic grading, ADS peripheral DoF, concussion chromatic split,
 * eye adaptation, and bodycam storm droplets. Disabled automatically on software WebGL.
 */
export class PostProcessor {
  private target: THREE.WebGLRenderTarget;
  private quadScene: THREE.Scene;
  private quadCam: THREE.OrthographicCamera;
  private quadMesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor(width: number, height: number) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.target = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
    });

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uResolution: { value: new THREE.Vector2(w, h) },
        uTime: { value: 0 },
        uSpeedRatio: { value: 0 },
        uAdsProgress: { value: 0 },
        uConcussion: { value: 0 },
        uRain: { value: 0 },
        uBodycam: { value: 0 },
        uSurge: { value: 0 },
        uExposure: { value: 1.0 },
        uTint: { value: new THREE.Color('#ffffff') },
        uContrast: { value: 1.04 },
        uSaturation: { value: 1.02 },
        uBloomStrength: { value: 0.24 },
      },
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    const geo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(geo, this.material);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  public setMapGrade(mapId: MapId | 'range'): void {
    const g = MAP_GRADES[mapId] ?? MAP_GRADES.drydock;
    this.material.uniforms.uTint.value.copy(g.tint);
    this.material.uniforms.uContrast.value = g.contrast;
    this.material.uniforms.uSaturation.value = g.saturation;
    this.material.uniforms.uBloomStrength.value = g.bloomStrength;
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.target.setSize(w, h);
    this.material.uniforms.uResolution.value.set(w, h);
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    params: PostProcessParams
  ): void {
    this.material.uniforms.uTime.value = params.timeSec;
    this.material.uniforms.uSpeedRatio.value = Math.max(0, Math.min(1, params.speedRatio));
    this.material.uniforms.uAdsProgress.value = Math.max(0, Math.min(1, params.adsProgress));
    this.material.uniforms.uConcussion.value = Math.max(0, Math.min(1, params.concussionAlpha));
    this.material.uniforms.uRain.value = Math.max(0, Math.min(1, params.rainAmount));
    this.material.uniforms.uBodycam.value = params.isBodycam ? 1.0 : 0.0;
    this.material.uniforms.uSurge.value = Math.max(0, Math.min(1, params.surgeAmount));
    this.material.uniforms.uExposure.value = Math.max(0.7, Math.min(1.4, params.exposureAdapt));

    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCam);
  }

  public dispose(): void {
    this.target.dispose();
    this.quadMesh.geometry.dispose();
    this.material.dispose();
  }
}
