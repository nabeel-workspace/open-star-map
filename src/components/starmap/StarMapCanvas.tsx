import { useRef, useEffect, useState } from "react";
import { useStarMap } from "@/lib/starmap/useStarMap";
import { StarMapControls } from "./StarMapControls";
import { StarTooltip } from "./StarTooltip";
import { Star3DModal } from "./Star3DModal";
import { StarSearch } from "./StarSearch";
import { formatDec, formatRA } from "@/lib/starmap/astronomy";

interface StarMapCanvasProps {
  starId?: string;
  hideUI?: boolean;
  zoom?: number;
}

export function StarMapCanvas({ starId, hideUI, zoom }: StarMapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const {
    loaded,
    mapState,
    tooltip,
    setTooltip,
    showModal,
    modalStar,
    modalClosing,
    closeModal,
    constellations,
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
  } = useStarMap(canvasRef);

  const [isDeepLinking, setIsDeepLinking] = useState(!!starId);

  // Handle initial starId search from URL query
  useEffect(() => {
    if (loaded && starId) {
      const results = searchStars(starId);
      if (results.length > 0) {
        focusStar(results[0]);
      }
      setIsDeepLinking(false);
    }
  }, [loaded, starId, searchStars, focusStar]);

  // ResizeObserver & Event Listeners
  useEffect(() => {
    const el = containerRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          handleResize(width, height);
        }
      }
    });
    ro.observe(el);

    // Initial size
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      handleResize(rect.width, rect.height);
    }

    // Manual non-passive wheel listener to prevent browser zoom
    canvas.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      ro.disconnect();
      canvas.removeEventListener("wheel", handleWheel);
    };
  }, [handleResize, handleWheel]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      style={{ background: "#000" }}
    >
      {/* Unified Step-wise Loading Overlay */}
      {(!loaded || isDeepLinking) && (
        <div className="absolute inset-0 z-200 flex items-center justify-center bg-[rgba(0,0,0,0.6)]">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0071e3] border-t-transparent" />

            <div className="flex flex-col items-center">
              <span className="mb-1 text-[16px] font-medium tracking-wider text-white uppercase">
                {!loaded ? "System Initializing" : "Finding Star"}
              </span>
              <span className="max-w-75 text-[14px] text-[#f5f5f7]/70">
                {!loaded
                  ? "Loading baseline celestial catalog…"
                  : `Triangulating star ${starId}…`}
              </span>
            </div>

            {/* Step Indicators */}
            <div className="mt-2 flex items-center gap-2">
              <div
                className={`h-1 w-4 rounded-full transition-all ${!loaded ? "bg-[#0071e3]" : "bg-white/20"}`}
              />
              <div
                className={`h-1 w-4 rounded-full transition-all ${loaded && isDeepLinking ? "bg-[#0071e3]" : "bg-white/20"}`}
              />
            </div>
          </div>
        </div>
      )}

      {isLocating && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/10 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0071e3] border-t-transparent" />
            <span className="text-[14px] text-[#f5f5f7]/70">
              Finding your location…
            </span>
          </div>
        </div>
      )}

      {!hideUI && !showModal && (
        <div className="pointer-events-none absolute inset-0 z-100">
          {/* Top Bar (Search + Controls) */}
          <div className="absolute top-4 right-4 left-4 flex items-start gap-3">
            <div className="pointer-events-auto">
              <StarMapControls
                mapState={mapState}
                constellations={constellations}
                updateLocation={updateLocation}
                updateDate={updateDate}
                toggleConstellations={toggleConstellations}
                toggleLabels={toggleLabels}
                toggleGrid={toggleGrid}
                updateMagnitudeRange={updateMagnitudeRange}
                updateConstellationFilter={updateConstellationFilter}
                requestLocation={requestLocation}
              />
            </div>

            {!isLocating && loaded && (
              <div className="pointer-events-auto flex-1 md:max-w-sm">
                <StarSearch searchStars={searchStars} onSelect={focusStar} />
              </div>
            )}
          </div>

          {/* Active Filters Badges */}
          <div className="pointer-events-none absolute top-20 left-1/2 flex w-full -translate-x-1/2 flex-wrap items-center justify-center gap-2 px-4">
            {mapState.constellationFilter && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#86868b]/30 bg-[#272729]/80 px-4 py-1.5 text-[14px] text-[#f5f5f7] shadow-lg backdrop-blur-md transition-all">
                <span className="text-[#6e6e73] opacity-70">
                  Constellation:
                </span>
                <span className="font-semibold text-white">
                  {constellations[mapState.constellationFilter]?.name ||
                    mapState.constellationFilter}
                </span>
                <button
                  onClick={() => updateConstellationFilter("")}
                  className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-[#f5f5f7]/70 transition-colors hover:bg-[#1d1d1f] hover:text-white"
                  title="Clear Constellation Filter"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}
            {(mapState.magnitudeMin > -1.5 || mapState.magnitudeMax < 7.0) && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#86868b]/30 bg-[#272729]/80 px-4 py-1.5 text-[14px] text-[#f5f5f7] shadow-lg backdrop-blur-md transition-all">
                <span className="text-[#6e6e73] opacity-70">Magnitude:</span>
                <span className="font-semibold text-white">
                  {mapState.magnitudeMin.toFixed(1)} to{" "}
                  {mapState.magnitudeMax.toFixed(1)}
                </span>
                <button
                  onClick={() => updateMagnitudeRange(-1.5, 7.0)}
                  className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-[#f5f5f7]/70 transition-colors hover:bg-[#1d1d1f] hover:text-white"
                  title="Clear Magnitude Filter"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        style={{ cursor: "grab" }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      />

      {!hideUI && !showModal && (
        <div className="absolute right-0 bottom-0 flex w-full flex-col gap-1 border-t border-[#424245]/50 bg-[rgba(0,0,0,0.4)] p-1 pt-2 text-[10px] text-[#6e6e73] backdrop-blur-sm md:w-auto md:flex-row md:gap-4 md:p-2">
          <div>
            Lat {mapState.latitude.toFixed(1)}° · Lon{" "}
            {mapState.longitude.toFixed(1)}° · FOV {mapState.fov.toFixed(1)}° (
            {(60 / mapState.fov).toFixed(1)}×)
          </div>
          <div className="hidden md:block">|</div>
          <div className="mt-0.5">
            RA {formatRA(mapState.centralRA)} · Dec{" "}
            {formatDec(mapState.centralDec)} · Drag to explore 360°
          </div>
        </div>
      )}

      {/* Tooltip (only when not zooming/modal) */}
      {tooltip && !showModal && (
        <StarTooltip info={tooltip} onClose={() => setTooltip(null)} />
      )}

      {/* 3D Star Modal (shown after zoom animation completes) */}
      {showModal && modalStar && (
        <Star3DModal
          star={modalStar}
          onClose={closeModal}
          closing={modalClosing}
          hideUI={hideUI}
          zoom={zoom}
        />
      )}
    </div>
  );
}
