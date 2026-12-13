import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { rememberGlobeReturn } from '@/lib/globeRosterReturn';
import { geoOrthographic, geoPath } from 'd3-geo';
import type { NodeWithStatus } from '@/services/api';
import type { AppliedAppearance, VisualTheme } from '@/hooks/useTheme';
import { homeViewPanelId, useViewMode } from '@/contexts/ViewModeContext';
import { formatCompactRate } from '@/components/cards/cardFormat';
import { formatReading } from '@/lib/liveTelemetry';
import { buildEarthRegions, buildHubArcs, hubRegionCode, type EarthRegion } from '@/components/earth/earthRegions';
import { buildEarthPolygons } from '@/components/earth/earthPolygons';
import { earthSpinFps, type EarthMarkerStyle } from '@/components/earth/earthPerformance';
import { createFrameProbe } from './frameProbe';
import { advanceGlobeCamera, createGlobeCamera, markerClassName, regionCardPosition, regionsKey, type RegionCardLayout } from './globeState';
import { drawHubRoutes, prepareHubRoutes, type HubRoutePalette } from './hubRoutes';
import { createGlobeBasemap } from './globeBasemap';
import { createIslandBasemap } from './islandBasemap';
import { GlobeRegionChooser } from './GlobeRegionChooser';
import {
  COBE_RADIUS,
  anglesFor,
  d3Rotation,
  nearestAngle,
  projectLatLng,
  screenRadius,
  type CobeView,
} from './cobeProjection';
import './dot-globe.css';

/*
 * Cobe (MIT © 2021 Shu Ding) and Island's canvas map share a camera and overlays:
 *
 * - country outlines + fills of the regions that host nodes (2D canvas, d3-geo orthographic with
 *   cobe's exact rotation, so the shapes sit on cobe's dots),
 * - flag markers with node counts, hub ring, status pulses (HTML, positioned per frame),
 * - hub-and-spoke arcs with a travelling dash (2D canvas, lifted great circles),
 * - selection: the globe turns to the region and the region card follows its flag.
 *
 * One render loop drives cobe and the overlays together. Frame budget as before: auto-spin is
 * capped (30 / 20 fps), interaction runs at full rate, an idle globe stops, and rendering pauses
 * while the tab is hidden or the stage is off screen.
 */

export type { EarthMarkerStyle };

export interface DotGlobeProps {
  nodes: NodeWithStatus[];
  theme: VisualTheme;
  appearance: AppliedAppearance;
  className?: string;
  selectedNodeId?: string | null;
  onSelectNode?: (uuid: string) => void;
  onClearSelection?: () => void;
  hubNodeUuid?: string | null;
  respectReducedMotion?: boolean;
  autoRotate?: boolean;
  markerStyle?: EarthMarkerStyle;
}

type RGB = [number, number, number];

interface CobePalette {
  dark: number;
  baseColor: RGB;
  glowColor: RGB;
  markerColor: RGB;
  mapBrightness: number;
  diffuse: number;
  scale: number;
}

interface RegionPalette extends HubRoutePalette {
  fill: string;
  fillSelected: string;
  countryStroke: string;
  chinaFill: string;
  chinaFillSelected: string;
  chinaStroke: string;
}

type Palette = RegionPalette & (
  | { cobe: CobePalette; island?: never }
  | { island: AppliedAppearance; cobe?: never }
);

/* Original outline and pulse colors, with a more readable thin guide when motion is off. */
const PALETTES: Record<Exclude<VisualTheme, 'island'>, Palette> = {
  deepspace: {
    cobe: {
      dark: 1,
      baseColor: [0.15, 0.18, 0.28],
      glowColor: [0.0, 0.55, 0.74],
      markerColor: [0.0, 1.0, 0.9],
      mapBrightness: 6.25,
      diffuse: 1.4,
      scale: 0.98,
    },
    fill: 'rgba(0, 216, 255, 0.16)',
    fillSelected: 'rgba(0, 216, 255, 0.3)',
    countryStroke: 'rgba(0, 255, 255, 0.85)',
    chinaFill: 'rgba(248, 122, 136, 0.2)',
    chinaFillSelected: 'rgba(248, 122, 136, 0.32)',
    chinaStroke: '#fa6570',
    arcPulse: '#00e5ff',
    arcGuide: 'rgba(0, 216, 255, 0.4)',
    arcBase: 'rgba(0, 216, 255, 0.6)',
  },
  clean: {
    cobe: {
      dark: 0,
      baseColor: [0.9, 0.9, 0.92],
      glowColor: [0.88, 0.88, 0.92],
      markerColor: [0.3, 0.4, 0.8],
      mapBrightness: 8,
      diffuse: 1.2,
      scale: 1.0,
    },
    fill: 'rgba(29, 111, 209, 0.14)',
    fillSelected: 'rgba(29, 111, 209, 0.3)',
    countryStroke: 'rgba(29, 111, 209, 0.85)',
    chinaFill: 'rgba(224, 92, 111, 0.16)',
    chinaFillSelected: 'rgba(224, 92, 111, 0.28)',
    chinaStroke: '#bd2637',
    arcPulse: '#1d6fd1',
    arcGuide: 'rgba(29, 111, 209, 0.38)',
    arcBase: 'rgba(29, 111, 209, 0.6)',
  },
};

