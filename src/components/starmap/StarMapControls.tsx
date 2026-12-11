import { useState, useMemo, useEffect } from "react";
import type { MapState, Constellations } from "@/lib/starmap/types";

// Full constellation name lookup
const CON_NAMES: Record<string, string> = {
  And: "Andromeda",
  Aql: "Aquila",
  Ari: "Aries",
  Aur: "Auriga",
  Boo: "Boötes",
  Cap: "Capricornus",
  Cas: "Cassiopeia",
  Cep: "Cepheus",
  CMa: "Canis Major",
  CMi: "Canis Minor",
  Cru: "Crux",
  Crv: "Corvus",
  Cyg: "Cygnus",
  Dra: "Draco",
  Gem: "Gemini",
  Her: "Hercules",
  Leo: "Leo",
  Lyr: "Lyra",
  Oph: "Ophiuchus",
  Ori: "Orion",
  Peg: "Pegasus",
  Per: "Perseus",
  Sco: "Scorpius",
  Sgr: "Sagittarius",
  Tau: "Taurus",
  UMa: "Ursa Major",
  UMi: "Ursa Minor",
  Vir: "Virgo",
};

interface Props {
  mapState: MapState;
  constellations: Constellations;
  updateLocation: (lat: number, lon: number) => void;
  updateDate: (date: Date) => void;
  toggleConstellations: () => void;
  toggleLabels: () => void;
  toggleGrid: () => void;
  updateMagnitudeRange: (min: number, max: number) => void;
  updateConstellationFilter: (con: string) => void;
  requestLocation: () => void;
}

