import { useLayoutEffect, useRef, useState } from "react";
import type { TooltipInfo } from "@/lib/starmap/types";
import { formatDec, formatRA } from "@/lib/starmap/astronomy";

/** Two decimals without a negative zero, e.g. -0.001 shows as 0.00 */
function formatNumber(value: number | undefined) {
  const n = Number(value ?? 0);
  return (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
}

interface Props {
  info: TooltipInfo;
}

export function StarTooltip({ info }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState(false);

  // Put the card next to the pointer and keep it on-screen before the first
  // paint, so it never jumps from the corner of the screen.
  useLayoutEffect(() => {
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
    setPlaced(true);
  }, [info.screenX, info.screenY]);

  const { star } = info;

  return (
    <div
      ref={ref}
      // pointer-events-none keeps the pointer on the star under the card
      className={`pointer-events-none fixed z-30 w-56 rounded-xl border border-white/10 bg-black/80 p-4 text-white shadow-2xl backdrop-blur-xl transition-opacity duration-300 ease-out ${
        placed ? "opacity-100" : "opacity-0"
      }`}
      style={{ left: 0, top: 0 }}
    >
      {/* Star name */}
      <h4 className="mb-0.5 text-sm font-semibold text-blue-200">
        {star.name || `Star #${star.id}`}
      </h4>
      <p className="mb-2.5 text-[10px] tracking-wider text-white/30 uppercase">
        {star.conName || star.con} ({star.con.toUpperCase()})
      </p>

      {/* Details */}
      <div className="space-y-1 text-xs">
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