const ISLAND_PALETTES: Record<AppliedAppearance, Palette> = {
  light: {
    island: 'light',
    fill: 'rgba(40, 139, 92, .15)', fillSelected: 'rgba(20, 111, 83, .38)', countryStroke: '#528e6c',
    chinaFill: 'rgba(246, 147, 122, .33)', chinaFillSelected: 'rgba(239, 117, 96, .5)', chinaStroke: '#bd6049',
    arcPulse: '#fff9d4', arcGuide: '#ffd473', arcBase: '#ffdc82', arcCasing: '#a9692f',
  },
  dark: {
    island: 'dark',
    fill: 'rgba(169, 225, 142, .15)', fillSelected: 'rgba(217, 241, 151, .38)', countryStroke: '#d4eb9e',
    chinaFill: 'rgba(255, 181, 146, .24)', chinaFillSelected: 'rgba(255, 182, 144, .4)', chinaStroke: '#ffbd95',
    arcPulse: '#fff9d4', arcGuide: '#ffda89', arcBase: '#ffdf9e', arcCasing: '#956336',
  },
};

const INTERACTION_FPS = 60;

function dprFor(size: number) {
  const dpr = window.devicePixelRatio || 1;
  if (window.innerWidth < 640) return Math.min(dpr, 2);
  return dpr >= 2 && size <= 720 ? Math.min(dpr, 2.5) : Math.min(dpr, 2);
}

/** Map dot density (more dots on large backing buffers). */
function mapSamplesFor(size: number, style: EarthMarkerStyle) {
  const backing = size * dprFor(size);
  if (window.innerWidth < 640 || style === 'lite') return backing >= 1000 ? 10000 : 8000;
  if (backing >= 1400) return 16000;
  if (backing >= 1100) return 14000;
  if (backing >= 800) return 12000;
  return 10000;
}

function firstNode(region: EarthRegion) {
  return region.nodes.find((n) => n.status === 'online') ?? region.nodes[0];
}

interface RegionChoice {
  anchor: string;
  codes: string[];
}

