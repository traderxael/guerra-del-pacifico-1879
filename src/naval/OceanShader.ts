import * as THREE from 'three';

export interface WaveDef {
  dir: THREE.Vector2;
  steepness: number;
  wavelength: number;
}

export const PACIFIC_WAVES: WaveDef[] = [
  { dir: new THREE.Vector2(0.86, 0.51).normalize(), steepness: 0.16, wavelength: 42.0 },
  { dir: new THREE.Vector2(0.55, -0.83).normalize(), steepness: 0.12, wavelength: 24.0 },
  { dir: new THREE.Vector2(-0.72, 0.69).normalize(), steepness: 0.09, wavelength: 14.0 },
  { dir: new THREE.Vector2(0.24, 0.97).normalize(), steepness: 0.06, wavelength: 7.5 },
];

export function getWaveHeightAndNormal(
  x: number,
  z: number,
  time: number,
  ampScale = 0.52
): { height: number; normal: THREE.Vector3 } {
  let y = 0;
  let nx = 0;
  let nz = 0;
  let ny = 1;

  for (const w of PACIFIC_WAVES) {
    const k = (Math.PI * 2.0) / w.wavelength;
    const c = Math.sqrt(9.81 / k);
    const d = w.dir;
    const f = k * (d.x * x + d.y * z - c * time);
    const a = (w.steepness / k) * ampScale;

    const sinF = Math.sin(f);
    const cosF = Math.cos(f);
    y += a * sinF;
    nx -= d.x * w.steepness * ampScale * cosF;
    nz -= d.y * w.steepness * ampScale * cosF;
    ny -= w.steepness * ampScale * sinF * 0.25;
  }

  return {
    height: y,
    normal: new THREE.Vector3(nx, ny, nz).normalize(),
  };
}

export class OceanSurface {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(size = 2600, segments = 160, fogColor = new THREE.Color('#9cb4c9'), fogDensity = 0.00075) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI * 0.5);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAmpScale: { value: 0.52 },
        uSunDir: { value: new THREE.Vector3(0.65, 0.42, -0.62).normalize() },
        uSunColor: { value: new THREE.Color('#ffe7bd') },
        uDeepColor: { value: new THREE.Color('#092238') },
        uShallowColor: { value: new THREE.Color('#164b6b') },
        uSkyColor: { value: new THREE.Color('#8cb0cc') },
        uFogColor: { value: fogColor },
        uFogDensity: { value: fogDensity },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uAmpScale;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;

        vec3 gerstner(vec2 pos, vec2 dir, float steepness, float wavelength, inout vec3 tangent, inout vec3 binormal) {
          float k = 6.2831853 / wavelength;
          float c = sqrt(9.81 / k);
          vec2 d = normalize(dir);
          float f = k * (dot(d, pos) - c * uTime);
          float a = (steepness / k) * uAmpScale;
          float cosF = cos(f);
          float sinF = sin(f);

          tangent += vec3(
            -d.x * d.x * (steepness * uAmpScale * sinF),
            d.x * (steepness * uAmpScale * cosF),
            -d.x * d.y * (steepness * uAmpScale * sinF)
          );
          binormal += vec3(
            -d.x * d.y * (steepness * uAmpScale * sinF),
            d.y * (steepness * uAmpScale * cosF),
            -d.y * d.y * (steepness * uAmpScale * sinF)
          );

          return vec3(
            d.x * (a * cosF),
            a * sinF,
            d.y * (a * cosF)
          );
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec2 xz = wp.xz;
          vec3 tangent = vec3(1.0, 0.0, 0.0);
          vec3 binormal = vec3(0.0, 0.0, 1.0);

          vec3 disp = vec3(0.0);
          disp += gerstner(xz, vec2(0.86, 0.51), 0.16, 42.0, tangent, binormal);
          disp += gerstner(xz, vec2(0.55, -0.83), 0.12, 24.0, tangent, binormal);
          disp += gerstner(xz, vec2(-0.72, 0.69), 0.09, 14.0, tangent, binormal);
          disp += gerstner(xz, vec2(0.24, 0.97), 0.06, 7.5, tangent, binormal);

          wp.xyz += disp;
          vWorldPos = wp.xyz;
          vNormal = normalize(cross(binormal, tangent));
          vCrest = clamp(disp.y * 0.65, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vCrest;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          // Micro wave ripple perturbation
          float n1 = noise(vWorldPos.xz * 0.32 + vec2(0.4, -0.3));
          float n2 = noise(vWorldPos.xz * 0.95 - vec2(0.6, 0.7));
          vec3 N = normalize(vNormal + vec3((n1 - 0.5) * 0.14, 0.0, (n2 - 0.5) * 0.14));

          float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 4.0);
          fresnel = clamp(0.04 + 0.96 * fresnel, 0.0, 1.0);

          vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(vCrest * 0.8 + 0.2, 0.0, 1.0));
          vec3 skyRefl = mix(uSkyColor, uSunColor * 0.85, pow(max(dot(reflect(-viewDir, N), uSunDir), 0.0), 3.0) * 0.45);
          vec3 col = mix(waterCol, skyRefl, fresnel * 0.82);

          // Sun specular glitter
          vec3 halfVec = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(N, halfVec), 0.0), 140.0) * 1.4;
          col += uSunColor * spec;

          // Crest foam
          float foamMask = smoothstep(0.58, 0.95, vCrest + n1 * 0.28);
          col = mix(col, vec3(0.84, 0.90, 0.93), foamMask * 0.45);

          // Exponential squared fog
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.receiveShadow = false;
  }

  public setSunDirection(dir: THREE.Vector3): void {
    this.material.uniforms.uSunDir.value.copy(dir).normalize();
  }

  public setAmpScale(s: number): void {
    this.material.uniforms.uAmpScale.value = s;
  }

  public update(elapsed: number): void {
    this.material.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
