import { useRef, useState, useEffect, useCallback } from "react";
import { StarMapRenderer } from "./StarMapRenderer";
import {
  localSiderealTime,
  quatFromRADec,
  quatToRADec,
  quatFromAxisAngle,
  quatMultiply,
  quatNormalize,
  quatSlerp,
  quatRotateVec3,
  vec3ToRADec,
  raDecToVec3,
} from "./astronomy";
import type {
  Star,
  Constellations,
  MapState,
  TooltipInfo,
  Quat,
  Vec3,
} from "./types";

/** Converts longitude [-180...180] to Right Ascension in hours [0...24] */
function lonToRA(lon: number): number {
  return (lon < 0 ? lon + 360 : lon) / 15;
}

/** Ease-out cubic for smooth deceleration */
function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/** Ease-in-out cubic for smooth cinematic acceleration/deceleration */
function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** FOV limits */
const FOV_MIN = 0.5; // extreme telescope zoom
const FOV_MAX = 120; // ultra-wide panoramic
const FOV_DEFAULT = 60; // comfortable default

/** How long the pointer must rest on a star before its info card shows (ms) */
const HOVER_DELAY = 450;

/** Fixed date for SSR to prevent hydration mismatch */
const SSR_DATE = new Date("2024-01-01T00:00:00Z");

/** Derive centralRA/centralDec from camera quaternion */
function deriveRADec(q: Quat): { centralRA: number; centralDec: number } {
  const { ra, dec } = quatToRADec(q);
  return { centralRA: ra, centralDec: dec };
}

