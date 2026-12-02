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

export interface Scene3DCallbacks {
  onFps?: (fps: number) => void;
  onKeyPointerDown?: (midi: number) => void;
  onKeyPointerUp?: (midi: number) => void;
  onWoodwindPadClick?: (bit: number) => void;
}

/**
 * Framework-agnostic Three.js 3D viewport manager.
 * Features:
 * - Matte Obsidian Studio Mode & Transparent Camera AR Overlay Mode
 * - Direct 3D Mouse Clicking & Glissando Dragging on Piano keys + Woodwind tone holes
 * - Full 42-joint articulated 3D virtual hands synced to MediaPipe tracking
 * - Procedural PBR models for all 5 instruments + GLTFLoader/DRACOLoader for Blender .glb models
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

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private isPointerDown = false;
  private activePointerMidi: number | null = null;
  private callbacks: Scene3DCallbacks;

  private rafId: number | null = null;
  private lastTime = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();

  constructor(container: HTMLElement, callbacks?: Scene3DCallbacks | ((fps: number) => void)) {
    this.container = container;
    this.callbacks =
      typeof callbacks === 'function' ? { onFps: callbacks } : (callbacks ?? {});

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
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setClearColor(0x09090b, 1);
    this.renderer.domElement.style.cursor = 'pointer';

    container.appendChild(this.renderer.domElement);

    // Warm neutral studio lighting (no generic cyan/blue AI-slop tint)
    const ambient = new THREE.AmbientLight(0xfafafa, 0.8);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf97316, 0.55);
    rimLight.position.set(-5, 3, -4);
    this.scene.add(rimLight);

    this.studioBackdrop = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 64),
      new THREE.MeshStandardMaterial({
        color: 0x111113,
        roughness: 0.78,
        metalness: 0.18,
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
    this.bindPointerEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  public setInstrument(instrument: InstrumentId): void {
    this.releaseActivePointerKey();
    this.activeInstrument = instrument;
    this.clearInstrumentRoot();
    this.pianoHandle = null;
    this.woodwindHandle = null;

    if (instrument === 'piano') {
      this.pianoHandle = buildPiano3D(48, 84);
      this.instrumentRoot.add(this.pianoHandle.group);
    } else {
      this.woodwindHandle = buildWoodwind3D(instrument);
      this.instrumentRoot.add(this.woodwindHandle.group);
    }
    this.updateCameraFraming();
  }

  private updateCameraFraming(): void {
    const aspect = this.camera.aspect || 1;
    // Pull camera smoothly back on portrait phones/tablets so wide instruments never clip
    const portraitBoost = aspect < 1.05 ? Math.min(2.05, 1.08 / Math.max(0.48, aspect)) : 1;

    if (this.activeInstrument === 'piano') {
      this.camera.position.set(0, 3.6 * portraitBoost, 4.6 * portraitBoost);
      this.camera.lookAt(0, -0.1, 0);
    } else if (this.activeInstrument === 'flute') {
      this.camera.position.set(0, 0.35, 5.2 * portraitBoost);
      this.camera.lookAt(0, 0, 0);
    } else {
      const mildBoost = aspect < 0.85 ? 1.25 : 1;
      this.camera.position.set(0, 0.35, 4.8 * mildBoost);
      this.camera.lookAt(0, 0, 0);
    }
  }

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
      this.renderer.setClearColor(0x09090b, 1);
      this.studioBackdrop.visible = true;
    }
  }

  public setActiveNotes(activeMidis: Set<number>): void {
    this.pianoHandle?.setActiveNotes(activeMidis);
  }

  public setFingeringMask(mask: number): void {
    this.woodwindHandle?.setFingeringMask(mask);
  }

  public updateVirtualHands(hands: VirtualHandLandmark[][]): void {
    const depthZ = this.activeInstrument === 'piano' ? 0.55 : 0.8;
    this.virtualHands.updateHands(hands, depthZ);
  }

  public dispose(): void {
    this.unbindPointerEvents();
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

  private setPointerNdc(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private pickPianoMidiAtPointer(clientX: number, clientY: number): number | null {
    if (this.activeInstrument !== 'piano' || !this.pianoHandle) return null;
    if (!this.setPointerNdc(clientX, clientY)) return null;
    const hits = this.raycaster.intersectObjects(this.pianoHandle.group.children, false);
    for (const hit of hits) {
      const midi = hit.object.userData?.midi;
      if (typeof midi === 'number') return midi;
    }
    return null;
  }

  private pickWoodwindPadAtPointer(clientX: number, clientY: number): number | null {
    if (this.activeInstrument === 'piano' || !this.woodwindHandle) return null;
    if (!this.setPointerNdc(clientX, clientY)) return null;
    const hits = this.raycaster.intersectObjects(this.woodwindHandle.group.children, false);
    for (const hit of hits) {
      const bit = hit.object.userData?.fingerBit;
      if (typeof bit === 'number') return bit;
    }
    return null;
  }

  private releaseActivePointerKey(): void {
    if (this.activePointerMidi !== null) {
      this.callbacks.onKeyPointerUp?.(this.activePointerMidi);
      this.activePointerMidi = null;
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.isPointerDown = true;

    if (this.activeInstrument === 'piano') {
      const midi = this.pickPianoMidiAtPointer(e.clientX, e.clientY);
      if (midi !== null) {
        this.activePointerMidi = midi;
        this.callbacks.onKeyPointerDown?.(midi);
      }
    } else {
      const bit = this.pickWoodwindPadAtPointer(e.clientX, e.clientY);
      if (bit !== null) {
        this.callbacks.onWoodwindPadClick?.(bit);
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isPointerDown || this.activeInstrument !== 'piano') return;
    const midi = this.pickPianoMidiAtPointer(e.clientX, e.clientY);
    if (midi !== this.activePointerMidi) {
      this.releaseActivePointerKey();
      if (midi !== null) {
        this.activePointerMidi = midi;
        this.callbacks.onKeyPointerDown?.(midi);
      }
    }
  };

  private onPointerUp = (): void => {
    this.isPointerDown = false;
    this.releaseActivePointerKey();
  };

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerUp);
  }

  private unbindPointerEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointerleave', this.onPointerUp);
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
    this.updateCameraFraming();
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.pianoHandle?.updateAnimation(dt);
    this.woodwindHandle?.updateAnimation(dt);

    if (this.woodwindHandle) {
      this.instrumentRoot.rotation.y = Math.sin(now * 0.00055) * 0.1;
    } else {
      this.instrumentRoot.rotation.y = 0;
    }

    this.renderer.render(this.scene, this.camera);

    this.fpsFrames++;
    if (now - this.fpsLastReport >= 1000) {
      this.callbacks.onFps?.(Math.round((this.fpsFrames * 1000) / (now - this.fpsLastReport)));
      this.fpsFrames = 0;
      this.fpsLastReport = now;
    }
  };
}
