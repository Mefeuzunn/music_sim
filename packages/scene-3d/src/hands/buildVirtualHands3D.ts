import * as THREE from 'three';

export interface VirtualHandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface VirtualHands3DHandle {
  group: THREE.Group;
  updateHands: (hands: VirtualHandLandmark[][], depthOffsetZ?: number) => void;
  dispose: () => void;
}

// Standard MediaPipe 21-keypoint hand anatomical bone connections
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

const FINGERTIP_SET = new Set([4, 8, 12, 16, 20]);

interface HandRig {
  root: THREE.Group;
  joints: THREE.Mesh[];
  bones: THREE.Mesh[];
}

/**
 * Full 21-joint + 23-bone articulated 3D virtual hands (2 hands = 42 tracked joints).
 * Provides clear spatial feedback for both Studio Mode and Camera AR Mode.
 */
export function buildVirtualHands3D(): VirtualHands3DHandle {
  const group = new THREE.Group();
  const rigs: HandRig[] = [];

  const jointGeo = new THREE.SphereGeometry(0.042, 14, 14);
  const tipGeo = new THREE.SphereGeometry(0.062, 16, 16);
  const boneGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 10);

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.2,
  });

  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.9,
    roughness: 0.15,
    metalness: 0.1,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0369a1,
    emissiveIntensity: 0.25,
    roughness: 0.35,
    metalness: 0.2,
    transparent: true,
    opacity: 0.85,
  });

  for (let h = 0; h < 2; h++) {
    const root = new THREE.Group();
    root.visible = false;
    const joints: THREE.Mesh[] = [];
    const bones: THREE.Mesh[] = [];

    for (let j = 0; j < 21; j++) {
      const mesh = new THREE.Mesh(
        FINGERTIP_SET.has(j) ? tipGeo : jointGeo,
        FINGERTIP_SET.has(j) ? tipMat : jointMat
      );
      root.add(mesh);
      joints.push(mesh);
    }

    for (let b = 0; b < HAND_CONNECTIONS.length; b++) {
      const bone = new THREE.Mesh(boneGeo, boneMat);
      root.add(bone);
      bones.push(bone);
    }

    group.add(root);
    rigs.push({ root, joints, bones });
  }

  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const midVec = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  return {
    group,
    updateHands(hands: VirtualHandLandmark[][], depthOffsetZ = 0.65) {
      for (let h = 0; h < 2; h++) {
        const rig = rigs[h];
        const lm = hands[h];
        if (!lm || lm.length < 21) {
          rig.root.visible = false;
          continue;
        }
        rig.root.visible = true;

        // Position all 21 joints
        for (let j = 0; j < 21; j++) {
          const pt = lm[j];
          const wx = (pt.x - 0.5) * 5.2;
          const wy = (0.5 - pt.y) * 3.1;
          const wz = depthOffsetZ - pt.z * 2.2;
          rig.joints[j].position.set(wx, wy, wz);
        }

        // Orient & stretch all 23 bone segments between joints
        for (let b = 0; b < HAND_CONNECTIONS.length; b++) {
          const [aIdx, bIdx] = HAND_CONNECTIONS[b];
          const posA = rig.joints[aIdx].position;
          const posB = rig.joints[bIdx].position;

          dirVec.subVectors(posB, posA);
          const length = dirVec.length();
          if (length < 0.0001) continue;

          midVec.addVectors(posA, posB).multiplyScalar(0.5);
          const bone = rig.bones[b];
          bone.position.copy(midVec);
          bone.scale.set(1, length, 1);

          dirVec.normalize();
          quat.setFromUnitVectors(upVec, dirVec);
          bone.quaternion.copy(quat);
        }
      }
    },
    dispose() {
      jointGeo.dispose();
      tipGeo.dispose();
      boneGeo.dispose();
      jointMat.dispose();
      tipMat.dispose();
      boneMat.dispose();
    },
  };
}
