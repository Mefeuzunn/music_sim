import * as THREE from 'three';
import { FINGER_BIT, type InstrumentId } from '@music-sim/instrument-core';

export interface Woodwind3DHandle {
  group: THREE.Group;
  setFingeringMask: (mask: number) => void;
  updateAnimation: (dt: number) => void;
}

interface PadAnimState {
  bit: number;
  mesh: THREE.Mesh;
  openOffset: THREE.Vector3;
  closedOffset: THREE.Vector3;
  targetClosed: number;
  currentClosed: number;
}

const KEY_BITS_ORDER = [
  FINGER_BIT.L1,
  FINGER_BIT.L2,
  FINGER_BIT.L3,
  FINGER_BIT.R1,
  FINGER_BIT.R2,
  FINGER_BIT.R3,
  FINGER_BIT.THUMB,
  FINGER_BIT.OCTAVE,
] as const;

/**
 * Procedural PBR 3D models for Clarinet, Recorder, Transverse Flute, and Alto Saxophone.
 * Every tone hole / key pad carries `userData.fingerBit` so clicking directly on the 3D
 * instrument toggles that hole and sounds the instrument immediately.
 */
export function buildWoodwind3D(
  instrument: Exclude<InstrumentId, 'piano'>
): Woodwind3DHandle {
  const group = new THREE.Group();
  const pads: PadAnimState[] = [];

  if (instrument === 'clarinet') {
    buildClarinetBody(group, pads);
  } else if (instrument === 'recorder') {
    buildRecorderBody(group, pads);
  } else if (instrument === 'flute') {
    buildFluteBody(group, pads);
  } else {
    buildSaxophoneBody(group, pads);
  }

  const glowColor = new THREE.Color(0xf97316);

  return {
    group,
    setFingeringMask(mask: number) {
      for (const pad of pads) {
        pad.targetClosed = (mask & pad.bit) !== 0 ? 1 : 0;
      }
    },
    updateAnimation(dt: number) {
      const speed = Math.min(1, dt * 20);
      for (const pad of pads) {
        pad.currentClosed += (pad.targetClosed - pad.currentClosed) * speed;
        pad.mesh.position.lerpVectors(pad.openOffset, pad.closedOffset, pad.currentClosed);
        const mat = pad.mesh.material as THREE.MeshStandardMaterial;
        mat.emissive.copy(glowColor).multiplyScalar(pad.currentClosed * 0.7);
      }
    },
  };
}

function buildClarinetBody(group: THREE.Group, pads: PadAnimState[]): void {
  const ebony = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.3, metalness: 0.12 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.16, metalness: 0.92 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 3.2, 32), ebony);
  body.castShadow = true;
  group.add(body);

  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.27, 0.55, 32), ebony);
  bell.position.y = -1.85;
  group.add(bell);

  for (const y of [-2.12, -1.56, 0.05, 1.25]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(y < -1.8 ? 0.27 : 0.12, 0.018, 12, 32), silver);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }

  const mouthpiece = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.5, 24), ebony);
  mouthpiece.position.y = 1.85;
  group.add(mouthpiece);

  const yPositions = [0.95, 0.65, 0.35, -0.25, -0.55, -0.85];
  yPositions.forEach((y, idx) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.032, 22), silver.clone());
    pad.rotation.x = Math.PI / 2;
    const openOffset = new THREE.Vector3(0, y, 0.17);
    const closedOffset = new THREE.Vector3(0, y, 0.125);
    pad.position.copy(openOffset);
    pad.userData = { fingerBit: KEY_BITS_ORDER[idx] };
    group.add(pad);
    pads.push({
      bit: KEY_BITS_ORDER[idx],
      mesh: pad,
      openOffset,
      closedOffset,
      targetClosed: 0,
      currentClosed: 0,
    });
  });

  [
    { bit: FINGER_BIT.THUMB, y: 0.95, zOpen: -0.17, zClosed: -0.125 },
    { bit: FINGER_BIT.OCTAVE, y: 1.18, zOpen: -0.175, zClosed: -0.13 },
  ].forEach(({ bit, y, zOpen, zClosed }) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 18), silver.clone());
    pad.rotation.x = Math.PI / 2;
    const openOffset = new THREE.Vector3(0, y, zOpen);
    const closedOffset = new THREE.Vector3(0, y, zClosed);
    pad.position.copy(openOffset);
    pad.userData = { fingerBit: bit };
    group.add(pad);
    pads.push({ bit, mesh: pad, openOffset, closedOffset, targetClosed: 0, currentClosed: 0 });
  });

  group.rotation.z = -0.18;
}