export function StarMapControls({
  mapState,
  constellations,
  updateLocation,
  updateDate,
  toggleConstellations,
  toggleLabels,
  toggleGrid,
  updateMagnitudeRange,
  updateConstellationFilter,
  requestLocation,
}: Props) {
  const [collapsed, setCollapsed] = useState(true);
  const [latStr, setLatStr] = useState(mapState.latitude.toFixed(2));
  const [lonStr, setLonStr] = useState(mapState.longitude.toFixed(2));

  // Keep the inputs in sync when the location changes from another source,
  // for example the "Use My Location" button.
  useEffect(() => {
    setLatStr(mapState.latitude.toFixed(2));
    setLonStr(mapState.longitude.toFixed(2));
  }, [mapState.latitude, mapState.longitude]);

  const dateStr = new Date(
    mapState.date.getTime() - mapState.date.getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 16);

  // Sorted constellation list from loaded data
  const constellationList = useMemo(() => {
    return Object.keys(constellations).sort((a, b) =>
      (CON_NAMES[a] || a).localeCompare(CON_NAMES[b] || b),
    );
  }, [constellations]);

  const handleLatLonSubmit = () => {
    const lat = parseFloat(latStr);
    const lon = parseFloat(lonStr);
    if (!isNaN(lat) && !isNaN(lon)) {
      updateLocation(
        Math.max(-90, Math.min(90, lat)),
        Math.max(-180, Math.min(180, lon)),
      );
    }
  };

  const hasActiveFilters =
    mapState.magnitudeMin > -1.5 ||
    mapState.magnitudeMax < 7.0 ||
    mapState.constellationFilter !== "";

  const resetFilters = () => {
    updateMagnitudeRange(-1.5, 7.0);
    updateConstellationFilter("");
  };

  return (
    <>
      <button
        onClick={() => setCollapsed(!collapsed)}
        className={`z-20 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#86868b]/30 bg-[#272729]/80 backdrop-blur-md transition-all hover:bg-[#2a2a2c]/90 ${
          !collapsed
            ? "border-[#0071e3]/40 text-[#0071e3] shadow-[0_0_15px_rgba(0,113,227,0.2)]"
            : "text-[#f5f5f7]/80 hover:text-white"
        }`}
        title={collapsed ? "Show controls" : "Hide controls"}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 3a1 1 0 0 1 1 1v1.5a7.5 7.5 0 0 1 5 5H19.5a1 1 0 1 1 0 2H18a7.5 7.5 0 0 1-5 5V19a1 1 0 1 1-2 0v-1.5a7.5 7.5 0 0 1-5-5H4.5a1 1 0 0 1 0-2H6a7.5 7.5 0 0 1 5-5V4a1 1 0 0 1 1-1z" />
        </svg>
      </button>

      {!collapsed && (
        <div
          className="scrollbar-thin pointer-events-auto fixed top-20 right-4 left-4 z-110 max-h-[80vh] w-[calc(100%-2rem)] overflow-y-auto rounded-[18px] border border-[#86868b]/30 bg-[#1d1d1f]/85 p-5 text-[14px] text-[#f5f5f7] shadow-2xl backdrop-blur-[20px] transition-all duration-300 md:right-auto md:left-4 md:max-h-[calc(100vh-8rem)] md:w-80"
          style={{ animation: "starmap-panel-in-top 0.4s ease-out" }}
        >
          <style>{`
            @keyframes starmap-panel-in-top {
              from { opacity: 0; transform: translateY(-10px); }
              to { opacity: 1; transform: translateY(0); }
            }
          `}</style>
          {/* Header */}
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-[14px] font-semibold tracking-[0.216px] text-[#f5f5f7]">
              Settings
            </h3>
            <button
              onClick={() => setCollapsed(true)}
              className="rounded-full border border-[#86868b]/50 p-1 text-[#6e6e73] transition-colors hover:border-[#f5f5f7]/50 hover:text-[#f5f5f7]"
              title="Collapse"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Location */}
          <div className="mb-4">
            <label className="mb-2 block text-[12px] font-medium text-[#6e6e73]">
              Location
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                value={latStr}
                onChange={(e) => setLatStr(e.target.value)}
                onBlur={handleLatLonSubmit}
                placeholder="Lat"
                className="w-full rounded-xl border border-[#86868b]/40 bg-[#272729] px-3 py-2 text-[14px] text-[#f5f5f7] placeholder-[#6e6e73] transition-colors outline-none focus:border-[#0071e3]"
              />
              <input
                type="number"
                step="0.01"
                value={lonStr}
                onChange={(e) => setLonStr(e.target.value)}
                onBlur={handleLatLonSubmit}
                placeholder="Lon"
                className="w-full rounded-xl border border-[#86868b]/40 bg-[#272729] px-3 py-2 text-[14px] text-[#f5f5f7] placeholder-[#6e6e73] transition-colors outline-none focus:border-[#0071e3]"
              />
            </div>
            <button
              onClick={requestLocation}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-transparent bg-[#0071e3] px-4 py-3 text-[15px] font-medium text-[#ffffff] transition-colors hover:bg-[#0071e3]/90"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
              </svg>
              Use My Location
            </button>
          </div>

          {/* Date/Time */}
          <div className="mb-4">
            <label className="mb-2 block text-[12px] font-medium text-[#6e6e73]">
              Date &amp; Time
            </label>
            <input
              type="datetime-local"
              value={dateStr}
              onChange={(e) => {
                const d = new Date(e.target.value);
                if (!isNaN(d.getTime())) updateDate(d);
              }}
              className="w-full rounded-xl border border-[#86868b]/40 bg-[#272729] px-3 py-2 text-[14px] text-[#f5f5f7] placeholder-[#6e6e73] transition-colors outline-none focus:border-[#0071e3]"
            />
            <button
              onClick={() => updateDate(new Date())}
              className="mt-1.5 text-[12px] text-[#0071e3] transition-colors hover:text-[#2997ff]"
            >
              Reset to now
            </button>
          </div>

          {/* Filters */}
          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between border-t border-[#424245]/50 pt-4">
              <label className="block text-[12px] font-medium text-[#6e6e73]">
                Filters
              </label>
              {hasActiveFilters && (
                <button
                  onClick={resetFilters}
                  className="text-[12px] text-[#0071e3] transition-colors hover:text-[#2997ff]"
                >
                  Reset All
                </button>
              )}
            </div>

            {/* Magnitude Range */}
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[14px] text-[#f5f5f7]">
                  Brightness (Magnitude)
                </span>
                <span className="rounded bg-[#2a2a2c] px-2 py-0.5 text-[12px] text-[#6e6e73] tabular-nums">
                  {mapState.magnitudeMin.toFixed(1)} –{" "}
                  {mapState.magnitudeMax.toFixed(1)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 space-y-2">
                  {/* Min magnitude (brightest) */}
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[12px] text-[#6e6e73]">
                      Bright
                    </span>
                    <input
                      type="range"
                      min="-1.5"
                      max="7"
                      step="0.5"
                      value={mapState.magnitudeMin}
                      onChange={(e) =>
                        updateMagnitudeRange(
                          Math.min(
                            parseFloat(e.target.value),
                            mapState.magnitudeMax - 0.5,
                          ),
                          mapState.magnitudeMax,
                        )
                      }
                      className="starmap-range flex-1"
                    />
                  </div>
                  {/* Max magnitude (dimmest) */}
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[12px] text-[#6e6e73]">Dim</span>
                    <input
                      type="range"
                      min="-1.5"
                      max="7"
                      step="0.5"
                      value={mapState.magnitudeMax}
                      onChange={(e) =>
                        updateMagnitudeRange(
                          mapState.magnitudeMin,
                          Math.max(
                            parseFloat(e.target.value),
                            mapState.magnitudeMin + 0.5,
                          ),
                        )
                      }
                      className="starmap-range flex-1"
                    />
                  </div>
                </div>
              </div>
              <p className="mt-1.5 text-[12px] text-[#6e6e73]">
                Lower magnitude = brighter star
              </p>
            </div>

            {/* Constellation Filter */}
            <div>
              <span className="mb-2 block text-[14px] text-[#f5f5f7]">
                Constellation
              </span>
              <select
                value={mapState.constellationFilter}
                onChange={(e) => updateConstellationFilter(e.target.value)}
                className="w-full rounded-xl border border-[#86868b]/40 bg-[#272729] px-3 py-2 text-[14px] text-[#f5f5f7] placeholder-[#6e6e73] transition-colors outline-none focus:border-[#0071e3]"
              >
                <option value="">All Constellations</option>
                {constellationList.map((abbr) => (
                  <option key={abbr} value={abbr}>
                    {CON_NAMES[abbr] || abbr} ({abbr})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 border-t border-[#424245]/50 pt-4">
            <label className="mb-2 block text-[12px] font-medium text-[#6e6e73]">
              Display
            </label>
            <Toggle
              label="Constellation Lines"
              checked={mapState.showConstellations}
              onChange={toggleConstellations}
            />
            <Toggle
              label="Star Names"
              checked={mapState.showLabels}
              onChange={toggleLabels}
            />
            <Toggle
              label="Coordinate Grid"
              checked={mapState.showGrid}
              onChange={toggleGrid}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      onClick={onChange}
      className="group flex w-full items-center justify-between gap-3 text-left"
    >
      <span className="text-[14px] text-[#f5f5f7]">{label}</span>
      <div
        className={`flex h-6 w-10 shrink-0 items-center rounded-full px-0.5 transition-colors duration-300 ${
          checked ? "bg-[#34c759]" : "bg-[#424245]"
        }`}
      >
        <div
          className={`h-5 w-5 rounded-full bg-white shadow-md transition-transform duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </div>
    </button>
  );
}