export function useStarMap(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
) {
  const rendererRef = useRef<StarMapRenderer | null>(null);
  const starsRef = useRef<Star[]>([]);
  const consRef = useRef<Constellations>({});
  const rafRef = useRef<number>(0);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const dragStartQuat = useRef<Quat>([0, 0, 0, 1]);
  const velocityRef = useRef({ vx: 0, vy: 0 }); // pixels/ms
  const lastDragPos = useRef({ x: 0, y: 0, t: 0 });
  const inertiaRaf = useRef<number>(0);
  const zoomAnimRaf = useRef<number>(0);
  const interactionRaf = useRef<number>(0);
  const interactionTarget = useRef<{ fov: number; quat: Quat } | null>(null);
  const keysDown = useRef<Set<string>>(new Set());
  const hoveredStarRef = useRef<Star | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeRaf = useRef<number>(0);
  const isZooming = useRef(false);
  const showModalRef = useRef(false);
  const preZoomState = useRef<{
    cameraQuat: Quat;
    fov: number;
  } | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null);
  const [showModal, _setShowModal] = useState(false);
  const [modalStar, setModalStar] = useState<Star | null>(null);

  // Wrapper to keep showModalRef in sync for the resize handler
  const setShowModal = useCallback(
    (v: boolean | ((prev: boolean) => boolean)) => {
      _setShowModal((prev) => {
        const next = typeof v === "function" ? v(prev) : v;
        showModalRef.current = next;
        return next;
      });
    },
    [],
  );
  const [isLocating, setIsLocating] = useState(false);
  const [modalClosing, setModalClosing] = useState(false);

  const [mapState, setMapState] = useState<MapState>(() => {
    const lon = -74.006;
    const lat = 40.7128;
    const lstHours = localSiderealTime(SSR_DATE, lon) / 15;
    const initQuat = quatFromRADec(lstHours, lat);
    const { centralRA, centralDec } = deriveRADec(initQuat);

    return {
      latitude: lat,
      longitude: lon,
      date: SSR_DATE,
      fov: FOV_DEFAULT,
      cameraQuat: initQuat,
      centralRA,
      centralDec,
      showConstellations: true,
      showLabels: true,
      showGrid: false,
      selectedStar: null,
      magnitudeMin: -1.5,
      magnitudeMax: 7.0,
      constellationFilter: "",
      fadeFilter: "",
      hoveredConstellation: null,
      inactiveAlpha: 1.0,
    };
  });

  const mapStateRef = useRef<MapState>(mapState);
  mapStateRef.current = mapState;

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  // Drop any waiting hover card on unmount
  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  const startInteractionLoop = useCallback(() => {
    if (interactionRaf.current !== 0) return;

    const tick = () => {
      const current = mapStateRef.current;

      // Process held keys for continuous smooth movement
      if (keysDown.current.size > 0) {
        const step = current.fov * 0.015; // Small step per frame for buttery smoothness
        const stepRad = (step * Math.PI) / 180;
        let nextTargetFov = interactionTarget.current
          ? interactionTarget.current.fov
          : current.fov;
        let nextTargetQuat = interactionTarget.current
          ? interactionTarget.current.quat
          : current.cameraQuat;

        if (keysDown.current.has("ArrowUp")) {
          const rightAxis = quatRotateVec3(nextTargetQuat, [0, -1, 0]);
          const rotV = quatFromAxisAngle(rightAxis, stepRad);
          nextTargetQuat = quatNormalize(quatMultiply(rotV, nextTargetQuat));
        }
        if (keysDown.current.has("ArrowDown")) {
          const rightAxis = quatRotateVec3(nextTargetQuat, [0, -1, 0]);
          const rotV = quatFromAxisAngle(rightAxis, -stepRad);
          nextTargetQuat = quatNormalize(quatMultiply(rotV, nextTargetQuat));
        }
        if (keysDown.current.has("ArrowLeft")) {
          const upAxis = quatRotateVec3(nextTargetQuat, [0, 0, 1]);
          const rotH = quatFromAxisAngle(upAxis, stepRad);
          nextTargetQuat = quatNormalize(quatMultiply(rotH, nextTargetQuat));
        }
        if (keysDown.current.has("ArrowRight")) {
          const upAxis = quatRotateVec3(nextTargetQuat, [0, 0, 1]);
          const rotH = quatFromAxisAngle(upAxis, -stepRad);
          nextTargetQuat = quatNormalize(quatMultiply(rotH, nextTargetQuat));
        }
        if (keysDown.current.has("PageUp")) {
          nextTargetFov = Math.max(FOV_MIN, nextTargetFov * 0.98);
        }
        if (keysDown.current.has("PageDown")) {
          nextTargetFov = Math.min(FOV_MAX, nextTargetFov * 1.02);
        }

        interactionTarget.current = {
          fov: nextTargetFov,
          quat: nextTargetQuat,
        };
      }

      const target = interactionTarget.current;
      if (!target) {
        interactionRaf.current = 0;
        return;
      }

      const fovDist = target.fov - current.fov;

      // Simple spring-like lerp (chase logic)
      // Using a factor of 0.2 per frame (~60fps) creates a very smooth "elastic" settling
      const fovStep = fovDist * 0.2;
      const nextFov = current.fov + fovStep;

      // Slerp the quaternion for smooth rotation
      // We use a slightly higher factor for rotation to keep it snappy
      const nextQuat = quatNormalize(
        quatSlerp(current.cameraQuat, target.quat, 0.25),
      );

      const { centralRA, centralDec } = deriveRADec(nextQuat);

      setMapState((s) => ({
        ...s,
        fov: nextFov,
        cameraQuat: nextQuat,
        centralRA,
        centralDec,
      }));

      // Check if we've arrived (thresholds for performance)
      const isFovClose = Math.abs(fovDist) < 0.001;
      // For quats, check dot product closeness
      const dot =
        nextQuat[0] * target.quat[0] +
        nextQuat[1] * target.quat[1] +
        nextQuat[2] * target.quat[2] +
        nextQuat[3] * target.quat[3];

      if (isFovClose && Math.abs(dot) > 0.9999) {
        interactionTarget.current = null;
        interactionRaf.current = 0;
      } else {
        interactionRaf.current = requestAnimationFrame(tick);
      }
    };
    interactionRaf.current = requestAnimationFrame(tick);
  }, []);

  // Load data
  useEffect(() => {
    async function loadData() {
      try {
        const [starsRes, linesRes, namesRes, consRes] = await Promise.all([
          fetch("/new-data/stars.6.json").then((r) => r.json()),
          fetch("/new-data/constellations.lines.json").then((r) => r.json()),
          fetch("/new-data/starnames.json").then((r) => r.json()),
          fetch("/new-data/constellations.json").then((r) => r.json()),
        ]);

        const starNames = namesRes as any;

        // 1. Process Stars
        const conNamesMap = new Map<string, string>();
        consRes.features.forEach((f: any) => {
          // Store both original and lowercase for robust lookup
          conNamesMap.set(f.id, f.properties.name);
          conNamesMap.set(f.id.toLowerCase(), f.properties.name);
        });

        const catalogStars: Star[] = starsRes.features.map((f: any) => {
          const hipId = f.id.toString();
          const nameInfo = starNames[hipId] || { c: "UNK" };
          const [lon, lat] = f.geometry.coordinates;
          const conAbbr = nameInfo.c || "UNK";

          return {
            id: parseInt(hipId, 10),
            name: nameInfo.name || null,
            con: conAbbr,
            conName:
              conNamesMap.get(conAbbr) ||
              conNamesMap.get(conAbbr.toLowerCase()) ||
              conAbbr,
            ra: lonToRA(lon),
            dec: lat,
            mag:
              typeof f.properties.mag === "number"
                ? f.properties.mag
                : parseFloat(f.properties.mag) || 6.0,
            bv:
              typeof f.properties.bv === "number"
                ? f.properties.bv
                : parseFloat(f.properties.bv) || 0.5,
            desig: nameInfo.desig,
            gl: nameInfo.gl,
            hd: nameInfo.hd,
          };
        });

        // 2. Process Constellations
        const constellations: Constellations = {};
        const linesMap = new Map<string, any>();
        linesRes.features.forEach((f: any) => linesMap.set(f.id, f));

        consRes.features.forEach((f: any) => {
          const id = f.id;
          const lineFeature = linesMap.get(id);
          const lines: [number, number][][] = [];

          if (lineFeature && lineFeature.geometry.coordinates) {
            // MultiLineString coordinates: [[[lon, lat], ...], ...]
            lineFeature.geometry.coordinates.forEach((segment: any) => {
              const raDecSegment: [number, number][] = segment.map(
                ([lon, lat]: [number, number]) => [lonToRA(lon), lat],
              );
              lines.push(raDecSegment);
            });
          }

          constellations[id] = {
            id,
            name: f.properties.name,
            lines,
            labelPosition: f.geometry?.coordinates
              ? [lonToRA(f.geometry.coordinates[0]), f.geometry.coordinates[1]]
              : undefined,
          };
        });

        starsRef.current = catalogStars;
        consRef.current = constellations;
        setLoaded(true);
      } catch (err) {
        console.error("Failed to load star map data:", err);
      }
    }

    loadData();
  }, []);

  // Sync date/time on mount to fix SSR hydration mismatch
  useEffect(() => {
    const now = new Date();
    const lon = mapStateRef.current.longitude;
    const lat = mapStateRef.current.latitude;
    const lstHours = localSiderealTime(now, lon) / 15;
    const initQuat = quatFromRADec(lstHours, lat);
    const { centralRA, centralDec } = deriveRADec(initQuat);

    setMapState((s) => ({
      ...s,
      date: now,
      cameraQuat: initQuat,
      centralRA,
      centralDec,
    }));
  }, []);

  // Init renderer
  useEffect(() => {
    if (canvasRef.current && !rendererRef.current) {
      rendererRef.current = new StarMapRenderer(canvasRef.current);
    }
  }, [canvasRef]);

  // Render loop
  useEffect(() => {
    if (!loaded || !rendererRef.current) return;

    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rendererRef.current!.render(
        starsRef.current,
        consRef.current,
        mapState,
        showModal,
      );
    });

    return () => cancelAnimationFrame(rafRef.current);
  }, [loaded, mapState, showModal]);

  // Resize handler — reads from refs to avoid stale closures and unnecessary re-creations
  const handleResize = useCallback(
    (w: number, h: number) => {
      rendererRef.current?.resize(w, h);
      if (loaded) {
        rendererRef.current?.render(
          starsRef.current,
          consRef.current,
          mapStateRef.current,
          showModalRef.current,
        );
      }
    },
    [loaded],
  );

  // ===== Drag → Quaternion rotation =====

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    cancelAnimationFrame(inertiaRaf.current);
    cancelAnimationFrame(interactionRaf.current);
    interactionRaf.current = 0;
    interactionTarget.current = null;

    isDragging.current = true;
    hoveredStarRef.current = null;
    clearHoverTimer();
    setTooltip(null);
    dragStart.current = { x: e.clientX, y: e.clientY };
    // Read from ref to avoid stale closure capturing an outdated quaternion
    dragStartQuat.current = mapStateRef.current.cameraQuat;
    lastDragPos.current = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
    };
    velocityRef.current = { vx: 0, vy: 0 };
  }, [clearHoverTimer]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging.current) {
        // Hover hit test
        if (rendererRef.current) {
          const rect = canvasRef.current?.getBoundingClientRect();
          if (rect) {
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const hit = rendererRef.current.hitTest(mx, my);
            let conHit: string | null = null;
            if (!hit) {
              conHit = rendererRef.current.hitTestConstellation(
                mx,
                my,
                consRef.current,
                mapStateRef.current,
              );

              // If a specific constellation is filtered, ignore hover for all other constellations
              if (
                conHit &&
                mapStateRef.current.constellationFilter &&
                conHit !== mapStateRef.current.constellationFilter
              ) {
                conHit = null;
              }
            }

            if (canvasRef.current) {
              canvasRef.current.style.cursor =
                hit || conHit ? "pointer" : "grab";
            }

            if (mapStateRef.current.hoveredConstellation !== conHit) {
              setMapState((s) => ({ ...s, hoveredConstellation: conHit }));
            }

            // Show the star info card only after the pointer rests on a star
            // for HOVER_DELAY, so quick sweeps over the map do not flash it.
            if (hoveredStarRef.current !== hit) {
              hoveredStarRef.current = hit;
              clearHoverTimer();
              setTooltip(null);

              if (hit) {
                const { clientX, clientY } = e;
                hoverTimerRef.current = setTimeout(() => {
                  hoverTimerRef.current = null;
                  setTooltip({ star: hit, screenX: clientX, screenY: clientY });
                }, HOVER_DELAY);
              }
            }
          }
        }
        return;
      }

      if (canvasRef.current) {
        canvasRef.current.style.cursor = "grabbing";
      }

      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;

      // Build incremental rotation from total drag distance
      // Read FOV from ref to avoid stale closure
      const currentFov = mapStateRef.current.fov;
      const w = canvasRef.current?.clientWidth || 800;
      const h = canvasRef.current?.clientHeight || 600;
      const fovRad = (currentFov * Math.PI) / 180;
      const pixelsPerRadian = Math.min(w, h) / 2 / Math.tan(fovRad / 2);

      const angleX = dx / pixelsPerRadian;
      const angleY = dy / pixelsPerRadian;

      // Use the start quaternion's local axes for consistent drag
      const upAxis = quatRotateVec3(dragStartQuat.current, [0, 0, 1]);
      const rightAxis = quatRotateVec3(dragStartQuat.current, [0, -1, 0]);

      const qH = quatFromAxisAngle(upAxis, angleX);
      const qV = quatFromAxisAngle(rightAxis, angleY);
      const dragQuat = quatNormalize(quatMultiply(qV, qH));

      const newQuat = quatNormalize(
        quatMultiply(dragQuat, dragStartQuat.current),
      );

      interactionTarget.current = {
        fov: mapStateRef.current.fov,
        quat: newQuat,
      };
      startInteractionLoop();

      // Track velocity for inertia
      const now = performance.now();
      const dt = now - lastDragPos.current.t;
      if (dt > 0) {
        const pdx = e.clientX - lastDragPos.current.x;
        const pdy = e.clientY - lastDragPos.current.y;
        const instVx = pdx / dt;
        const instVy = pdy / dt;

        // Exponential moving average for stable, smooth velocity tracking
        velocityRef.current = {
          vx: velocityRef.current.vx * 0.5 + instVx * 0.5,
          vy: velocityRef.current.vy * 0.5 + instVy * 0.5,
        };
      }
      lastDragPos.current = { x: e.clientX, y: e.clientY, t: now };
    },
    [canvasRef, startInteractionLoop, clearHoverTimer],
  );

  const handleMouseUp = useCallback(() => {
    // Leaving the canvas or ending a drag drops the card and any waiting timer
    clearHoverTimer();
    isDragging.current = false;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = "grab";
    }

    // Stop chasing the interaction target so we don't snap/bounce back upon release
    cancelAnimationFrame(interactionRaf.current);
    interactionRaf.current = 0;
    interactionTarget.current = null;

    // Launch inertia if velocity is significant and recent
    const now = performance.now();
    let { vx, vy } = velocityRef.current;

    // If the user held the mouse still for more than 50ms before releasing, kill inertia
    if (now - lastDragPos.current.t > 50) {
      vx = 0;
      vy = 0;
    }

    // Google Maps style: strict cap on max release velocity so it never spins out of control if flicked too hard
    const maxVelocity = 2.0; // pixels per ms
    const clampedVx = Math.max(-maxVelocity, Math.min(maxVelocity, vx));
    const clampedVy = Math.max(-maxVelocity, Math.min(maxVelocity, vy));

    const speed = Math.sqrt(clampedVx * clampedVx + clampedVy * clampedVy);
    if (speed < 0.05) return;

    // Stronger friction (0.95 instead of 0.92) for a smoother, longer glide
    const frictionBase = 0.95;
    let curVx = clampedVx;
    let curVy = clampedVy;
    let lastTime = performance.now();

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(now - lastTime, 32); // Cap dt to avoid huge jumps if tab lags
      lastTime = now;

      // Normalize friction so it decays exactly the same on 60Hz, 120Hz, and 144Hz monitors
      const frameRatio = dt / 16.666;
      const friction = Math.pow(frictionBase, frameRatio);

      curVx *= friction;
      curVy *= friction;
      if (Math.abs(curVx) < 0.001 && Math.abs(curVy) < 0.001) return;

      // Apply exact velocity based on elapsed time (pixels per millisecond * dt)
      const pixelDx = curVx * dt;
      const pixelDy = curVy * dt;

      setMapState((s) => {
        const w = canvasRef.current?.clientWidth || 800;
        const h = canvasRef.current?.clientHeight || 600;
        const fovRad = (s.fov * Math.PI) / 180;
        const pixelsPerRadian = Math.min(w, h) / 2 / Math.tan(fovRad / 2);

        const angleX = pixelDx / pixelsPerRadian;
        const angleY = pixelDy / pixelsPerRadian;

        const upAxis = quatRotateVec3(s.cameraQuat, [0, 0, 1]);
        const rightAxis = quatRotateVec3(s.cameraQuat, [0, -1, 0]);

        const qH = quatFromAxisAngle(upAxis, angleX);
        const qV = quatFromAxisAngle(rightAxis, angleY);
        const dragQuat = quatNormalize(quatMultiply(qV, qH));

        const newQuat = quatNormalize(quatMultiply(dragQuat, s.cameraQuat));
        const { centralRA, centralDec } = deriveRADec(newQuat);

        return { ...s, cameraQuat: newQuat, centralRA, centralDec };
      });

      inertiaRaf.current = requestAnimationFrame(tick);
    };
    inertiaRaf.current = requestAnimationFrame(tick);
  }, [canvasRef, clearHoverTimer]);

  const focusStar = useCallback((star: Star) => {
    // Cancel any running animations
    cancelAnimationFrame(inertiaRaf.current);
    cancelAnimationFrame(zoomAnimRaf.current);

    // Internal helper: Zoom into the target star
    const startZoomIn = (
      targetStar: Star,
      originalState: { cameraQuat: Quat; fov: number },
    ) => {
      // Ensure we have a zoom-out state saved
      preZoomState.current = originalState;

      setMapState((s) => ({ ...s, selectedStar: targetStar }));
      setTooltip(null);
      setModalStar(targetStar);

      isZooming.current = true;
      const startTime = performance.now();
      const duration = 2000; // Slower, highly cinematic zoom-in
      const targetFov = 0.2; // very tight zoom on the star
      const targetQuat = quatFromRADec(targetStar.ra, targetStar.dec);

      const startQuat = mapStateRef.current.cameraQuat;
      const startFov = mapStateRef.current.fov;

      const animTick = () => {
        const now = performance.now();
        const rawT = Math.min(1, (now - startTime) / duration);

        // Decouple: Rotate to face star in the first 75% of time, zoom in the last 60%
        const rotRawT = Math.min(1, rawT / 0.75);
        const zoomRawT = Math.max(0, (rawT - 0.4) / 0.6);

        const tRot = easeInOutCubic(rotRawT);
        const tZoom = easeInOutCubic(zoomRawT);

        const newQuat = quatSlerp(startQuat, targetQuat, tRot);
        const newFov = startFov + (targetFov - startFov) * tZoom;
        const { centralRA, centralDec } = deriveRADec(newQuat);

        setMapState((s) => ({
          ...s,
          cameraQuat: newQuat,
          fov: newFov,
          centralRA,
          centralDec,
        }));

        if (rawT < 1) {
          zoomAnimRaf.current = requestAnimationFrame(animTick);
        } else {
          isZooming.current = false;
          setShowModal(true); // Open modal!
        }
      };

      zoomAnimRaf.current = requestAnimationFrame(animTick);
    };

    // If already zoomed in (modal is open), we must zoom OUT first, rotate, then zoom back IN
    // as one single unified animation with overlapping phases (no pause between them)
    if (preZoomState.current) {
      // Smoothly fade out the modal before starting the camera animation
      setModalClosing(true);
      isZooming.current = true;

      const savedFov = preZoomState.current.fov;

      // Update preZoomState for the new star so closeModal works correctly
      const newPreZoom = {
        cameraQuat: quatFromRADec(star.ra, star.dec),
        fov: savedFov,
      };
      preZoomState.current = newPreZoom;

      const startQuat = mapStateRef.current.cameraQuat;
      const startFov = mapStateRef.current.fov;
      const midFov = Math.max(savedFov, 15); // Wide angle for the mid-point
      const targetFov = 0.2;
      const targetQuat = quatFromRADec(star.ra, star.dec);

      // Total duration for the entire out→rotate→in sequence
      const totalDuration = 4200;

      // Delay the camera animation start by 300ms so the modal fade-out plays first
      setTimeout(() => {
        setShowModal(false);
        setModalClosing(false);

        setMapState((s) => ({ ...s, selectedStar: star }));
        setTooltip(null);
        setModalStar(star);

        // Capture start time AFTER the delay so the full animation duration plays out
        const animStartTime = performance.now();

        const unifiedTick = () => {
          const now = performance.now();
          const rawT = Math.min(1, (now - animStartTime) / totalDuration);

          // Phase 1: Zoom OUT (0% → 35% of timeline)
          const zoomOutT = easeInOutCubic(Math.min(1, rawT / 0.35));

          // Phase 2: Rotate to target (15% → 70% of timeline — overlaps with zoom-out end)
          const rotT = easeInOutCubic(
            Math.max(0, Math.min(1, (rawT - 0.15) / 0.55)),
          );

          // Phase 3: Zoom IN (60% → 100% of timeline — overlaps with rotation end)
          const zoomInT = easeInOutCubic(Math.max(0, (rawT - 0.6) / 0.4));

          // FOV: zoom out to midFov, then zoom in to targetFov
          let newFov: number;
          if (rawT < 0.5) {
            // First half: zoom out from startFov to midFov
            newFov = startFov + (midFov - startFov) * zoomOutT;
          } else {
            // Second half: zoom in from midFov to targetFov
            newFov = midFov + (targetFov - midFov) * zoomInT;
          }

          // Rotation: smooth slerp from start to target throughout the middle
          const newQuat = quatSlerp(startQuat, targetQuat, rotT);
          const { centralRA, centralDec } = deriveRADec(newQuat);

          setMapState((s) => ({
            ...s,
            cameraQuat: newQuat,
            fov: newFov,
            centralRA,
            centralDec,
          }));

          if (rawT < 1) {
            zoomAnimRaf.current = requestAnimationFrame(unifiedTick);
          } else {
            isZooming.current = false;
            setShowModal(true);
          }
        };

        zoomAnimRaf.current = requestAnimationFrame(unifiedTick);
      }, 300);
    } else {
      // Not zoomed in, just zoom straight in
      startZoomIn(star, {
        cameraQuat: quatFromRADec(star.ra, star.dec),
        fov: mapStateRef.current.fov,
      });
    }
  }, []);

  const updateConstellationFilter = useCallback((con: string) => {
    // Cancel any previous fade animation to prevent overlapping RAF loops
    cancelAnimationFrame(fadeRaf.current);

    const targetAlpha = con && con !== "" ? 0.05 : 1.0;
    const startAlpha = mapStateRef.current.inactiveAlpha;
    const fadeStartTime = performance.now();
    const fadeDuration = 600;

    // Smooth fade animation for the constellation filter transition
    const fadeTick = () => {
      const now = performance.now();
      const rawT = Math.min(1, (now - fadeStartTime) / fadeDuration);
      const t = easeInOutCubic(rawT);
      const newAlpha = startAlpha + (targetAlpha - startAlpha) * t;

      setMapState((s) => ({
        ...s,
        // Update the UI filter immediately, but keep the fade filter until we finish fading in
        constellationFilter: con,
        fadeFilter: con === "" ? s.fadeFilter : con,
        inactiveAlpha: newAlpha,
      }));

      if (rawT < 1) {
        fadeRaf.current = requestAnimationFrame(fadeTick);
      } else {
        // Animation finished, ensure fadeFilter is synced with constellationFilter
        setMapState((s) => ({ ...s, fadeFilter: con }));
      }
    };
    fadeRaf.current = requestAnimationFrame(fadeTick);

    if (con && con !== "") {
      const conStars = starsRef.current.filter((s) => s.con === con);
      if (conStars.length > 0) {
        // Find the 3D centroid of the constellation
        let sumX = 0,
          sumY = 0,
          sumZ = 0;
        for (const s of conStars) {
          const v = raDecToVec3(s.ra, s.dec);
          sumX += v[0];
          sumY += v[1];
          sumZ += v[2];
        }

        const len = Math.sqrt(sumX * sumX + sumY * sumY + sumZ * sumZ);
        if (len > 0) {
          const avgVec: Vec3 = [sumX / len, sumY / len, sumZ / len];
          const { ra, dec } = vec3ToRADec(avgVec);

          // Animate camera to the centroid
          cancelAnimationFrame(inertiaRaf.current);
          cancelAnimationFrame(zoomAnimRaf.current);

          isZooming.current = true;
          const startTime = performance.now();
          const duration = 2000;
          const targetQuat = quatFromRADec(ra, dec);
          const startQuat = mapStateRef.current.cameraQuat;
          const startFov = mapStateRef.current.fov;
          const targetFov = 40; // Wide enough to see most constellations

          // Calculate spherical distance between start and target to determine hop height
          const dot = Math.abs(
            startQuat[0] * targetQuat[0] +
              startQuat[1] * targetQuat[1] +
              startQuat[2] * targetQuat[2] +
              startQuat[3] * targetQuat[3],
          );
          const angle = 2 * Math.acos(Math.min(1, dot));
          // If moving to a new place, hop up by at least 15 degrees, up to 70 degrees based on distance
          const maxHop = angle > 0.05 ? 15 + (angle / Math.PI) * 55 : 0;

          const animTick = () => {
            const now = performance.now();
            const rawT = Math.min(1, (now - startTime) / duration);
            const t = easeInOutCubic(rawT);

            const newQuat = quatSlerp(startQuat, targetQuat, t);

            // Add a parabolic "hop" to the FOV so it zooms out while panning
            const hopFov = Math.sin(t * Math.PI) * maxHop;
            const newFov = startFov + (targetFov - startFov) * t + hopFov;
            const { centralRA, centralDec } = deriveRADec(newQuat);

            setMapState((s) => ({
              ...s,
              cameraQuat: newQuat,
              fov: newFov,
              centralRA,
              centralDec,
            }));

            if (rawT < 1) {
              zoomAnimRaf.current = requestAnimationFrame(animTick);
            } else {
              isZooming.current = false;
            }
          };

          zoomAnimRaf.current = requestAnimationFrame(animTick);
        }
      }
    }
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (!rendererRef.current || !canvasRef.current) return;
      // Don't fire click events during zoom animation
      if (isZooming.current) return;

      // Ignore clicks if we've dragged more than a small threshold
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      const moveDist = Math.sqrt(dx * dx + dy * dy);
      if (moveDist > 5) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = rendererRef.current.hitTest(mx, my);

      if (hit) {
        focusStar(hit);
      } else {
        let conHit = rendererRef.current.hitTestConstellation(
          mx,
          my,
          consRef.current,
          mapStateRef.current,
        );

        // If a filter is active, ignore clicks on other constellations
        if (
          conHit &&
          mapStateRef.current.constellationFilter &&
          conHit !== mapStateRef.current.constellationFilter
        ) {
          conHit = null;
        }

        if (conHit) {
          updateConstellationFilter(conHit);
        } else {
          setMapState((s) => ({ ...s, selectedStar: null }));
          setTooltip(null);
        }
      }
    },
    [canvasRef, focusStar, updateConstellationFilter],
  );

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      if (!canvasRef.current) return;

      // Don't interrupt automated cinematic zooms unless user really wants to
      if (isZooming.current && !interactionTarget.current) return;

      // Use target as base if we're already animating a scroll zoom
      const baseFov = interactionTarget.current
        ? interactionTarget.current.fov
        : mapStateRef.current.fov;
      const baseQuat = interactionTarget.current
        ? interactionTarget.current.quat
        : mapStateRef.current.cameraQuat;

      const ticks = e.deltaY / 100;
      const clampedTicks = Math.max(-2.0, Math.min(2.0, ticks));
      const factor = Math.pow(1.25, clampedTicks); // Slightly faster zoom for better feel
      const newTargetFov = Math.max(
        FOV_MIN,
        Math.min(FOV_MAX, baseFov * factor),
      );

      const actualFactor = newTargetFov / baseFov;
      if (actualFactor === 1 && !interactionTarget.current) return;

      // Calculate target orientation to keep cursor point fixed
      const rect = canvasRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { width, height } = rect;
      const cx = width / 2;
      const cy = height / 2;

      const halfFovRad = (baseFov / 2) * (Math.PI / 180);
      const fovScale = Math.min(width, height) / 2 / Math.tan(halfFovRad);
      const camY = -(sx - cx) / fovScale;
      const camZ = -(sy - cy) / fovScale;
      const len = Math.sqrt(1 + camY * camY + camZ * camZ);
      const camVec: [number, number, number] = [
        1 / len,
        camY / len,
        camZ / len,
      ];

      const worldVec = quatRotateVec3(baseQuat, camVec);
      const { ra: targetRA, dec: targetDec } = vec3ToRADec(worldVec);
      const targetQuatForCursor = quatFromRADec(targetRA, targetDec);

      const t = 1 - actualFactor;
      let newTargetQuat = quatSlerp(baseQuat, targetQuatForCursor, t);
      newTargetQuat = quatNormalize(newTargetQuat);

      interactionTarget.current = { fov: newTargetFov, quat: newTargetQuat };
      startInteractionLoop();
    },
    [canvasRef, startInteractionLoop],
  );

  // Touch handlers
  const lastPinchDist = useRef<number | null>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      hoveredStarRef.current = null;
      clearHoverTimer();
      setTooltip(null);
      cancelAnimationFrame(inertiaRaf.current);
      cancelAnimationFrame(interactionRaf.current);
      interactionRaf.current = 0;
      interactionTarget.current = null;
      isDragging.current = true;
      dragStart.current = { x: touch.clientX, y: touch.clientY };
      // Read from ref to avoid stale closure
      dragStartQuat.current = mapStateRef.current.cameraQuat;
      lastDragPos.current = {
        x: touch.clientX,
        y: touch.clientY,
        t: performance.now(),
      };
      velocityRef.current = { vx: 0, vy: 0 };
    } else if (e.touches.length === 2) {
      // Start pinch-to-zoom
      isDragging.current = false; // Cancel single-finger drag when pinching
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      lastPinchDist.current = Math.sqrt(dx * dx + dy * dy);
    }
  }, [clearHoverTimer]);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length === 2 && lastPinchDist.current !== null) {
        // Pinch-to-zoom → adjust FOV
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const scale = lastPinchDist.current / dist; // invert: pinch in = zoom in = smaller FOV
        lastPinchDist.current = dist;
        const newFov = Math.max(
          FOV_MIN,
          Math.min(FOV_MAX, mapStateRef.current.fov * scale),
        );
        interactionTarget.current = {
          fov: newFov,
          quat: mapStateRef.current.cameraQuat,
        };
        startInteractionLoop();
        return;
      }

      if (!isDragging.current || e.touches.length !== 1) return;
      const touch = e.touches[0];

      const tdx = touch.clientX - dragStart.current.x;
      const tdy = touch.clientY - dragStart.current.y;

      // Read FOV from ref to avoid stale closure
      const currentFov = mapStateRef.current.fov;
      const w = canvasRef.current?.clientWidth || 800;
      const h = canvasRef.current?.clientHeight || 600;
      const fovRad = (currentFov * Math.PI) / 180;
      const pixelsPerRadian = Math.min(w, h) / 2 / Math.tan(fovRad / 2);

      const angleX = tdx / pixelsPerRadian;
      const angleY = tdy / pixelsPerRadian;

      const upAxis = quatRotateVec3(dragStartQuat.current, [0, 0, 1]);
      const rightAxis = quatRotateVec3(dragStartQuat.current, [0, -1, 0]);

      const qH = quatFromAxisAngle(upAxis, angleX);
      const qV = quatFromAxisAngle(rightAxis, angleY);
      const dragQuat = quatNormalize(quatMultiply(qV, qH));

      const newQuat = quatNormalize(
        quatMultiply(dragQuat, dragStartQuat.current),
      );

      interactionTarget.current = {
        fov: mapStateRef.current.fov,
        quat: newQuat,
      };
      startInteractionLoop();

      // Track velocity for touch inertia (same as mouse)
      const now = performance.now();
      const dt = now - lastDragPos.current.t;
      if (dt > 0) {
        const pdx = touch.clientX - lastDragPos.current.x;
        const pdy = touch.clientY - lastDragPos.current.y;
        const instVx = pdx / dt;
        const instVy = pdy / dt;
        velocityRef.current = {
          vx: velocityRef.current.vx * 0.5 + instVx * 0.5,
          vy: velocityRef.current.vy * 0.5 + instVy * 0.5,
        };
      }
      lastDragPos.current = { x: touch.clientX, y: touch.clientY, t: now };
    },
    [canvasRef, startInteractionLoop],
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length < 2) {
        lastPinchDist.current = null;
      }
      if (e.touches.length === 0) {
        isDragging.current = false;

        // Stop chasing the interaction target to avoid snapping back
        cancelAnimationFrame(interactionRaf.current);
        interactionRaf.current = 0;
        interactionTarget.current = null;

        // Launch touch inertia (same logic as handleMouseUp)
        const now = performance.now();
        let { vx, vy } = velocityRef.current;

        if (now - lastDragPos.current.t > 50) {
          vx = 0;
          vy = 0;
        }

        const maxVelocity = 2.0;
        const clampedVx = Math.max(-maxVelocity, Math.min(maxVelocity, vx));
        const clampedVy = Math.max(-maxVelocity, Math.min(maxVelocity, vy));

        const speed = Math.sqrt(clampedVx * clampedVx + clampedVy * clampedVy);
        if (speed < 0.05) return;

        const frictionBase = 0.95;
        let curVx = clampedVx;
        let curVy = clampedVy;
        let lastTime = performance.now();

        const tick = () => {
          const now = performance.now();
          const dt = Math.min(now - lastTime, 32);
          lastTime = now;

          const frameRatio = dt / 16.666;
          const friction = Math.pow(frictionBase, frameRatio);

          curVx *= friction;
          curVy *= friction;
          if (Math.abs(curVx) < 0.001 && Math.abs(curVy) < 0.001) return;

          const pixelDx = curVx * dt;
          const pixelDy = curVy * dt;

          setMapState((s) => {
            const w = canvasRef.current?.clientWidth || 800;
            const h = canvasRef.current?.clientHeight || 600;
            const fovRad = (s.fov * Math.PI) / 180;
            const pixelsPerRadian = Math.min(w, h) / 2 / Math.tan(fovRad / 2);

            const angleX = pixelDx / pixelsPerRadian;
            const angleY = pixelDy / pixelsPerRadian;

            const upAxis = quatRotateVec3(s.cameraQuat, [0, 0, 1]);
            const rightAxis = quatRotateVec3(s.cameraQuat, [0, -1, 0]);

            const qH = quatFromAxisAngle(upAxis, angleX);
            const qV = quatFromAxisAngle(rightAxis, angleY);
            const dragQuat = quatNormalize(quatMultiply(qV, qH));

            const newQuat = quatNormalize(quatMultiply(dragQuat, s.cameraQuat));
            const { centralRA, centralDec } = deriveRADec(newQuat);

            return { ...s, cameraQuat: newQuat, centralRA, centralDec };
          });

          inertiaRaf.current = requestAnimationFrame(tick);
        };
        inertiaRaf.current = requestAnimationFrame(tick);
      }
    },
    [canvasRef],
  );

  // State updaters
  const updateLocation = useCallback((lat: number, lon: number) => {
    const lstHours = localSiderealTime(new Date(), lon) / 15;
    const targetQuat = quatFromRADec(lstHours, lat);

    // Cancel any ongoing interactions/animations
    cancelAnimationFrame(inertiaRaf.current);
    cancelAnimationFrame(zoomAnimRaf.current);

    const startQuat = mapStateRef.current.cameraQuat;
    const startTime = performance.now();
    const duration = 1500; // smooth 1.5s cinematic pan to new location

    const animTick = () => {
      const now = performance.now();
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / duration);
      const t = easeOutCubic(rawT);

      const newQuat = quatSlerp(startQuat, targetQuat, t);
      const { centralRA, centralDec } = deriveRADec(newQuat);

      setMapState((s) => ({
        ...s,
        latitude: lat,
        longitude: lon,
        cameraQuat: newQuat,
        centralRA,
        centralDec,
      }));

      if (rawT < 1) {
        zoomAnimRaf.current = requestAnimationFrame(animTick);
      }
    };
    zoomAnimRaf.current = requestAnimationFrame(animTick);
  }, []);

  // Auto-locate smoothly on load
  // useEffect(() => {
  //   if (!loaded) return;
  //   if ("geolocation" in navigator) {
  //     navigator.geolocation.getCurrentPosition(
  //       (pos) => {
  //         updateLocation(pos.coords.latitude, pos.coords.longitude);
  //         setIsLocating(false);
  //       },
  //       () => {
  //         setIsLocating(false);
  //       },
  //       { timeout: 6000 },
  //     );
  //   } else {
  //     setIsLocating(false);
  //   }
  // }, [loaded, updateLocation]);
  // No longer auto-locating smoothly on load per user request.
  // Location is only requested when user clicks "Use My Location" in controls.

  const updateDate = useCallback((date: Date) => {
    setMapState((s) => ({ ...s, date }));
  }, []);

  const toggleConstellations = useCallback(() => {
    setMapState((s) => ({ ...s, showConstellations: !s.showConstellations }));
  }, []);

  const toggleLabels = useCallback(() => {
    setMapState((s) => ({ ...s, showLabels: !s.showLabels }));
  }, []);

  const toggleGrid = useCallback(() => {
    setMapState((s) => ({ ...s, showGrid: !s.showGrid }));
  }, []);

  const updateMagnitudeRange = useCallback((min: number, max: number) => {
    setMapState((s) => ({ ...s, magnitudeMin: min, magnitudeMax: max }));
  }, []);

  const searchStars = useCallback((query: string) => {
    if (!query || query.trim() === "") return [];

    // Normalize string: replace smart quotes with straight quotes for easier matching
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[\u2018\u2019]/g, "'")
        .trim();
    const q = normalize(query);

    // Accept "HIP 1234" and "hip1234" so shared links always resolve
    const hipQuery = q.replace(/^(hip|star)\s*-?\s*/, "");
    const isHipQuery = hipQuery !== q;

    // Sort logic to prioritize exact names, then partial names, then ID matches
    const matches = starsRef.current.filter((s) => {
      const nameMatch = s.name ? normalize(s.name).includes(q) : false;
      const idMatch = s.id
        ? s.id.toString().includes(q) ||
          (isHipQuery && s.id.toString() === hipQuery)
        : false;
      // Allow searching by "ORDER-0036" or "STAR-0036" or just "0036"
      const qNum = q.replace(/[^0-9]/g, "");
      const refMatch = s.referenceId
        ? normalize(s.referenceId).includes(q) ||
          normalize(s.referenceId.replace("star-", "order-")).includes(q) ||
          normalize(s.referenceId.replace("order-", "star-")).includes(q) ||
          (qNum && normalize(s.referenceId).includes(qNum))
        : false;
      const tycMatch = s.tychoId ? normalize(s.tychoId).includes(q) : false;

      return nameMatch || idMatch || refMatch || tycMatch;
    });

    // Score and sort for best matches first
    return matches
      .sort((a, b) => {
        // 0. Exact HIP number match (used by shared links)
        if (isHipQuery) {
          const aId = a.id.toString() === hipQuery;
          const bId = b.id.toString() === hipQuery;
          if (aId && !bId) return -1;
          if (bId && !aId) return 1;
        }

        // 1. Exact name match
        const aName = a.name ? normalize(a.name) : "";
        const bName = b.name ? normalize(b.name) : "";
        if (aName === q) return -1;
        if (bName === q) return 1;

        // 2. Starts with name
        if (aName.startsWith(q) && !bName.startsWith(q)) return -1;
        if (bName.startsWith(q) && !aName.startsWith(q)) return 1;

        // 3. Exact reference match (e.g., STAR-0036)
        const aRef = a.referenceId ? normalize(a.referenceId) : "";
        const bRef = b.referenceId ? normalize(b.referenceId) : "";
        if (aRef === q || aRef.replace("star-", "order-") === q) return -1;
        if (bRef === q || bRef.replace("star-", "order-") === q) return 1;

        // 4. Has name vs no name
        if (a.name && !b.name) return -1;
        if (!a.name && b.name) return 1;

        // 5. Brighter stars first
        return (a.mag || 10) - (b.mag || 10);
      })
      .slice(0, 10); // Return top 10
  }, []);

  const requestLocation = useCallback(() => {
    if ("geolocation" in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          updateLocation(pos.coords.latitude, pos.coords.longitude);
          setIsLocating(false);
        },
        () => {
          setIsLocating(false);
          alert("Could not get your location");
        },
        { timeout: 10000 },
      );
    }
  }, [updateLocation]);

  // Close modal and animate zoom back to original view
  const closeModal = useCallback(() => {
    setShowModal(false);
    const saved = preZoomState.current;
    if (!saved) {
      setModalStar(null);
      setMapState((s) => ({ ...s, selectedStar: null }));
      return;
    }

    // Animate back to pre-zoom state
    cancelAnimationFrame(zoomAnimRaf.current);
    isZooming.current = true;
    const startTime = performance.now();
    const duration = 1400;

    const startQuat = mapStateRef.current.cameraQuat;
    const startFov = mapStateRef.current.fov;

    // Cap the zoom out level so the user doesn't lose context
    const targetFov = Math.min(saved.fov, 15);

    const animTick = () => {
      const now = performance.now();
      const elapsed = now - startTime;
      const rawT = Math.min(1, elapsed / duration);
      const t = easeInOutCubic(rawT);

      const newFov = startFov + (targetFov - startFov) * t;

      // Proportionally limit the camera pan back to the original center
      // so the star remains in the exact same relative screen position.
      const slerpT = t * (targetFov / saved.fov);
      const newQuat = quatSlerp(startQuat, saved.cameraQuat, slerpT);

      const { centralRA, centralDec } = deriveRADec(newQuat);

      setMapState((s) => ({
        ...s,
        cameraQuat: newQuat,
        fov: newFov,
        centralRA,
        centralDec,
      }));

      if (rawT < 1) {
        zoomAnimRaf.current = requestAnimationFrame(animTick);
      } else {
        isZooming.current = false;
        setModalStar(null);
        // Do NOT clear selectedStar so the dashed circle remains visible!
        preZoomState.current = null;
      }
    };

    zoomAnimRaf.current = requestAnimationFrame(animTick);
  }, []);

  const runCinematicTour = useCallback(async () => {
    if (isZooming.current) return;

    const sleep = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    // --- Scene 1: Cinematic Navigation ---
    // Start with a wide panoramic sweep of the cosmos
    const startQuat = mapStateRef.current.cameraQuat;
    const rotateAxis: Vec3 = [0, 1, 0.2]; // Cinematic diagonal tilt
    const tourDuration = 5000;
    const startTime = performance.now();

    const rotateTick = () => {
      const now = performance.now();
      const t = Math.min(1, (now - startTime) / tourDuration);
      const easedT = easeInOutCubic(t);

      const angle = easedT * Math.PI * 0.15; // Slow 27-degree pan
      const rotQ = quatFromAxisAngle(rotateAxis, angle);
      const nextQuat = quatNormalize(quatMultiply(rotQ, startQuat));
      const { centralRA, centralDec } = deriveRADec(nextQuat);

      setMapState((s) => ({
        ...s,
        cameraQuat: nextQuat,
        centralRA,
        centralDec,
        fov: 60 + Math.sin(easedT * Math.PI) * 10, // Slight "breath" zoom
      }));

      if (t < 1) requestAnimationFrame(rotateTick);
    };
    rotateTick();
    await sleep(tourDuration + 500);

    // --- Scene 2: Intelligent Star Search ---
    // Simulate searching for Polaris (The North Star)
    const polaris = starsRef.current.find((s) => s.name === "Polaris");
    if (polaris) {
      focusStar(polaris);
      await sleep(4000); // Look at Polaris for a bit
      closeModal();
      await sleep(2000); // Let it zoom out
    }

    // --- Scene 3: Guided Exploration (Constellations) ---
    // Focus on Orion, the Hunter
    updateConstellationFilter("Ori");
    await sleep(3000);

    // --- Scene 4: Deep Space Dive ---
    // Dive into Sirius, the brightest star in the night sky
    const sirius = starsRef.current.find((s) => s.name === "Betelgeuse");
    if (sirius) {
      focusStar(sirius);
      // We don't close the modal here to allow Scene 5
    }
    await sleep(4000); // Wait for zoom animation and let user admire Scene 5 (High-Fidelity 3D View)

    // --- Scene 6: Real-Time Alignment ---
    closeModal();
    await sleep(2000);
    updateConstellationFilter(""); // Clear filters

    // Reset to initial position smoothly
    const initLon = -74.006;
    const initLat = 40.7128;
    const initFov = 60; // FOV_DEFAULT
    const targetQuat = quatFromRADec(
      localSiderealTime(new Date(), initLon) / 15,
      initLat,
    );

    cancelAnimationFrame(zoomAnimRaf.current);
    const resetStartQuat = mapStateRef.current.cameraQuat;
    const resetStartFov = mapStateRef.current.fov;
    const resetStartTime = performance.now();
    const resetDuration = 2500;
    isZooming.current = true;

    const resetTick = () => {
      const now = performance.now();
      const rawT = Math.min(1, (now - resetStartTime) / resetDuration);
      const t = easeInOutCubic(rawT);

      const newQuat = quatSlerp(resetStartQuat, targetQuat, t);
      const newFov = resetStartFov + (initFov - resetStartFov) * t;
      const { centralRA, centralDec } = deriveRADec(newQuat);

      setMapState((s) => ({
        ...s,
        latitude: initLat,
        longitude: initLon,
        cameraQuat: newQuat,
        fov: newFov,
        centralRA,
        centralDec,
      }));

      if (rawT < 1) {
        zoomAnimRaf.current = requestAnimationFrame(resetTick);
      } else {
        isZooming.current = false;
      }
    };
    zoomAnimRaf.current = requestAnimationFrame(resetTick);
  }, [updateConstellationFilter, focusStar, closeModal, updateLocation]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }

      if (e.shiftKey && e.key === "T") {
        runCinematicTour();
        return;
      }

      const relevantKeys = [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "PageUp",
        "PageDown",
      ];

      if (relevantKeys.includes(e.key)) {
        e.preventDefault();
        keysDown.current.add(e.key);
        startInteractionLoop();
      }
    },
    [startInteractionLoop, runCinematicTour],
  );

  const handleKeyUp = useCallback((e: KeyboardEvent) => {
    keysDown.current.delete(e.key);
  }, []);

  // Register keyboard events
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [handleKeyDown, handleKeyUp]);

  return {
    loaded,
    mapState,
    tooltip,
    setTooltip,
    showModal,
    modalStar,
    modalClosing,
    closeModal,
    constellations: consRef.current,
    handleResize,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleClick,
    handleWheel,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    updateLocation,
    updateDate,
    toggleConstellations,
    toggleLabels,
    toggleGrid,
    updateMagnitudeRange,
    updateConstellationFilter,
    requestLocation,
    isLocating,
    searchStars,
    focusStar,
  };
}
