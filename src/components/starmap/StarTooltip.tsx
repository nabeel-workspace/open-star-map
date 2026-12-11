import { useEffect, useRef } from "react";
import type { TooltipInfo } from "@/lib/starmap/types";
import { formatDec, formatRA } from "@/lib/starmap/astronomy";

/** Two decimals without a negative zero, e.g. -0.001 shows as 0.00 */
function formatNumber(value: number | undefined) {
  const n = Number(value ?? 0);
  return (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
}

interface Props {
  info: TooltipInfo;
  onClose: () => void;
}

export function StarTooltip({ info, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Position the tooltip near the click but keep it on-screen
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const rect = el.getBoundingClientRect();
    const pad = 16;

    let x = info.screenX + 16;
    let y = info.screenY - rect.height / 2;

    if (x + rect.width + pad > window.innerWidth) {
      x = info.screenX - rect.width - 16;
    }
    if (y < pad) y = pad;
    if (y + rect.height + pad > window.innerHeight) {
      y = window.innerHeight - rect.height - pad;
    }

    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  }, [info.screenX, info.screenY]);

  const { star } = info;

  return (
    <div
      ref={ref}
      className="animate-in fade-in slide-in-from-left-2 fixed z-30 w-56 rounded-xl border border-white/10 bg-black/80 p-4 text-white shadow-2xl backdrop-blur-xl duration-200"
      style={{ left: 0, top: 0 }}
    >
      {/* Close */}
      <button
        onClick={onClose}
        className="absolute top-2 right-2 text-white/30 transition-colors hover:text-white/70"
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

      {/* Star name */}
      <h4 className="mb-0.5 pr-5 text-sm font-semibold text-blue-200">
        {star.name || `Star #${star.id}`}
      </h4>
      <p className="mb-2.5 text-[10px] tracking-wider text-white/30 uppercase">
        {star.conName || star.con} ({star.con.toUpperCase()})
      </p>

      {/* Details */}
      <div className="mb-3 space-y-1 text-xs">
        <div className="flex justify-between">
          <span className="text-white/70">Magnitude</span>
          <span className="font-mono text-white/80">
            {Number(star.mag ?? 0).toFixed(2)}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-white/70">RA</span>
          <span className="font-mono text-white/80">{formatRA(star.ra)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-white/70">Dec</span>
          <span className="font-mono text-white/80">{formatDec(star.dec)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-white/70">Color Index</span>
          <span className="font-mono text-white/80">
            {formatNumber(star.bv)}
          </span>
        </div>
      </div>
    </div>
  );
}
