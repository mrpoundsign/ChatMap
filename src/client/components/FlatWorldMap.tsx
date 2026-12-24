import { useEffect, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesTopo from 'world-atlas/countries-110m.json';
import usStatesTopo from 'us-atlas/states-10m.json';
import {
  clusterProjectedPlaces,
  computeClusterExpandTransform,
  type MapClusterNode,
  type ProjectedPlace,
} from '../../shared/clusterPins.js';
import {
  FALLBACK_COUNTRIES,
  ISO_NUMERIC_TO_ALPHA2,
  US_FIPS_TO_POSTAL,
  formatPrecisionLabel,
} from '../../shared/geoCodes.js';
import { interpolateHex, resolveTier } from '../../shared/themes.js';
import type {
  MapTheme,
  MapViewPreset,
  PlaceAggregate,
} from '../../shared/types.js';

const SVG_W = 960;
const SVG_H = 500;

function pinFontSize(radius: number, count: number): number {
  const digits = String(count).length;
  const digitFactor = digits >= 3 ? 0.7 : digits === 2 ? 0.86 : 1;
  return radius * 0.92 * digitFactor;
}

interface ViewTransform {
  k: number;
  x: number;
  y: number;
}

const VIEW_PRESETS: Record<MapViewPreset, { label: string; transform: ViewTransform }> = {
  world: { label: 'World', transform: { k: 1, x: 0, y: 0 } },
  north_america: {
    label: 'North America',
    transform: { k: 2.35, x: -310, y: -155 },
  },
  europe: { label: 'Europe', transform: { k: 3.1, x: -1070, y: -185 } },
  asia_pacific: {
    label: 'Asia-Pacific',
    transform: { k: 2.1, x: -750, y: -165 },
  },
  south_america: {
    label: 'South America',
    transform: { k: 2.6, x: -490, y: -510 },
  },
};

const projection = geoNaturalEarth1().fitExtent(
  [
    [14, 14],
    [SVG_W - 14, SVG_H - 14],
  ],
  { type: 'Sphere' },
);
const pathGen = geoPath(projection);
const graticulePath = pathGen(geoGraticule10()) ?? '';
const spherePath = pathGen({ type: 'Sphere' }) ?? '';

const worldFeatures = feature(
  countriesTopo as unknown as Topology<{ countries: GeometryCollection }>,
  (countriesTopo as unknown as Topology<{ countries: GeometryCollection }>).objects
    .countries,
).features;

const usStateFeatures = feature(
  usStatesTopo as unknown as Topology<{ states: GeometryCollection }>,
  (usStatesTopo as unknown as Topology<{ states: GeometryCollection }>).objects
    .states,
).features;

const PRECOMPUTED_COUNTRIES = worldFeatures
  .map((f, idx) => {
    const idStr = String(f.id ?? idx).padStart(3, '0');
    const alpha2 = ISO_NUMERIC_TO_ALPHA2[idStr] ?? '';
    return {
      key: `${idStr}-${idx}`,
      alpha2,
      d: pathGen(f) ?? '',
    };
  })
  .filter((c) => c.d.length > 0);

const PRECOMPUTED_US_STATES = usStateFeatures
  .map((f, idx) => {
    const fips = String(f.id ?? idx).padStart(2, '0');
    const postal = US_FIPS_TO_POSTAL[fips] ?? '';
    return {
      key: `us-${fips}-${idx}`,
      postal,
      d: pathGen(f) ?? '',
    };
  })
  .filter((s) => s.d.length > 0);

const COUNTRY_CENTROIDS: Record<string, { cx: number; cy: number }> = {};
for (const country of FALLBACK_COUNTRIES) {
  const coords = projection([country.lng, country.lat]);
  if (coords && country.countryCode) {
    COUNTRY_CENTROIDS[country.countryCode] = { cx: coords[0], cy: coords[1] };
  }
}

export interface FlatWorldMapProps {
  theme: MapTheme;
  places: PlaceAggregate[];
  countryCounts: Record<string, number>;
  stateCounts: Record<string, number>;
  selectedPlaceKey?: string | null;
  onSelectPlace?: (place: PlaceAggregate | null) => void;
  recentPlaceKeys?: Set<string>;
  overlayMode?: boolean;
  hideLegend?: boolean;
  hideControls?: boolean;
  heightStyle?: string;
}

export function FlatWorldMap({
  theme,
  places,
  countryCounts,
  stateCounts,
  selectedPlaceKey,
  onSelectPlace,
  recentPlaceKeys,
  overlayMode = false,
  hideLegend = false,
  hideControls = false,
  heightStyle,
}: FlatWorldMapProps) {
  const [transform, setTransform] = useState<ViewTransform>(
    () => VIEW_PRESETS[theme.defaultView]?.transform ?? VIEW_PRESETS.world.transform,
  );
  const [hovered, setHovered] = useState<{
    node: MapClusterNode;
    px: number;
    py: number;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const animRef = useRef<number | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origTx: 0, origTy: 0 });

  const cancelAnimation = () => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  };

  useEffect(() => () => cancelAnimation(), []);

  useEffect(() => {
    cancelAnimation();
    setTransform(
      VIEW_PRESETS[theme.defaultView]?.transform ?? VIEW_PRESETS.world.transform,
    );
  }, [theme.defaultView]);

  const maxCountryCount = useMemo(() => {
    const vals = Object.values(countryCounts);
    return vals.length ? Math.max(...vals) : 1;
  }, [countryCounts]);

  const maxStateCount = useMemo(() => {
    const vals = Object.values(stateCounts);
    return vals.length ? Math.max(...vals) : 1;
  }, [stateCounts]);

  const baseProjected = useMemo(() => {
    const out: ProjectedPlace[] = [];
    for (const agg of places) {
      const coords = projection([agg.place.lng, agg.place.lat]);
      if (!coords) continue;
      out.push({ agg, cx: coords[0], cy: coords[1] });
    }
    return out;
  }, [places]);

  const renderedNodes = useMemo(() => {
    return clusterProjectedPlaces(
      baseProjected,
      transform.k,
      theme.clusterPins,
      COUNTRY_CENTROIDS,
    );
  }, [baseProjected, transform.k, theme.clusterPins]);

  const clampTransform = (k: number, x: number, y: number): ViewTransform => {
    const clampedK = Math.max(1, Math.min(8, k));
    const minX = SVG_W - SVG_W * clampedK;
    const minY = SVG_H - SVG_H * clampedK;
    return {
      k: clampedK,
      x: Math.min(0, Math.max(minX, x)),
      y: Math.min(0, Math.max(minY, y)),
    };
  };

  const animateToTransform = (target: ViewTransform) => {
    cancelAnimation();
    const start = { ...transform };
    const clampedTarget = clampTransform(target.k, target.x, target.y);
    const startTime = performance.now();
    const duration = 240;

    const step = (now: number) => {
      const raw = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - raw, 3);
      setTransform({
        k: start.k + (clampedTarget.k - start.k) * ease,
        x: start.x + (clampedTarget.x - start.x) * ease,
        y: start.y + (clampedTarget.y - start.y) * ease,
      });
      if (raw < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        animRef.current = null;
      }
    };
    animRef.current = requestAnimationFrame(step);
  };

  const zoomAtPoint = (factor: number, clientX?: number, clientY?: number) => {
    cancelAnimation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = clientX !== undefined ? ((clientX - rect.left) / rect.width) * SVG_W : SVG_W / 2;
    const py = clientY !== undefined ? ((clientY - rect.top) / rect.height) * SVG_H : SVG_H / 2;

    setTransform((prev) => {
      const nextK = Math.max(1, Math.min(8, prev.k * factor));
      const worldX = (px - prev.x) / prev.k;
      const worldY = (py - prev.y) / prev.k;
      const nextX = px - worldX * nextK;
      const nextY = py - worldY * nextK;
      return clampTransform(nextK, nextX, nextY);
    });
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (hideControls) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    zoomAtPoint(factor, e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (hideControls) return;
    if ((e.target as Element).closest('[data-pin="true"]')) return;
    cancelAnimation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origTx: transform.x,
      origTy: transform.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.startX) / rect.width) * SVG_W;
    const dy = ((e.clientY - dragRef.current.startY) / rect.height) * SVG_H;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      dragRef.current.moved = true;
    }
    setTransform((prev) =>
      clampTransform(
        prev.k,
        dragRef.current.origTx + dx,
        dragRef.current.origTy + dy,
      ),
    );
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const getRegionFill = (count: number, maxCount: number): string => {
    if (!theme.choroplethEnabled || count <= 0) {
      return theme.landColor;
    }
    const t =
      maxCount <= 1
        ? 0.45
        : Math.max(0.18, Math.log1p(count) / Math.log1p(maxCount));
    return interpolateHex(theme.choroplethLowColor, theme.choroplethHighColor, t);
  };

  const showTooltipForNode = (node: MapClusterNode) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = node.cx * transform.k + transform.x;
    const sy = node.cy * transform.k + transform.y;
    const px = (sx / SVG_W) * rect.width;
    const py = (sy / SVG_H) * rect.height;
    setHovered({ node, px, py });
  };

  const surfaceBg = theme.transparentOcean ? 'transparent' : theme.oceanColor;
  const invScale = 1 / Math.sqrt(transform.k);

  return (
    <div
      className={`map-canvas-surface${overlayMode ? ' overlay-mode' : ''}`}
      style={{
        background: surfaceBg,
        ...(heightStyle ? { height: heightStyle, minHeight: heightStyle } : {}),
      }}
    >
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label="Interactive flat world viewer map"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (!dragRef.current.moved && !(e.target as Element).closest('[data-pin="true"]')) {
            onSelectPlace?.(null);
          }
        }}
      >
        <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
          {/* Ocean Sphere */}
          <path
            d={spherePath}
            fill={theme.transparentOcean ? 'none' : theme.oceanColor}
            stroke={theme.borderColor}
            strokeOpacity={theme.transparentOcean ? 0 : 0.45}
            strokeWidth={0.75 * invScale}
          />

          {/* Graticule lines */}
          {theme.showGraticule && (
            <path
              d={graticulePath}
              fill="none"
              stroke={theme.graticuleColor}
              strokeWidth={0.45 * invScale}
              strokeOpacity={0.7}
            />
          )}

          {/* Countries */}
          <g>
            {PRECOMPUTED_COUNTRIES.map((c) => {
              const count = c.alpha2 ? countryCounts[c.alpha2] ?? 0 : 0;
              const fill =
                c.alpha2 === 'US' && theme.showUsStates
                  ? theme.landColor
                  : getRegionFill(count, maxCountryCount);
              return (
                <path
                  key={c.key}
                  d={c.d}
                  fill={fill}
                  stroke={theme.borderColor}
                  strokeWidth={0.55 * invScale}
                />
              );
            })}
          </g>

          {/* US States overlay */}
          {theme.showUsStates && (
            <g>
              {PRECOMPUTED_US_STATES.map((st) => {
                const count = st.postal ? stateCounts[st.postal] ?? 0 : 0;
                const fill = getRegionFill(count, maxStateCount);
                return (
                  <path
                    key={st.key}
                    d={st.d}
                    fill={fill}
                    stroke={theme.borderColor}
                    strokeWidth={0.45 * invScale}
                    strokeOpacity={0.85}
                  />
                );
              })}
            </g>
          )}

          {/* Viewer Pins & Regional Clusters */}
          {theme.showPins !== false && (
          <g>
            {renderedNodes.map((node) => {
              const { tier, index: tierIndex } = resolveTier(node.count, theme.tiers);
              const tierColor = tier.color;
              const isRecent = node.members.some((m) =>
                recentPlaceKeys?.has(m.place.placeKey),
              );

              if (node.isCluster) {
                const clusterR = (7.2 + tierIndex * 1.45) * invScale;
                const handleExpand = () => {
                  if (overlayMode) return;
                  setHovered(null);
                  animateToTransform(
                    computeClusterExpandTransform(node, transform.k, SVG_W, SVG_H),
                  );
                };
                return (
                  <g
                    key={node.key}
                    data-pin="true"
                    transform={`translate(${node.cx}, ${node.cy})`}
                    style={{ cursor: overlayMode ? 'default' : 'pointer' }}
                    tabIndex={overlayMode ? -1 : 0}
                    role={overlayMode ? undefined : 'button'}
                    aria-label={`${node.label}: ${node.count} ${node.count === 1 ? 'viewer' : 'viewers'}. Activate to zoom in and expand.`}
                    onMouseEnter={() => showTooltipForNode(node)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => showTooltipForNode(node)}
                    onBlur={() => setHovered(null)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleExpand();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleExpand();
                      }
                    }}
                  >
                    <circle
                      className="pin-focus-ring"
                      r={clusterR * 1.65}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={1.6 * invScale}
                    />
                    {isRecent && (
                      <circle
                        r={clusterR * 1.6}
                        fill="none"
                        stroke={tierColor}
                        strokeWidth={1.6 * invScale}
                        className="pin-pulse-ring"
                      />
                    )}
                    <circle
                      r={clusterR * 1.38}
                      fill={tierColor}
                      fillOpacity={0.22}
                      stroke={tierColor}
                      strokeWidth={1.0 * invScale}
                      strokeDasharray={`${2.4 * invScale} ${1.6 * invScale}`}
                    />
                    <circle
                      r={clusterR}
                      fill={tierColor}
                      stroke="#0f172a"
                      strokeWidth={1.1 * invScale}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#0f172a"
                      fontWeight={700}
                      fontSize={pinFontSize(clusterR, node.count)}
                    >
                      {node.count}
                    </text>
                  </g>
                );
              }

              const agg = node.members[0]!;
              const isSelected = selectedPlaceKey === agg.place.placeKey;
              const baseR = (4.2 + tierIndex * 1.45) * invScale;
              return (
                <g
                  key={agg.place.placeKey}
                  data-pin="true"
                  transform={`translate(${node.cx}, ${node.cy})`}
                  style={{ cursor: 'pointer' }}
                  tabIndex={overlayMode ? -1 : 0}
                  role={overlayMode ? undefined : 'button'}
                  aria-label={`${agg.place.displayLabel}: ${agg.count} ${agg.count === 1 ? 'viewer' : 'viewers'}`}
                  onMouseEnter={() => showTooltipForNode(node)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => showTooltipForNode(node)}
                  onBlur={() => setHovered(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPlace?.(agg);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectPlace?.(agg);
                    }
                  }}
                >
                  <circle
                    className="pin-focus-ring"
                    cx={0}
                    cy={theme.pinStyle === 'pushpin' ? -baseR * 1.85 : 0}
                    r={baseR * 1.65}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={1.6 * invScale}
                  />
                  {(isSelected || isRecent) && (
                    <circle
                      cx={0}
                      cy={theme.pinStyle === 'pushpin' ? -baseR * 1.85 : 0}
                      r={baseR * 1.7}
                      fill="none"
                      stroke={tierColor}
                      strokeWidth={1.6 * invScale}
                      className={isRecent ? 'pin-pulse-ring' : undefined}
                    />
                  )}

                  {theme.pinStyle === 'pushpin' ? (
                    <g>
                      <line
                        x1={0}
                        y1={0}
                        x2={0}
                        y2={-baseR * 1.65}
                        stroke="#ffffff"
                        strokeWidth={1.1 * invScale}
                      />
                      <circle
                        cx={0}
                        cy={-baseR * 1.85}
                        r={agg.count >= 2 ? baseR * 1.25 : baseR * 1.05}
                        fill={tierColor}
                        stroke="#0f172a"
                        strokeWidth={0.9 * invScale}
                      />
                      {agg.count >= 2 ? (
                        <text
                          x={0}
                          y={-baseR * 1.85}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#0f172a"
                          fontWeight={700}
                          fontSize={pinFontSize(baseR * 1.25, agg.count)}
                        >
                          {agg.count}
                        </text>
                      ) : (
                        <circle
                          cx={-baseR * 0.28}
                          cy={-baseR * 2.1}
                          r={baseR * 0.28}
                          fill="#ffffff"
                          fillOpacity={0.7}
                        />
                      )}
                    </g>
                  ) : theme.pinStyle === 'badge' ? (
                    <g>
                      <circle
                        r={baseR * 1.25}
                        fill={tierColor}
                        stroke="#0f172a"
                        strokeWidth={0.9 * invScale}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#0f172a"
                        fontWeight={700}
                        fontSize={pinFontSize(baseR * 1.25, agg.count)}
                      >
                        {agg.count}
                      </text>
                    </g>
                  ) : (
                    <g>
                      <circle
                        r={agg.count >= 2 ? baseR * 1.18 : baseR}
                        fill={tierColor}
                        stroke="#ffffff"
                        strokeWidth={0.95 * invScale}
                      />
                      {agg.count >= 2 && (
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#0f172a"
                          fontWeight={700}
                          fontSize={pinFontSize(baseR * 1.18, agg.count)}
                        >
                          {agg.count}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
          )}
        </g>
      </svg>

      {/* Hover Tooltip */}
      {hovered && !overlayMode && (
        <div
          className="map-tooltip"
          style={{ left: `${hovered.px}px`, top: `${hovered.py}px` }}
        >
          <strong>{hovered.node.label}</strong>
          <div>
            {hovered.node.count}{' '}
            {hovered.node.count === 1 ? 'viewer' : 'viewers'} &middot;{' '}
            {hovered.node.isCluster
              ? 'Click or zoom in to expand'
              : formatPrecisionLabel(hovered.node.members[0]!.place.precision)}
          </div>
        </div>
      )}

      {/* Map zoom & framing controls */}
      {!hideControls && (
        <div className="map-controls no-print">
          <div className="map-control-row">
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom in"
              onClick={() => zoomAtPoint(1.35)}
            >
              +
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Zoom out"
              onClick={() => zoomAtPoint(1 / 1.35)}
            >
              -
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                animateToTransform(
                  VIEW_PRESETS[theme.defaultView]?.transform ??
                    VIEW_PRESETS.world.transform,
                )
              }
            >
              Reset
            </button>
          </div>
          <div className="map-control-row">
            <select
              aria-label="Jump to region"
              className="select"
              style={{ padding: '0.2rem 0.45rem', fontSize: '0.78rem' }}
              value=""
              onChange={(e) => {
                const preset = VIEW_PRESETS[e.target.value as MapViewPreset];
                if (preset) animateToTransform(preset.transform);
              }}
            >
              <option value="" disabled>
                Region...
              </option>
              {(Object.keys(VIEW_PRESETS) as MapViewPreset[]).map((key) => (
                <option key={key} value={key}>
                  {VIEW_PRESETS[key].label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Legend */}
      {!hideLegend && (theme.showPins !== false || theme.choroplethEnabled) && (
        <div className="map-legend" aria-label="Map count legend">
          {theme.showPins !== false ? (
            theme.tiers.map((tier) => (
              <span key={tier.minCount} className="legend-item">
                <span
                  className="color-swatch"
                  style={{ backgroundColor: tier.color }}
                  aria-hidden="true"
                />
                <span>{tier.label}</span>
              </span>
            ))
          ) : (
            <span className="legend-item">
              <span>Lower count</span>
              <span
                aria-hidden="true"
                style={{
                  width: '72px',
                  height: '10px',
                  borderRadius: '999px',
                  border: '1px solid rgba(255, 255, 255, 0.35)',
                  background: `linear-gradient(90deg, ${theme.choroplethLowColor}, ${theme.choroplethHighColor})`,
                  display: 'inline-block',
                }}
              />
              <span>Higher count</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
