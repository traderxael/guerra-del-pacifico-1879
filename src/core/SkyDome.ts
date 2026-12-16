import * as THREE from 'three';

/**
 * Domo de cielo con gradiente vertical y resplandor solar localizado.
 * Reemplaza el color plano de `scene.background` (que en las capturas se veía
 * como un azul/gris lavado) por un cielo físico coherente con la luz del sol
 * de cada escena: mañana naval sobre el Pacífico o amanecer en el Morro de Arica.
 * Los colores calzan con los preset de entorno PMREM de Engine.getEnvMap().
 */
export type SkyPreset = 'morning' | 'dawn';

interface SkyColors {
  top: string;
  horizon: string;
  bottom: string;
  sun: string;
}

const PRESETS: Record<SkyPreset, SkyColors> = {
  morning: {
    top: '#2e5d8a',
    horizon: '#c3d9e8',
    bottom: '#164b6b',
    sun: '#ffe7bd',
  },
  dawn: {
    top: '#263b5c',
    horizon: '#e59a63',
    bottom: '#5a4632',
    sun: '#ffb36b',
  },
};

export function createSkyDome(
  preset: SkyPreset,
  sunDir: THREE.Vector3,
  radius = 2800
): THREE.Mesh {
  const c = PRESETS[preset];
  const geo = new THREE.SphereGeometry(radius, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(c.top) },
      uHorizon: { value: new THREE.Color(c.horizon) },
      uBottom: { value: new THREE.Color(c.bottom) },
      uSunColor: { value: new THREE.Color(c.sun) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        // El domo sigue a la cámara (inerte): nunca se muestra su borde.
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uBottom;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon, uBottom, pow(clamp(-h, 0.0, 1.0), 0.6));
        // Resplandor solar amplio + disco suave: lee la posición real del sol.
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * pow(s, 18.0) * 0.38;
        col += uSunColor * pow(s, 220.0) * 0.9;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'SkyDome';
  return mesh;
}

/** El domo debe centrarse en la cámara cada frame para que su borde nunca entre en cuadro. */
export function followSkyDome(dome: THREE.Object3D, camera: THREE.Camera): void {
  dome.position.copy(camera.position);
}
