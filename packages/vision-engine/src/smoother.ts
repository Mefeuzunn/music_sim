import { OneEuroFilter } from '1eurofilter';
import type { Landmark3D } from './types';

interface AxisFilter {
  x: OneEuroFilter;
  y: OneEuroFilter;
  z: OneEuroFilter;
}

/**
 * Applies adaptive One Euro Filtering to all 21 3D hand landmarks per hand.
 * Eliminates webcam micro-jitter while preserving low-latency fast finger strikes.
 */
export class HandLandmarkSmoother {
  private readonly filters = new Map<string, AxisFilter[]>();
  private readonly freq: number;
  private readonly minCutoff: number;
  private readonly beta: number;

  constructor(freq = 60, minCutoff = 1.4, beta = 0.25) {
    this.freq = freq;
    this.minCutoff = minCutoff;
    this.beta = beta;
  }

  public smooth(handKey: string, raw: Landmark3D[], timestampSec: number): Landmark3D[] {
    let handFilters = this.filters.get(handKey);
    if (!handFilters || handFilters.length !== raw.length) {
      handFilters = raw.map(() => ({
        x: new OneEuroFilter(this.freq, this.minCutoff, this.beta, 1.0),
        y: new OneEuroFilter(this.freq, this.minCutoff, this.beta, 1.0),
        z: new OneEuroFilter(this.freq, this.minCutoff, this.beta, 1.0),
      }));
      this.filters.set(handKey, handFilters);
    }

    return raw.map((pt, i) => ({
      x: handFilters[i].x.filter(pt.x, timestampSec),
      y: handFilters[i].y.filter(pt.y, timestampSec),
      z: handFilters[i].z.filter(pt.z, timestampSec),
    }));
  }

  public reset(): void {
    this.filters.clear();
  }
}