export function DotGlobe({
  nodes,
  theme,
  appearance,
  className,
  selectedNodeId = null,
  onSelectNode,
  onClearSelection,
  hubNodeUuid = null,
  respectReducedMotion = true,
  autoRotate = true,
  markerStyle = 'rich',
}: DotGlobeProps) {
  const { t } = useTranslation();
  const homeKey = useLocation().key;
  const chooseRef = useRef<HTMLButtonElement>(null);
  const { setViewMode } = useViewMode();
  const slotRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const cobeCanvasRef = useRef<HTMLCanvasElement>(null);
  const islandCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const markersRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [slowDevice, setSlowDevice] = useState(false);
  const [flatMap, setFlatMap] = useState(false);
  const [regionChoice, setRegionChoice] = useState<RegionChoice | null>(null);
  const palette = theme === 'island' ? ISLAND_PALETTES[appearance] : PALETTES[theme];

  const regions = useMemo(() => buildEarthRegions(nodes), [nodes]);
  const key = regionsKey(regions);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableRegions = useMemo(() => regions, [key]);
  const regionsRef = useRef(regions);
  regionsRef.current = regions;
  const arcs = useMemo(() => prepareHubRoutes(buildHubArcs(stableRegions, hubNodeUuid)), [stableRegions, hubNodeUuid]);
  const hubCode = useMemo(() => hubRegionCode(stableRegions, hubNodeUuid), [stableRegions, hubNodeUuid]);
  const polygons = useMemo(() => {
    const outlines = buildEarthPolygons(stableRegions.map((r) => r.code));
    const china = outlines.find(({ code }) => code === 'CN');
    // Keep the atlas and its cache intact. Paint China last within the geography
    // layer so neighboring outlines cannot cover the shared red edge.
    return china ? [...outlines.filter(outline => outline !== china), china] : outlines;
  }, [stableRegions]);
  const selectedRegionCode = useMemo(() => {
    if (!selectedNodeId) return null;
    return regions.find((r) => r.nodes.some((n) => n.uuid === selectedNodeId))?.code ?? null;
  }, [regions, selectedNodeId]);

  /* motion preference */
  const [reduceMotion, setReduceMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduceMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const choiceAnchor = regionChoice?.anchor ?? null;
  const spinning = autoRotate && !slowDevice && !(respectReducedMotion && reduceMotion) && !selectedRegionCode && !regionChoice;
  const animateArcs = arcs.length > 0 && !slowDevice && !(respectReducedMotion && reduceMotion) && markerStyle !== 'lite';

  /* state read by the long-lived render loop */
  const live = useRef({
    ...createGlobeCamera(),
    size: 0,
    choiceAnchor,
    palette,
    regions: stableRegions,
    polygons,
    arcs,
    hubCode,
    selected: selectedRegionCode,
    spinning,
    animateArcs,
    markerStyle,
    spinFps: earthSpinFps(markerStyle),
  });
  Object.assign(live.current, {
    choiceAnchor,
    palette,
    regions: stableRegions,
    polygons,
    arcs,
    hubCode,
    selected: selectedRegionCode,
    spinning,
    animateArcs,
    markerStyle,
    spinFps: earthSpinFps(markerStyle),
  });
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;
  const onClearRef = useRef(onClearSelection);
  onClearRef.current = onClearSelection;
  const loopRef = useRef<{ wake: (fullRateMs?: number) => void; redrawStatic: () => void } | null>(null);

  const selectRegion = useCallback((code: string, toggle = true) => {
    const region = regionsRef.current.find((r) => r.code === code);
    if (!region) return;
    if (toggle && live.current.selected === code) {
      onClearRef.current?.();
      return;
    }
    const node = firstNode(region);
    if (node) onSelectRef.current?.(node.uuid);
  }, []);

  const focusMarker = useCallback((code: string) => {
    if (!code) { chooseRef.current?.focus({ preventScroll: true }); return; }
    const buttons = Array.from(markersRef.current?.querySelectorAll<HTMLButtonElement>('[data-globe-region]') ?? []);
    const marker = buttons.find(button => button.dataset.globeRegion === code && !button.inert);
    (marker ?? hostRef.current?.closest<HTMLElement>('.globe-stage'))?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!regionChoice) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !tipRef.current?.contains(event.target)) setRegionChoice(null);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [regionChoice]);

  /* ── square host sized from the stage ── */
  useLayoutEffect(() => {
    const slot = slotRef.current;
    const host = hostRef.current;
    if (!slot || !host) return;
    let frame = 0;
    const apply = () => {
      const rect = slot.getBoundingClientRect();
      const size = Math.floor(Math.max(0, Math.min(rect.width, rect.height)));
      if (!size || size === live.current.size) return;
      host.style.width = `${size}px`;
      host.style.height = `${size}px`;
      live.current.size = size;
      loopRef.current?.redrawStatic();
    };
    apply();
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    });
    observer.observe(slot);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  /* ── cobe + overlay loop (created once) ── */
  useEffect(() => {
    const canvas = cobeCanvasRef.current;
    const overlay = overlayRef.current;
    const markerLayer = markersRef.current;
    const host = hostRef.current;
    if (!canvas || !overlay || !markerLayer || !host) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    let size = live.current.size || host.clientWidth || 400;
    let dpr = dprFor(size);
    let samples = mapSamplesFor(size, live.current.markerStyle);
    // Island never asks for a WebGL context. Keep an existing cobe instance
    // idle across theme changes so its canvas is only reparented once.
    let globe: ReturnType<typeof createGlobeBasemap> | undefined;
    let islandMap: ReturnType<typeof createIslandBasemap> | undefined;
    let islandCanvas: HTMLCanvasElement | null = null;
    let basemapUsable = true;
    const onContextLost = () => {
      basemapUsable = false;
      setFlatMap(true);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    /* overlay canvas (country outlines, arcs) */
    const sizeOverlay = () => {
      overlay.width = Math.round(size * dpr);
      overlay.height = Math.round(size * dpr);
      overlay.style.width = `${size}px`;
      overlay.style.height = `${size}px`;
    };
    sizeOverlay();
    const projection = geoOrthographic().clipAngle(90).precision(0.3);
    const path = geoPath(projection, ctx);

    /* Keep a region's button (and keyboard focus) stable across status/style updates. */
    const markerEls = new Map<string, HTMLButtonElement>();
    const stage = host.closest<HTMLElement>('.globe-stage');
    const returnMarkerFocus = (button: HTMLButtonElement) => {
      if (document.activeElement === button) stage?.focus({ preventScroll: true });
    };
    const markerHasKeyboardFocus = () => {
      const active = document.activeElement;
      return active !== null && markerLayer.contains(active) && active.matches(':focus-visible');
    };
    let builtRegions: readonly EarthRegion[] | null = null;
    let builtStyle: EarthMarkerStyle | null = null;
    const buildMarkers = () => {
      const s = live.current;
      if (s.regions === builtRegions && s.markerStyle === builtStyle) return;
      builtRegions = s.regions;
      builtStyle = s.markerStyle;
      const codes = new Set(s.regions.map(region => region.code));
      for (const [code, button] of markerEls) {
        if (codes.has(code)) continue;
        returnMarkerFocus(button);
        button.remove();
        markerEls.delete(code);
      }
      for (const region of s.regions) {
        let button = markerEls.get(region.code);
        if (!button) {
          button = document.createElement('button');
          button.type = 'button';
          button.tabIndex = -1;
          button.inert = true;
          button.setAttribute('aria-hidden', 'true');
          const code = region.code;
          button.dataset.globeRegion = code;
          const hit = document.createElement('span');
          hit.className = 'dot-marker-target';
          hit.setAttribute('aria-hidden', 'true');
          button.appendChild(hit);
          button.addEventListener('pointerdown', (event) => event.stopPropagation());
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (event.detail > 0) {
              const codes = new Set([code]);
              for (const hit of document.elementsFromPoint(event.clientX, event.clientY)) {
                const other = hit.closest<HTMLButtonElement>('button[data-globe-region]');
                if (other && !other.inert && markerLayer.contains(other) && other.dataset.globeRegion) codes.add(other.dataset.globeRegion);
              }
              if (codes.size > 1) {
                // Pause only while choosing. Keep every geographic anchor in place.
                live.current.targetPhi = null;
                live.current.targetTheta = null;
                setRegionChoice({ anchor: code, codes: [...codes].sort() });
                return;
              }
            }
            setRegionChoice(null);
            selectRegion(code);
          });
          markerLayer.appendChild(button);
          markerEls.set(code, button);
        }
        button.className = `${markerClassName(region, s.markerStyle, s.selected, s.hubCode)}${button.inert ? ' is-hidden' : ''}`;
        button.setAttribute('aria-label', region.unknown === region.nodes.length ? region.code : `${region.code} · ${region.online}/${region.nodes.length}`);
        button.setAttribute('aria-pressed', String(region.code === s.selected));
        const image = button.querySelector('img');
        const badge = button.querySelector('.dot-marker-count');
        if (s.markerStyle === 'lite') {
          image?.remove();
          badge?.remove();
        } else {
          if (!image) {
            const img = document.createElement('img');
            img.src = `/assets/flags/${region.code}.svg`;
            img.alt = '';
            img.draggable = false;
            button.prepend(img);
          }
          if (region.nodes.length > 1) {
            const count = badge ?? document.createElement('span');
            count.className = 'dot-marker-count';
            count.textContent = String(region.nodes.length);
            if (!badge) button.appendChild(count);
          } else {
            badge?.remove();
          }
        }
      }
    };

    /* Cache card geometry on resize, not on every animation frame. */
    let cardLayout: RegionCardLayout | null = null;
    let cardDirty = true;
    let observedTip: HTMLDivElement | null = null;
    let observedMarker: HTMLButtonElement | null = null;
    let lastCardPosition = '';
    const cardResize = new ResizeObserver(() => {
      cardDirty = true;
      wake();
    });
    if (slotRef.current) cardResize.observe(slotRef.current);
    const followCard = (point: { x: number; y: number; z: number } | null) => {
      const tip = tipRef.current;
      const slot = slotRef.current;
      const marker = markerEls.get(live.current.choiceAnchor ?? live.current.selected ?? '') ?? null;
      if (tip !== observedTip || marker !== observedMarker) {
        if (observedTip) cardResize.unobserve(observedTip);
        if (observedMarker) cardResize.unobserve(observedMarker);
        observedTip = tip;
        observedMarker = marker;
        if (tip) cardResize.observe(tip);
        if (marker) cardResize.observe(marker);
        cardDirty = true;
        lastCardPosition = '';
      }
      if (!tip || !slot) return;
      if (!point || point.z <= 0.08 || window.innerWidth <= 768) {
        if (lastCardPosition !== 'docked') {
          tip.style.left = '';
          tip.style.top = '';
          tip.classList.add('is-docked');
          lastCardPosition = 'docked';
        }
        return;
      }
      if (cardDirty || !cardLayout) {
        cardLayout = {
          slotWidth: slot.clientWidth,
          slotHeight: slot.clientHeight,
          globeSize: size,
          markerWidth: marker?.offsetWidth ?? 0,
          markerHeight: marker?.offsetHeight ?? 0,
          cardWidth: tip.offsetWidth,
          cardHeight: tip.offsetHeight,
        };
        cardDirty = false;
      }
      const { left, top } = regionCardPosition(point.x, point.y, cardLayout);
      const position = `${left},${top}`;
      if (position === lastCardPosition) return;
      lastCardPosition = position;
      tip.classList.remove('is-docked');
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    };

    /* ── drawing ── */
    let lastMarkerKey = '';
    let appliedPalette: Palette | undefined;
    const drawFrame = (now: number) => {
      const s = live.current;
      const view: CobeView = { phi: s.phi, theta: s.theta, size, scale: s.palette.cobe?.scale ?? 1 };
      const r = screenRadius(view);
      projection.rotate(d3Rotation(s.phi, s.theta)).scale(r).translate([size / 2, size / 2]);

      if (s.palette.island) {
        if (islandCanvas !== islandCanvasRef.current) {
          islandCanvas = islandCanvasRef.current;
          islandMap = islandCanvas && createIslandBasemap(islandCanvas, projection);
        }
        islandMap?.(view, dpr, s.palette.island);
      } else {
        islandCanvas = null;
        islandMap = undefined;
        if (globe === undefined) {
          globe = createGlobeBasemap(canvas, {
            devicePixelRatio: dpr, width: size, height: size, mapSamples: samples, markers: [],
            ...s.palette.cobe, phi: s.phi, theta: s.theta,
          });
          basemapUsable = globe !== null;
          setFlatMap(!basemapUsable);
        } else if (basemapUsable && s.palette !== appliedPalette) {
          globe?.update({ ...s.palette.cobe, phi: s.phi, theta: s.theta });
        } else if (basemapUsable) {
          globe?.update({ phi: s.phi, theta: s.theta });
        }
      }
      appliedPalette = s.palette;

      // country outlines and fills
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.lineJoin = 'round';
      for (const polygon of s.polygons) {
        const selected = polygon.code === s.selected;
        const china = polygon.code === 'CN';
        ctx.beginPath();
        path(polygon.geometry as Parameters<typeof path>[0]);
        ctx.fillStyle = china
          ? (selected ? s.palette.chinaFillSelected : s.palette.chinaFill)
          : (selected ? s.palette.fillSelected : s.palette.fill);
        ctx.fill();
        ctx.lineWidth = china ? 1.2 : selected ? 2 : 1.1;
        ctx.strokeStyle = china ? s.palette.chinaStroke : s.palette.countryStroke;
        ctx.stroke();
      }

      drawHubRoutes(ctx, s.arcs, view, s.palette, s.animateArcs, now);

      // flags follow their regions
      buildMarkers();
      const markerKey = `${s.selected}|${s.hubCode}`;
      const classesChanged = markerKey !== lastMarkerKey;
      lastMarkerKey = markerKey;
      let cardPoint = null;
      for (const region of s.regions) {
        const el = markerEls.get(region.code);
        if (!el) continue;
        const p = projectLatLng(region.lat, region.lng, view);
        if (region.code === (s.choiceAnchor ?? s.selected)) cardPoint = p;
        const front = p.z > 0.08;
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(var(--dm-scale, 1)) translate(-50%, -50%)`;
        if (front === el.inert) {
          if (!front) returnMarkerFocus(el);
          el.inert = !front;
          el.tabIndex = front ? 0 : -1;
          if (front) el.removeAttribute('aria-hidden');
          else el.setAttribute('aria-hidden', 'true');
          el.classList.toggle('is-hidden', !front);
        }
        if (classesChanged) {
          el.classList.toggle('is-selected', region.code === s.selected);
          el.classList.toggle('is-hub', region.code === s.hubCode);
          el.setAttribute('aria-pressed', String(region.code === s.selected));
        }
      }
      followCard(cardPoint);
    };

    /* ── loop ── */
    let raf = 0;
    let timer = 0;
    let lastDraw = 0;
    let fullRateUntil = 0;
    let stopped = document.hidden;
    let onScreen = true;
    let dragging: { x: number; y: number; phi: number; theta: number; moved: number } | null = null;
    let slow = false;
    const probe = createFrameProbe((duration) => wake(duration), () => {
      slow = true;
      setSlowDevice(true);
    });

    const interval = () => {
      const now = performance.now();
      if (dragging || live.current.targetPhi !== null || now < fullRateUntil) return 1000 / INTERACTION_FPS;
      if (slow) return 1000;
      if (live.current.spinning && !markerHasKeyboardFocus()) return 1000 / live.current.spinFps;
      if (live.current.animateArcs) return 1000 / 20;
      return Number.POSITIVE_INFINITY; // idle: no frames until something changes
    };

    const tick = (now: number) => {
      raf = 0;
      if (stopped || !onScreen) return;
      const step = interval();
      if (lastDraw && now - lastDraw < step - 2) {
        schedule(step - (now - lastDraw));
        return;
      }
      const dt = lastDraw ? Math.min(0.05, (now - lastDraw) / 1000) : 1 / INTERACTION_FPS;
      lastDraw = now;
      const s = live.current;
      advanceGlobeCamera(s, dt, !dragging && s.spinning && !markerHasKeyboardFocus());
      probe.frame();
      drawFrame(now);
      schedule(interval());
    };

    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (stopped || !onScreen || !Number.isFinite(delay)) return; // paused / idle
      if (delay > 20) {
        timer = window.setTimeout(() => {
          raf = requestAnimationFrame(tick);
        }, delay - 16);
      } else {
        raf = requestAnimationFrame(tick);
      }
    };

    const wake = (fullRateMs = 0) => {
      if (fullRateMs > 0) fullRateUntil = Math.max(fullRateUntil, performance.now() + fullRateMs);
      if (!stopped && onScreen && !raf) {
        lastDraw = 0; // Explicit redraws must also wake an idle globe.
        schedule(0);
      }
    };
    loopRef.current = {
      wake,
      redrawStatic: () => {
        const next = live.current.size;
        if (next && next !== size) {
          size = next;
          cardDirty = true;
          const nextDpr = dprFor(size);
          const nextSamples = mapSamplesFor(size, live.current.markerStyle);
          const patch: Record<string, number> = { width: size, height: size };
          if (nextDpr !== dpr) patch.devicePixelRatio = nextDpr;
          if (nextSamples !== samples) patch.mapSamples = nextSamples;
          dpr = nextDpr;
          samples = nextSamples;
          if (basemapUsable) globe?.update(patch);
          sizeOverlay();
        }
        if (!stopped && onScreen) drawFrame(performance.now());
        wake();
      },
    };

    /* first frame, then reveal */
    if (!stopped && onScreen) drawFrame(performance.now());
    const readyTimer = window.setTimeout(() => setReady(true), 80);
    wake();

    /* drag to rotate (both axes), click on empty globe clears the selection */
    const onPointerDown = (event: PointerEvent) => {
      dragging = { x: event.clientX, y: event.clientY, phi: live.current.phi, theta: live.current.theta, moved: 0 };
      live.current.targetPhi = null;
      live.current.targetTheta = null;
      host.setPointerCapture(event.pointerId);
      host.classList.add('is-dragging');
      wake();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - dragging.x;
      const dy = event.clientY - dragging.y;
      dragging.moved = Math.max(dragging.moved, Math.abs(dx) + Math.abs(dy));
      live.current.phi = dragging.phi + dx / 200;
      live.current.theta = Math.max(-1.2, Math.min(1.2, dragging.theta + dy / 300));
      wake();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return;
      const moved = dragging.moved;
      dragging = null;
      host.classList.remove('is-dragging');
      if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
      if (moved < 4 && live.current.selected) onClearRef.current?.();
      wake(300);
    };
    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);

    // A keyboard user can inspect a visible marker without the planet rotating it away.
    const onMarkerFocusChange = () => wake();
    markerLayer.addEventListener('focusin', onMarkerFocusChange);
    markerLayer.addEventListener('focusout', onMarkerFocusChange);

    /* pause while hidden / off screen */
    const syncRunning = () => {
      stopped = document.hidden;
      probe.setRunning(!stopped && onScreen);
      if (stopped || !onScreen) schedule(Number.POSITIVE_INFINITY);
      else wake();
    };
    syncRunning();
    document.addEventListener('visibilitychange', syncRunning);
    const onResize = () => {
      cardDirty = true;
      wake();
    };
    window.addEventListener('resize', onResize);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      syncRunning();
    });
    visibility.observe(host);

    return () => {
      loopRef.current = null;
      window.clearTimeout(timer);
      window.clearTimeout(readyTimer);
      probe.dispose();
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', syncRunning);
      window.removeEventListener('resize', onResize);
      visibility.disconnect();
      cardResize.disconnect();
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      markerLayer.removeEventListener('focusin', onMarkerFocusChange);
      markerLayer.removeEventListener('focusout', onMarkerFocusChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      markerLayer.replaceChildren();
      globe?.destroy();
    };
  }, [selectRegion]);

  /* Repaint even when the tone changes on a stationary Island globe. */
  useLayoutEffect(() => {
    loopRef.current?.redrawStatic();
  }, [palette]);

  /* ── data / selection / spin changes: one redraw, then the loop decides its rate ── */
  useEffect(() => {
    loopRef.current?.redrawStatic();
  }, [stableRegions, polygons, arcs, hubCode, selectedRegionCode, choiceAnchor, markerStyle, spinning, animateArcs]);

  /* ── turn to the selected region ── */
  useEffect(() => {
    if (!selectedRegionCode) return;
    const region = regionsRef.current.find((r) => r.code === selectedRegionCode);
    if (!region) return;
    const target = anglesFor(region.lat, region.lng);
    const phi = nearestAngle(live.current.phi, target.phi);
    const theta = Math.max(-1.2, Math.min(1.2, target.theta * 0.85));
    if (respectReducedMotion && reduceMotion) {
      Object.assign(live.current, { phi, theta, targetPhi: null, targetTheta: null });
      loopRef.current?.redrawStatic();
    } else {
      Object.assign(live.current, { targetPhi: phi, targetTheta: theta });
      loopRef.current?.wake(1500);
    }
  }, [selectedRegionCode, respectReducedMotion, reduceMotion]);

  useEffect(() => {
    if (!selectedNodeId || regionChoice) return;
    const onKey = (event: KeyboardEvent) => {
      // Escape belongs to the top modal, not the globe preview behind it.
      if (event.key === 'Escape' && !event.defaultPrevented &&
          !document.querySelector('[role="dialog"][aria-modal="true"]')) {
        if (selectedRegionCode) focusMarker(selectedRegionCode);
        onClearRef.current?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedNodeId, regionChoice, selectedRegionCode, focusMarker]);

  const tipRegion = selectedRegionCode ? regions.find((r) => r.code === selectedRegionCode) : undefined;
  const choices = regionChoice?.codes.filter(code => stableRegions.some(region => region.code === code)) ?? [];
  const showCards = () => {
    const tabs = Array.from(document.querySelectorAll<HTMLElement>(`header [role="tab"][aria-controls="${homeViewPanelId('grid')}"]`));
    tabs.find(tab => tab.getClientRects().length > 0)?.focus({ preventScroll: true });
    setViewMode('grid');
  };

  return (
    <div ref={slotRef} className={`dot-globe-slot ${className ?? ''}`}>
      {theme === 'deepspace' && <div className="globe-radar-layer" aria-hidden>
        <div className="radar-scan" />
        <div className="globe-radar-ring globe-radar-ring-60" />
        <div className="globe-radar-ring globe-radar-ring-40" />
        <div className="globe-radar-ring globe-radar-ring-20" />
      </div>}
      {stableRegions.length > 0 && (
        <button type="button" ref={chooseRef} className="globe-keyboard-choose sr-only focus:not-sr-only"
          onClick={() => setRegionChoice({ anchor: '', codes: stableRegions.map(r => r.code) })}>
          {t('earth.chooseRegion')}
        </button>
      )}
      {/* cobe reparents its canvas. A CSS fallback must not insert a sibling before it. */}
      <div
        ref={hostRef}
        className={`dot-globe-host${ready ? ' is-ready' : ''}${flatMap && palette.cobe ? ' is-flat-map' : ''}`}
        style={flatMap && palette.cobe ? { '--globe-disc-size': `${COBE_RADIUS * palette.cobe.scale * 100}%` } as CSSProperties : undefined}
      >
        <canvas ref={cobeCanvasRef} className="dot-globe-cobe" aria-hidden />
        {theme === 'island' && <canvas ref={islandCanvasRef} className="dot-globe-island" aria-hidden />}
        <canvas ref={overlayRef} className="dot-globe-overlay" aria-hidden />
        <div ref={markersRef} className="dot-globe-markers" />
      </div>
      {flatMap && palette.cobe && !tipRegion && choices.length === 0 && (
        <div className="globe-flat-notice">
          <span role="status" title={t('earth.unavailableHint')}>{t('earth.unavailable')}</span>
          <button type="button" onClick={showCards}>{t('earth.openCards')}</button>
        </div>
      )}
      {regionChoice && choices.length > 0 ? (
        <GlobeRegionChooser
          key={regionChoice.codes.join(',')}
          codes={choices}
          panelRef={tipRef}
          onClose={() => { focusMarker(regionChoice.anchor); setRegionChoice(null); }}
          onLeave={() => setRegionChoice(null)}
          onPick={code => {
            setRegionChoice(null);
            selectRegion(code, false);
            requestAnimationFrame(() => tipRef.current?.querySelector<HTMLButtonElement>('.earth-tooltip-item.is-selected')?.focus({ preventScroll: true }));
          }}
        />
      ) : tipRegion && (
        <div
          ref={tipRef}
          className="earth-tooltip is-open is-docked"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          role="group"
          aria-label={tipRegion.code}
        >
          <div className="earth-tooltip-head">
            <span className="earth-tooltip-title">
              <img src={`/assets/flags/${tipRegion.code}.svg`} alt="" />
              {tipRegion.code}
            </span>
            <span className="earth-tooltip-status">
              {tipRegion.unknown === tipRegion.nodes.length ? '—' : t('earth.onlineOf', { online: tipRegion.online, total: tipRegion.nodes.length })}
            </span>
            <button type="button" className="globe-region-close" aria-label={t('action.close')}
              onClick={() => { focusMarker(tipRegion.code); onClearRef.current?.(); }}>
              <X size={16} aria-hidden />
            </button>
          </div>
          <ul className="earth-tooltip-list">
            {tipRegion.nodes.map((node) => (
              <li key={node.uuid}>
                <button
                  type="button"
                  className={`earth-tooltip-item is-${node.status}${
                    node.uuid === selectedNodeId ? ' is-selected' : ''
                  }`}
                  aria-pressed={node.uuid === selectedNodeId}
                  onClick={() => onSelectRef.current?.(node.uuid)}
                >
                  <span>{node.name}</span>
                  {node.status !== 'unknown' && <span className="sr-only">{t(`status.${node.status}`)}</span>}
                </button>
              </li>
            ))}
          </ul>
          {(tipRegion.online > 0 || tipRegion.unknown > 0) && (
            <div className="earth-tooltip-speed">
              <span>↑ {formatReading(tipRegion.up, formatCompactRate)}</span>
              <span>↓ {formatReading(tipRegion.down, formatCompactRate)}</span>
            </div>
          )}
          {selectedNodeId && (
            <Link className="earth-tooltip-detail" onClick={event => {
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) rememberGlobeReturn(homeKey, selectedNodeId);
            }} to={`/node/${encodeURIComponent(selectedNodeId)}`}>
              {t('action.detail')}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export default DotGlobe;
