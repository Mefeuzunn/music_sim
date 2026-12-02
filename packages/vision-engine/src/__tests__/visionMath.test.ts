import { describe, expect, it } from 'vitest';
import {
  computePinchRatio2D,
  isFingerFolded2D,
  updatePinchHysteresis,
} from '../index';

describe('vision-engine 2D tactile pinch & fold math', () => {
  it('computes scale-invariant 2D pinch ratio accurately', () => {
    const open = computePinchRatio2D(
      { x: 0.2, y: 0.5, z: 0 },
      { x: 0.36, y: 0.5, z: 0 },
      0.2
    );
    expect(open).toBeCloseTo(0.8, 2);

    const pinched = computePinchRatio2D(
      { x: 0.2, y: 0.5, z: 0 },
      { x: 0.24, y: 0.5, z: 0 },
      0.2
    );
    expect(pinched).toBeCloseTo(0.2, 2);
  });

  it('triggers and releases 2D pinch cleanly with zero stuck states', () => {
    expect(updatePinchHysteresis(0.55, false)).toBe(false);
    expect(updatePinchHysteresis(0.32, false)).toBe(true);
    expect(updatePinchHysteresis(0.42, true)).toBe(true);
    expect(updatePinchHysteresis(0.48, true)).toBe(false);
  });

  it('detects 2D finger fold without relying on noisy Z depth', () => {
    const wrist = { x: 0.5, y: 0.8, z: 0 };
    const pip = { x: 0.5, y: 0.5, z: 0 };
    const tipStraight = { x: 0.5, y: 0.3, z: 0 };
    const tipFolded = { x: 0.5, y: 0.65, z: 0 };

    expect(isFingerFolded2D(wrist, pip, tipStraight, false)).toBe(false);
    expect(isFingerFolded2D(wrist, pip, tipFolded, false)).toBe(true);
    expect(isFingerFolded2D(wrist, pip, tipStraight, true)).toBe(false);
  });
});
