import * as THREE from 'three';

export interface Piano3DHandle {
  group: THREE.Group;
  setActiveNotes: (activeMidis: Set<number>) => void;
  updateAnimation: (dt: number) => void;
}

interface KeyAnimState {
  mesh: THREE.Mesh;
  baseY: number;
  baseColor: THREE.Color;
  isBlack: boolean;
  targetPress: number;
  currentPress: number;
}

const BLACK_KEY_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

/**
 * Builds a sleek, realistic 3D piano keyboard (3 octaves: C3..C6, MIDI 48..84)
 * with individually animated ivory white keys and ebony black keys.
 */
export function buildPiano3D(startMidi = 48, endMidi = 84): Piano3DHandle {
  const group = new THREE.Group();
  const keys = new Map<number, KeyAnimState>();

  const whiteKeyWidth = 0.24;
  const whiteKeyGap = 0.02;
  const whiteKeyStep = whiteKeyWidth + whiteKeyGap;
  const whiteKeyHeight = 0.14;
  const whiteKeyLength = 1.45;

  const blackKeyWidth = 0.145;
  const blackKeyHeight = 0.13;
  const blackKeyLength = 0.92;

  // Count white keys to center the keyboard horizontally
  let totalWhite = 0;
  for (let m = startMidi; m <= endMidi; m++) {
    if (!BLACK_KEY_PITCH_CLASSES.has(m % 12)) totalWhite++;
  }
  const totalWidth = totalWhite * whiteKeyStep;
  const startX = -totalWidth / 2 + whiteKeyStep / 2;

  // Piano body chassis (polished gloss black wood)
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.22,
    metalness: 0.25,
  });
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(totalWidth + 0.5, 0.36, whiteKeyLength + 0.55),
    chassisMat
  );
  chassis.position.set(0, -0.22, -0.15);
  chassis.receiveShadow = true;
  chassis.castShadow = true;
  group.add(chassis);

  // Subtle crimson felt strip above keys (signature grand piano detail)
  const felt = new THREE.Mesh(
    new THREE.BoxGeometry(totalWidth + 0.1, 0.05, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x8b1d2c, roughness: 0.9 })
  );
  felt.position.set(0, 0.08, -whiteKeyLength / 2 - 0.02);
  group.add(felt);

  const whiteGeo = new THREE.BoxGeometry(whiteKeyWidth, whiteKeyHeight, whiteKeyLength);
  const blackGeo = new THREE.BoxGeometry(blackKeyWidth, blackKeyHeight, blackKeyLength);

  let whiteIndex = 0;
  for (let midi = startMidi; midi <= endMidi; midi++) {
    const isBlack = BLACK_KEY_PITCH_CLASSES.has(midi % 12);
    if (!isBlack) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf8f7f2,
        roughness: 0.25,
        metalness: 0.05,
        emissive: 0x000000,
      });
      const mesh = new THREE.Mesh(whiteGeo, mat);
      const x = startX + whiteIndex * whiteKeyStep;
      const baseY = 0;
      mesh.position.set(x, baseY, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { midi };
      group.add(mesh);

      keys.set(midi, {
        mesh,
        baseY,
        baseColor: new THREE.Color(0xf8f7f2),
        isBlack: false,
        targetPress: 0,
        currentPress: 0,
      });
      whiteIndex++;
    } else {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1a1d24,
        roughness: 0.3,
        metalness: 0.15,
        emissive: 0x000000,
      });
      const mesh = new THREE.Mesh(blackGeo, mat);
      // Position between previous white key and next white key
      const x = startX + (whiteIndex - 0.5) * whiteKeyStep;
      const baseY = 0.085;
      mesh.position.set(x, baseY, -(whiteKeyLength - blackKeyLength) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { midi };
      group.add(mesh);

      keys.set(midi, {
        mesh,
        baseY,
        baseColor: new THREE.Color(0x1a1d24),
        isBlack: true,
        targetPress: 0,
        currentPress: 0,
      });
    }
  }

  const activeHighlight = new THREE.Color(0x38bdf8);

  return {
    group,
    setActiveNotes(activeMidis: Set<number>) {
      for (const [midi, state] of keys.entries()) {
        state.targetPress = activeMidis.has(midi) ? 1 : 0;
      }
    },
    updateAnimation(dt: number) {
      const speed = Math.min(1, dt * 22);
      for (const state of keys.values()) {
        state.currentPress += (state.targetPress - state.currentPress) * speed;
        const pressDepth = state.isBlack ? 0.045 : 0.065;
        state.mesh.position.y = state.baseY - state.currentPress * pressDepth;
        state.mesh.rotation.x = state.currentPress * 0.06;

        const mat = state.mesh.material as THREE.MeshStandardMaterial;
        mat.emissive.copy(activeHighlight).multiplyScalar(state.currentPress * 0.65);
      }
    },
  };
}
