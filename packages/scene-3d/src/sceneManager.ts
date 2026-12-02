import * as THREE from 'three';
import type { InstrumentId, ViewMode } from '@music-sim/instrument-core';
import {
  buildVirtualHands3D,
  type VirtualHandLandmark,
  type VirtualHands3DHandle,
} from './hands/buildVirtualHands3D';
import { buildPiano3D, type Piano3DHandle } from './instruments/buildPiano3D';
import { buildWoodwind3D, type Woodwind3DHandle } from './instruments/buildWoodwind3D';
import { GlbInstrumentLoader } from './loaders/glbInstrumentLoader';

export interface HandOverlayPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * Framework-agnostic Three.js 3D viewport manager.
 * Features:
 * - Studio Mode (lit 3D stage) & Camera AR Mode (transparent overlay over webcam)
 * - Full 42-joint articulated 3D virtual hands synced to MediaPipe tracking
 * - Procedural PBR models for all 5 instruments + GLTFLoader/DRACOLoader for custom Blender .glb models
 */
export class InstrumentScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver;

  private activeInstrument: InstrumentId = 'piano';
  private pianoHandle: Piano3DHandle | null = null;
  private woodwindHandle: Woodwind3DHandle | null = null;
  private instrumentRoot = new THREE.Group();

  private virtualHands: VirtualHands3DHandle;
  private glbLoader = new GlbInstrumentLoader();
  private studioBackdrop: THREE.Mesh;

  private rafId: number | null = null;
  private lastTime = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private onFps?: (fps: number) => void;

  constructor(container: HTMLElement, onFps?: (fps: number) => void) {
    this.container = container;
    this.onFps = onFps;

    this.scene = new THREE.Scene();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(0, 3.2, 5.2);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    container.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xdbeafe, 0.85);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-5, 3, -4);
    this.scene.add(rimLight);

    this.studioBackdrop = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.65,
        metalness: 0.25,
      })
    );
    this.studioBackdrop.rotation.x = -Math.PI / 2;
    this.studioBackdrop.position.y = -2.25;
    this.studioBackdrop.receiveShadow = true;
    this.scene.add(this.studioBackdrop);

    this.scene.add(this.instrumentRoot);

    this.virtualHands = buildVirtualHands3D();
    this.scene.add(this.virtualHands.group);

    this.setInstrument('piano');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  public setInstrument(instrument: InstrumentId): void {
    this.activeInstrument = instrument;
    this.clearInstrumentRoot();
    this.pianoHandle = null;
    this.woodwindHandle = null;

    if (instrument === 'piano') {
      this.pianoHandle = buildPiano3D(48, 84);
      this.instrumentRoot.add(this.pianoHandle.group);
      this.camera.position.set(0, 3.6, 4.6);
      this.camera.lookAt(0, -0.1, 0);
    } else {
      this.woodwindHandle = buildWoodwind3D(instrument);
      this.instrumentRoot.add(this.woodwindHandle.group);
      this.camera.position.set(0, 0.35, instrument === 'flute' ? 5.2 : 4.8);
      this.camera.lookAt(0, 0, 0);
    }
  }

  /**
   * Loads a custom rigged Blender .glb instrument model into the live 3D stage.
   */
  public async loadCustomGlb(url: string): Promise<number> {
    const loaded = await this.glbLoader.load(url);
    this.clearInstrumentRoot();
    this.pianoHandle = null;
    this.woodwindHandle = null;
    this.instrumentRoot.add(loaded.root);
    return loaded.namedParts.size;
  }

  public setViewMode(mode: ViewMode): void {
    if (mode === 'camera-ar') {
      this.renderer.setClearColor(0x000000, 0);
      this.studioBackdrop.visible = false;
    } else {
      this.renderer.setClearColor(0x070b14, 1);
      this.studioBackdrop.visible = true;
    }
  }

  public setActiveNotes(activeMidis: Set<number>): void {
    this.pianoHandle?.setActiveNotes(activeMidis);
  }

  public setFingeringMask(mask: number): void {
    this.woodwindHandle?.setFingeringMask(mask);
  }

  /**
   * Updates the full 21-joint articulated 3D virtual hands from MediaPipe hand landmarks.
   */
  public updateVirtualHands(hands: VirtualHandLandmark[][]): void {
    const depthZ = this.activeInstrument === 'piano' ? 0.55 : 0.8;
    this.virtualHands.updateHands(hands, depthZ);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.virtualHands.dispose();
    this.glbLoader.dispose();
    this.clearInstrumentRoot();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private clearInstrumentRoot(): void {
    while (this.instrumentRoot.children.length > 0) {
      const child = this.instrumentRoot.children[0];
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      this.instrumentRoot.remove(child);
    }
  }

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.pianoHandle?.updateAnimation(dt);
    this.woodwindHandle?.updateAnimation(dt);

    if (this.woodwindHandle) {
      this.instrumentRoot.rotation.y = Math.sin(now * 0.0007) * 0.14;
    } else {
      this.instrumentRoot.rotation.y = 0;
    }

    this.renderer.render(this.scene, this.camera);

    this.fpsFrames++;
    if (now - this.fpsLastReport >= 1000) {
      this.onFps?.(Math.round((this.fpsFrames * 1000) / (now - this.fpsLastReport)));
      this.fpsFrames = 0;
      this.fpsLastReport = now;
    }
  };
}