function buildRecorderBody(group: THREE.Group, pads: PadAnimState[]): void {
  const maple = new THREE.MeshStandardMaterial({ color: 0xc28b52, roughness: 0.48, metalness: 0.04 });
  const ivoryRing = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.35 });
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x3b2615, roughness: 0.65 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.085, 2.9, 28), maple);
  body.castShadow = true;
  group.add(body);

  for (const y of [-1.2, 0.95]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.09, 28), ivoryRing);
    band.position.y = y;
    group.add(band);
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.42, 24), maple);
  beak.position.y = 1.65;
  group.add(beak);

  const yPositions = [0.7, 0.44, 0.18, -0.22, -0.48, -0.74];
  yPositions.forEach((y, idx) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.032, 18), holeMat.clone());
    pad.rotation.x = Math.PI / 2;
    const openOffset = new THREE.Vector3(0, y, 0.125);
    const closedOffset = new THREE.Vector3(0, y, 0.095);
    pad.position.copy(openOffset);
    pad.userData = { fingerBit: KEY_BITS_ORDER[idx] };
    group.add(pad);
    pads.push({
      bit: KEY_BITS_ORDER[idx],
      mesh: pad,
      openOffset,
      closedOffset,
      targetClosed: 0,
      currentClosed: 0,
    });
  });

  const thumbPad = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 18), holeMat.clone());
  thumbPad.rotation.x = Math.PI / 2;
  const openOffset = new THREE.Vector3(0, 0.72, -0.125);
  const closedOffset = new THREE.Vector3(0, 0.72, -0.095);
  thumbPad.position.copy(openOffset);
  thumbPad.userData = { fingerBit: FINGER_BIT.THUMB };
  group.add(thumbPad);
  pads.push({
    bit: FINGER_BIT.THUMB,
    mesh: thumbPad,
    openOffset,
    closedOffset,
    targetClosed: 0,
    currentClosed: 0,
  });

  group.rotation.z = -0.22;
}

function buildFluteBody(group: THREE.Group, pads: PadAnimState[]): void {
  const silver = new THREE.MeshStandardMaterial({ color: 0xe4e4e7, roughness: 0.14, metalness: 0.95 });

  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 4.2, 32), silver);
  tube.rotation.z = Math.PI / 2;
  tube.castShadow = true;
  group.add(tube);

  const lipPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.16), silver);
  lipPlate.position.set(-1.55, 0.09, 0);
  group.add(lipPlate);

  const xPositions = [-0.75, -0.45, -0.15, 0.45, 0.75, 1.05];
  xPositions.forEach((x, idx) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.036, 22), silver.clone());
    const openOffset = new THREE.Vector3(x, 0.145, 0);
    const closedOffset = new THREE.Vector3(x, 0.105, 0);
    pad.position.copy(openOffset);
    pad.userData = { fingerBit: KEY_BITS_ORDER[idx] };
    group.add(pad);
    pads.push({
      bit: KEY_BITS_ORDER[idx],
      mesh: pad,
      openOffset,
      closedOffset,
      targetClosed: 0,
      currentClosed: 0,
    });
  });

  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.035, 20), silver.clone());
  const openOffset = new THREE.Vector3(-0.75, -0.135, 0);
  const closedOffset = new THREE.Vector3(-0.75, -0.095, 0);
  thumb.position.copy(openOffset);
  thumb.userData = { fingerBit: FINGER_BIT.THUMB };
  group.add(thumb);
  pads.push({
    bit: FINGER_BIT.THUMB,
    mesh: thumb,
    openOffset,
    closedOffset,
    targetClosed: 0,
    currentClosed: 0,
  });
}

function buildSaxophoneBody(group: THREE.Group, pads: PadAnimState[]): void {
  const brass = new THREE.MeshStandardMaterial({ color: 0xe5b242, roughness: 0.2, metalness: 0.92 });
  const pearl = new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.18, metalness: 0.15 });
  const mouthpieceMat = new THREE.MeshStandardMaterial({ color: 0x151519, roughness: 0.3 });

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.55, 1.65, 0),
    new THREE.Vector3(-0.15, 1.45, 0),
    new THREE.Vector3(0.0, 0.85, 0),
    new THREE.Vector3(0.02, -0.45, 0),
    new THREE.Vector3(0.18, -1.25, 0),
    new THREE.Vector3(0.68, -1.1, 0),
    new THREE.Vector3(0.88, -0.1, 0),
  ]);

  const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.145, 24, false);
  const tube = new THREE.Mesh(tubeGeo, brass);
  tube.castShadow = true;
  group.add(tube);

  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.15, 0.65, 32), brass);
  bell.position.set(0.92, 0.2, 0);
  bell.rotation.z = -0.18;
  group.add(bell);

  const mp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.35, 18), mouthpieceMat);
  mp.position.set(-0.7, 1.72, 0);
  mp.rotation.z = 1.1;
  group.add(mp);

  const yPositions = [0.85, 0.56, 0.27, -0.18, -0.46, -0.74];
  yPositions.forEach((y, idx) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.034, 20), pearl.clone());
    pad.rotation.x = Math.PI / 2;
    const openOffset = new THREE.Vector3(0.01, y, 0.215);
    const closedOffset = new THREE.Vector3(0.01, y, 0.165);
    pad.position.copy(openOffset);
    pad.userData = { fingerBit: KEY_BITS_ORDER[idx] };
    group.add(pad);
    pads.push({
      bit: KEY_BITS_ORDER[idx],
      mesh: pad,
      openOffset,
      closedOffset,
      targetClosed: 0,
      currentClosed: 0,
    });
  });

  const octPad = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.032, 18), brass.clone());
  octPad.rotation.x = Math.PI / 2;
  const openOffset = new THREE.Vector3(-0.02, 0.95, -0.2);
  const closedOffset = new THREE.Vector3(-0.02, 0.95, -0.155);
  octPad.position.copy(openOffset);
  octPad.userData = { fingerBit: FINGER_BIT.OCTAVE };
  group.add(octPad);
  pads.push({
    bit: FINGER_BIT.OCTAVE,
    mesh: octPad,
    openOffset,
    closedOffset,
    targetClosed: 0,
    currentClosed: 0,
  });
}
