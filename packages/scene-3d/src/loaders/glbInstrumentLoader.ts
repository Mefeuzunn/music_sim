import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

export interface LoadedGlbInstrument {
  root: THREE.Group;
  /** Map of named rig nodes (e.g., "key_C4", "pad_L1") discovered inside the .glb hierarchy */
  namedParts: Map<string, THREE.Object3D>;
}

const DRACO_DECODER_CDN = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

/**
 * Production GLB + Draco loader ready to drop in high-detail rigged Blender instrument models.
 * Automatically discovers named key/pad nodes (`key_*`, `pad_*`, `pedal_*`) for live animation.
 */
export class GlbInstrumentLoader {
  private loader: GLTFLoader;
  private dracoLoader: DRACOLoader;

  constructor(dracoDecoderPath = DRACO_DECODER_CDN) {
    this.loader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(dracoDecoderPath);
    this.loader.setDRACOLoader(this.dracoLoader);
  }

  public async load(url: string): Promise<LoadedGlbInstrument> {
    const gltf = await this.loader.loadAsync(url);
    const root = gltf.scene;
    const namedParts = new Map<string, THREE.Object3D>();

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      if (
        obj.name &&
        (obj.name.startsWith('key_') ||
          obj.name.startsWith('pad_') ||
          obj.name.startsWith('pedal_'))
      ) {
        namedParts.set(obj.name, obj);
      }
    });

    return { root, namedParts };
  }

  public dispose(): void {
    this.dracoLoader.dispose();
  }
}
