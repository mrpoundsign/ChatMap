import { describe, expect, it } from 'vitest';
import {
  clusterProjectedPlaces,
  computeClusterExpandTransform,
  type ProjectedPlace,
} from '../src/shared/clusterPins.js';
import type { PlaceAggregate } from '../src/shared/types.js';

function makeProjected(
  placeKey: string,
  city: string,
  state: string,
  stateCode: string,
  country: string,
  countryCode: string,
  count: number,
  cx: number,
  cy: number,
): ProjectedPlace {
  const agg: PlaceAggregate = {
    place: {
      placeKey,
      precision: 'city',
      city,
      county: '',
      state,
      stateCode,
      country,
      countryCode,
      displayLabel: stateCode ? `${city}, ${stateCode}, ${countryCode}` : `${city}, ${country}`,
      lat: 0,
      lng: 0,
    },
    count,
    platforms: { twitch: count, youtube: 0, tiktok: 0, kick: 0, other: 0 },
    viewers: [],
    latestApprovedAt: '2026-12-14T00:00:00.000Z',
  };
  return { agg, cx, cy };
}

const SAMPLE_PLACES: ProjectedPlace[] = [
  makeProjected('us:tx:austin', 'Austin', 'Texas', 'TX', 'United States', 'US', 3, 220, 215),
  makeProjected('us:tx:dallas', 'Dallas', 'Texas', 'TX', 'United States', 'US', 4, 224, 204),
  makeProjected('us:tx:houston', 'Houston', 'Texas', 'TX', 'United States', 'US', 5, 228, 218),
  makeProjected('us:ny:new-york', 'New York', 'New York', 'NY', 'United States', 'US', 2, 295, 175),
  makeProjected('us:pa:philadelphia', 'Philadelphia', 'Pennsylvania', 'PA', 'United States', 'US', 2, 293, 179),
  makeProjected('gb:england:london', 'London', 'England', '', 'United Kingdom', 'GB', 6, 470, 128),
  makeProjected('gb:england:manchester', 'Manchester', 'England', '', 'United Kingdom', 'GB', 2, 466, 121),
  makeProjected('jp:tokyo:tokyo', 'Tokyo', 'Tokyo', '', 'Japan', 'JP', 4, 810, 195),
];

const CENTROIDS = {
  US: { cx: 235, cy: 185 },
  GB: { cx: 468, cy: 124 },
};

describe('Region pin clustering', () => {
  it('collapses all US states into one centered United States cluster at world zoom', () => {
    const nodes = clusterProjectedPlaces(SAMPLE_PLACES, 1.0, true, CENTROIDS);

    const us = nodes.find((n) => n.isCluster && n.label.startsWith('United States'));
    expect(us).toBeDefined();
    expect(us!.count).toBe(16);
    expect(us!.members).toHaveLength(5);
    expect(us!.cx).toBe(235);
    expect(us!.cy).toBe(185);

    const uk = nodes.find((n) => n.isCluster && n.label.startsWith('United Kingdom'));
    expect(uk).toBeDefined();
    expect(uk!.count).toBe(8);
    expect(uk!.members).toHaveLength(2);

    const tokyo = nodes.find((n) => n.key === 'jp:tokyo:tokyo');
    expect(tokyo).toBeDefined();
    expect(tokyo!.isCluster).toBe(false);
    expect(tokyo!.count).toBe(4);
  });

  it('expands countries into states at mid-zoom and never mislabels sub-country merges as whole country', () => {
    const stateZoom = clusterProjectedPlaces(SAMPLE_PLACES, 2.0, true, CENTROIDS);

    // Texas stays grouped as Texas
    const texas = stateZoom.find((n) => n.isCluster && n.label.includes('Texas'));
    expect(texas).toBeDefined();
    expect(texas!.count).toBe(12);

    // NY + PA proximity merge says "NY & PA, US", NOT "United States (2 locations)"
    const eastCoast = stateZoom.find((n) => n.isCluster && n.label.includes('NY & PA'));
    expect(eastCoast).toBeDefined();
    expect(eastCoast!.count).toBe(4);
    expect(stateZoom.some((n) => n.label.startsWith('United States'))).toBe(false);
  });

  it('progressively expands into every individual city when zoomed in', () => {
    const midZoom = clusterProjectedPlaces(SAMPLE_PLACES, 3.5, true, CENTROIDS);
    const fullZoom = clusterProjectedPlaces(SAMPLE_PLACES, 5.5, true, CENTROIDS);

    expect(midZoom.length).toBeGreaterThan(4);
    expect(fullZoom).toHaveLength(SAMPLE_PLACES.length);
    expect(fullZoom.every((n) => !n.isCluster)).toBe(true);
  });

  it('returns unclustered pins when clustering is disabled', () => {
    const nodes = clusterProjectedPlaces(SAMPLE_PLACES, 1.0, false, CENTROIDS);
    expect(nodes).toHaveLength(SAMPLE_PLACES.length);
    expect(nodes.every((n) => !n.isCluster)).toBe(true);
  });

  it('steps cleanly from Country -> State -> City on click-to-expand', () => {
    const worldNodes = clusterProjectedPlaces(SAMPLE_PLACES, 1.0, true, CENTROIDS);
    const us = worldNodes.find((n) => n.isCluster && n.label.startsWith('United States'))!;
    const stateStep = computeClusterExpandTransform(us, 1.0, 960, 500);
    expect(stateStep.k).toBeGreaterThanOrEqual(1.75);
    expect(stateStep.k).toBeLessThanOrEqual(2.35);

    const stateNodes = clusterProjectedPlaces(SAMPLE_PLACES, stateStep.k, true, CENTROIDS);
    const texas = stateNodes.find((n) => n.isCluster && n.label.includes('Texas'))!;
    const cityStep = computeClusterExpandTransform(texas, stateStep.k, 960, 500);
    expect(cityStep.k).toBeGreaterThanOrEqual(2.9);
    expect(cityStep.k).toBeLessThanOrEqual(4.6);
  });
});
