import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type ModelKey =
  | 'huascar'
  | 'esmeralda'
  | 'cochrane'
  | 'arturo_prat'
  | 'soldier_chile'
  | 'soldier_peru'
  | 'rifle_comblain'
  | 'rifle_chassepot'
  | 'cannon_parrott'
  | 'fort_props';

const MODEL_FILES: Record<ModelKey, string> = {
  huascar: 'models/huascar.glb',
  esmeralda: 'models/esmeralda.glb',
  cochrane: 'models/cochrane.glb',
  arturo_prat: 'models/arturo_prat.glb',
  soldier_chile: 'models/soldier_chile.glb',
  soldier_peru: 'models/soldier_peru.glb',
  rifle_comblain: 'models/rifle_comblain.glb',
  rifle_chassepot: 'models/rifle_chassepot.glb',
  cannon_parrott: 'models/cannon_parrott.glb',
  fort_props: 'models/fort_props.glb',
};

export interface ClonedAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export class AssetManager {
  private loader = new GLTFLoader();
  private cache = new Map<ModelKey, GLTF>();

  /**
   * Plain clones keep the cached skeleton's reference, so whoever owns the
   * clone must not dispose it.
   */
  private markSharedSkeleton(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        obj.userData.sharedSkeleton = true;
      }
    });
  }

  public async preloadAll(onProgress?: (loaded: number, total: number, label: string) => void): Promise<void> {
    const keys = Object.keys(MODEL_FILES) as ModelKey[];
    const total = keys.length;
    let loaded = 0;

    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;

    const results = await Promise.allSettled(
      keys.map(async (key) => {
        const label = MODEL_FILES[key];
        let gltf: GLTF;
        try {
          gltf = await this.loader.loadAsync(`${prefix}${label}`);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          throw new Error(`No se pudo cargar ${label}: ${reason}`);
        }
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        this.cache.set(key, gltf);
        loaded += 1;
        if (onProgress) {
          onProgress(loaded, total, label);
        }
      })
    );

    // allSettled, not all: with all() the rejection arrives while the other
    // models are still downloading, and their progress callbacks overwrite
    // the error message the caller writes afterwards.
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failures.length > 0) {
      throw new Error(
        failures.map((f) => (f.reason instanceof Error ? f.reason.message : String(f.reason))).join(' · ')
      );
    }
  }

  public getLoadedKeys(): ModelKey[] {
    return Array.from(this.cache.keys());
  }

  public cloneRigged(key: ModelKey): ClonedAsset {
    const gltf = this.cache.get(key);
    if (!gltf) {
      throw new Error(`Model not preloaded: ${key}`);
    }
    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return {
      scene: cloned,
      animations: gltf.animations.map((a) => a.clone()),
    };
  }

  public cloneStatic(key: ModelKey): ClonedAsset {
    const gltf = this.cache.get(key);
    if (!gltf) {
      throw new Error(`Model not preloaded: ${key}`);
    }
    const cloned = gltf.scene.clone(true);
    this.markSharedSkeleton(cloned);
    return {
      scene: cloned,
      animations: gltf.animations.map((a) => a.clone()),
    };
  }

  public extractNamedProp(name: string): THREE.Object3D {
    const gltf = this.cache.get('fort_props');
    if (!gltf) {
      throw new Error('fort_props not loaded');
    }
    const found = gltf.scene.getObjectByName(name);
    if (!found) {
      throw new Error(`Prop ${name} not found in fort_props.glb`);
    }
    const cloned = found.clone(true);
    this.markSharedSkeleton(cloned);
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    return cloned;
  }
}
