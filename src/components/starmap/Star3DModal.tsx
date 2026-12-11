import { useRef, useEffect, useCallback, useState } from "react";
import { bvToColor, formatDec, formatRA } from "@/lib/starmap/astronomy";
import type { Star } from "@/lib/starmap/types";

interface Props {
  star: Star;
  onClose: () => void;
  closing?: boolean; // External closing signal from parent (e.g., when switching stars)
  hideUI?: boolean;
  zoom?: number;
}

/** Two decimals without a negative zero, e.g. -0.001 shows as 0.00 */
function formatColorIndex(value: number | undefined) {
  const n = Number(value ?? 0);
  return (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
}

/** Parse hex color to {r,g,b} 0-255 */
function hexToRgb(hex: string) {
  const m = hex.replace("#", "");
  return {
    r: parseInt(m.slice(0, 2), 16),
    g: parseInt(m.slice(2, 4), 16),
    b: parseInt(m.slice(4, 6), 16),
  };
}

/**
 * Renders a 3D-looking star sphere on a <canvas> with:
 *  - Realistic surface noise (simulated sunspots / granulation)
 *  - Atmospheric glow
 *  - Slow rotation animation
 *  - Pulsing luminance
 */
/**
 * High-performance value noise for smooth granulation
 */
function fastNoise(x: number, y: number, z: number) {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  const fx = x - X;
  const fy = y - Y;
  const fz = z - Z;

  const hash = (i: number, j: number, k: number) => {
    const s = Math.sin(i * 12.9898 + j * 78.233 + k * 45.164) * 43758.5453;
    return s - Math.floor(s);
  };

  const i000 = hash(X, Y, Z);
  const i100 = hash(X + 1, Y, Z);
  const i010 = hash(X, Y + 1, Z);
  const i110 = hash(X + 1, Y + 1, Z);
  const i001 = hash(X, Y, Z + 1);
  const i101 = hash(X + 1, Y, Z + 1);
  const i011 = hash(X, Y + 1, Z + 1);
  const i111 = hash(X + 1, Y + 1, Z + 1);

  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);

  return (
    i000 * (1 - u) * (1 - v) * (1 - w) +
    i100 * u * (1 - v) * (1 - w) +
    i010 * (1 - u) * v * (1 - w) +
    i110 * u * v * (1 - w) +
    i001 * (1 - u) * (1 - v) * w +
    i101 * u * (1 - v) * w +
    i011 * (1 - u) * v * w +
    i111 * u * v * w
  );
}

/**
 * Renders a premium 3D star with:
 *  - HDR Intensity Mapping
 *  - Chromatic Rim Scattering
 *  - Temperature-modulated granulation
 *  - Cinematic multi-pass bloom & glare
 */
function render3DStar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: { r: number; g: number; b: number },
  time: number,
  mag: number,
  bv: number,
  zoom = 1,
) {
  const cx = w / 2;
  const cy = h / 2;

  // Dynamic scale: Brighter stars are larger, with temperature influencing the visual 'weight'
  const magFactor = Math.pow(0.92, mag); // Exponential falloff for magnitude
  const tempFactor = 1.0 + (0.4 - bv) * 0.1; // Hotter stars (low bv) feel slightly more expansive
  const magScale = Math.min(1.5, Math.max(0.6, magFactor * tempFactor));

  const maxR = Math.min(w, h) * 0.18 * magScale * zoom;
  const pulse = 1 + 0.012 * Math.sin(time * 0.7);
  const radius = maxR * pulse;

  ctx.clearRect(0, 0, w, h);

  // 1. Deep Space Nebula & Glare Layer (Very soft, large)
  const glareR = radius * 8;
  const glare = ctx.createRadialGradient(cx, cy, 0, cx, cy, glareR);
  glare.addColorStop(
    0,
    `rgba(${baseColor.r}, ${baseColor.g}, ${baseColor.b}, 0.12)`,
  );
  glare.addColorStop(
    0.5,
    `rgba(${baseColor.r}, ${baseColor.g}, ${baseColor.b}, 0.02)`,
  );
  glare.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, w, h);

  // 2. Cinematic Multi-layered Corona
  const bloomLayers = [
    { r: 4.5, op: 0.04 },
    { r: 2.8, op: 0.08 },
    { r: 1.8, op: 0.15 },
    { r: 1.3, op: 0.25 },
  ];
  bloomLayers.forEach((layer) => {
    const r = radius * layer.r;
    const g = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, r);
    g.addColorStop(
      0,
      `rgba(${baseColor.r}, ${baseColor.g}, ${baseColor.b}, ${layer.op})`,
    );
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // 3. Core Heat Bloom
  const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.5);
  coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.45)");
  coreGrad.addColorStop(
    0.3,
    `rgba(${baseColor.r + 50}, ${baseColor.g + 50}, ${baseColor.b + 50}, 0.2)`,
  );
  coreGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.5, 0, Math.PI * 2);
  ctx.fill();

  // 4. Star Surface (HDR Procedural Shading)
  const surfaceSize = Math.ceil(radius * 2 + 12); // Extra padding for softness
  const offCanvas = new OffscreenCanvas(surfaceSize, surfaceSize);
  const offCtx = offCanvas.getContext("2d")!;
  const imgData = offCtx.createImageData(surfaceSize, surfaceSize);
  const data = imgData.data;
  const center = surfaceSize / 2;

  const rotAngle = time * 0.15;
  const simmerTime = time * 0.4;

  // Pre-calculate some star characteristics
  const isHot = (baseColor.r + baseColor.g + baseColor.b) / 3 > 200;

  for (let py = 0; py < surfaceSize; py++) {
    for (let px = 0; px < surfaceSize; px++) {
      const dx = px - center;
      const dy = py - center;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > radius) continue;

      // 3D Spherical Normals
      const nx = dx / radius;
      const ny = dy / radius;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      // Rotate Sampling Point
      const cosR = Math.cos(rotAngle);
      const sinR = Math.sin(rotAngle);
      const rx = nx * cosR + nz * sinR;
      // const rz = -nx * sinR + nz * cosR;

      // FBM Granulation Noise (Modulates both brightness & heat)
      const nScale = 4.0;
      const n1 = fastNoise(rx * nScale, ny * nScale, simmerTime) * 0.5;
      const n2 =
        fastNoise(rx * nScale * 2.5, ny * nScale * 2.5, simmerTime * 1.2) *
        0.25;
      const noise = (n1 + n2) * 0.8;

      // HDR Lighting Model
      const limb = Math.pow(nz, 0.65); // Limb darkening falloff
      const fresnel = Math.pow(1.0 - nz, 4.0) * 0.5; // Rim glow

      const lightDir = { x: -0.2, y: -0.3, z: 0.93 };
      const dot = nx * lightDir.x + ny * lightDir.y + nz * lightDir.z;
      const diffuse = Math.max(0, dot);
      const specular = Math.pow(Math.max(0, dot), 24) * 0.8;

      // Combine Intensity (HDR curve)
      let intensity =
        (limb * (0.6 + 0.4 * diffuse) + noise * limb + fresnel + specular) *
        pulse;
      intensity = 1.0 - Math.exp(-intensity * 1.8); // Simple Tone Mapping

      // Temperature-based Color Mixing
      // Hotter parts blend towards white/blue, cooler towards base color
      const heatFactor = Math.pow(nz, 2.0) * (0.8 + 0.4 * noise);
      const rimTint = isHot
        ? { r: 50, g: 80, b: 255 }
        : { r: 255, g: 50, b: 20 };

      const cr = Math.min(
        255,
        (baseColor.r + (255 - baseColor.r) * heatFactor + rimTint.r * fresnel) *
          intensity,
      );
      const cg = Math.min(
        255,
        (baseColor.g + (255 - baseColor.g) * heatFactor + rimTint.g * fresnel) *
          intensity,
      );
      const cb = Math.min(
        255,
        (baseColor.b + (255 - baseColor.b) * heatFactor + rimTint.b * fresnel) *
          intensity,
      );

      // Organic Edge Softening
      const edgeFade =
        dist > radius - 2.5 ? Math.max(0, (radius - dist) / 2.5) : 1;

      const idx = (py * surfaceSize + px) * 4;
      data[idx] = cr;
      data[idx + 1] = cg;
      data[idx + 2] = cb;
      data[idx + 3] = 255 * edgeFade;
    }
  }

  offCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(offCanvas, cx - center, cy - center);

  // 5. Refined Diffraction Spikes (Tapered)
  if (mag < 4) {
    ctx.save();
    const spikeAlpha =
      (0.25 + 0.1 * Math.sin(time * 1.5)) * Math.max(0, (4 - mag) / 4);
    const spikeLen = radius * (3.0 + Math.sin(time * 0.4) * 0.15);

    ctx.globalAlpha = spikeAlpha;
    const spikeGrad = ctx.createRadialGradient(
      cx,
      cy,
      radius * 0.5,
      cx,
      cy,
      spikeLen,
    );
    spikeGrad.addColorStop(
      0,
      `rgba(${baseColor.r + 100}, ${baseColor.g + 100}, ${baseColor.b + 100}, 1)`,
    );
    spikeGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.strokeStyle = spikeGrad;

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 4 + time * 0.03;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - cosA * spikeLen, cy - sinA * spikeLen);
      ctx.lineTo(cx + cosA * spikeLen, cy + sinA * spikeLen);
      ctx.stroke();

      // Secondary soft glow
      ctx.lineWidth = 4;
      ctx.globalAlpha = spikeAlpha * 0.25;
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Consolidated constellation names are now handled dynamically via useStarMap data

export function Star3DModal({
  star,
  onClose,
  closing: externalClosing,
  hideUI,
  zoom,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef(performance.now());
  const overlayRef = useRef<HTMLDivElement>(null);

  const starColor = hexToRgb(bvToColor(star.bv));

  const animate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const elapsed = (performance.now() - startTimeRef.current) / 1000;

    render3DStar(ctx, w, h, starColor, elapsed, star.mag, star.bv, zoom);

    rafRef.current = requestAnimationFrame(animate);
  }, [starColor, star.mag, star.bv, zoom]);

  useEffect(() => {
    rafRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafRef.current);
  }, [animate]);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) handleClose();
  };

  // Smooth close: trigger exit animation, then unmount after it finishes
  const [internalClosing, setInternalClosing] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Combine external and internal closing signals
  const isClosing = internalClosing || !!externalClosing;

  const handleClose = useCallback(() => {
    if (internalClosing) return;
    setInternalClosing(true);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 400); // Match the exit animation duration
  }, [onClose, internalClosing]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleClose]);

  const conName = star.conName || star.con;

  // Share link that opens this star on load. Named stars use the name, other
  // stars use the Hipparcos number.
  const shareUrl = `${window.location.origin}${window.location.pathname}?star-id=${encodeURIComponent(
    star.name || `HIP ${star.id}`,
  )}`;
  const [copied, setCopied] = useState(false);

  const handleShare = useCallback(async () => {
    const title = star.name ? `${star.name} — Open Star Map` : "Open Star Map";

    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch {
        // The user cancelled or sharing is not allowed: fall back to copy.
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Older browsers and insecure origins have no Clipboard API.
      const el = document.createElement("textarea");
      el.value = shareUrl;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }

    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [shareUrl, star.name]);

  // Star temperature description from B-V
  const getTemperatureClass = (bv: number) => {
    if (bv < -0.1)
      return {
        type: "O/B-type",
        desc: "Blue supergiant",
        temp: "20,000–50,000 K",
      };
    if (bv < 0.15)
      return { type: "A-type", desc: "White star", temp: "7,500–10,000 K" };
    if (bv < 0.4)
      return { type: "F-type", desc: "Yellow-white", temp: "6,000–7,500 K" };
    if (bv < 0.68)
      return { type: "G-type", desc: "Yellow star", temp: "5,200–6,000 K" };
    if (bv < 1.0)
      return { type: "K-type", desc: "Orange giant", temp: "3,700–5,200 K" };
    return { type: "M-type", desc: "Red dwarf/giant", temp: "2,400–3,700 K" };
  };

  const tempInfo = getTemperatureClass(star.bv);
  const hexColor = bvToColor(star.bv);

  return (
    <div
      ref={overlayRef}
      onClick={handleBackdropClick}
      className="pointer-events-auto fixed inset-0 z-[300] flex"
      style={{
        animation: isClosing
          ? "star3d-overlay-out 0.4s ease-in both"
          : "star3d-overlay-in 0.4s ease-out both",
      }}
    >
      {/* Fullscreen 3D Star Canvas */}
      <div className="absolute inset-0 flex items-center justify-center">
        <canvas
          ref={canvasRef}
          className="h-full w-full"
          style={{
            display: "block",
            animation: isClosing
              ? "star3d-canvas-out 0.5s ease-in both"
              : "star3d-canvas-in 0.8s cubic-bezier(0.16, 1, 0.3, 1) both",
          }}
        />

        {/* Star name overlay directly on the star */}
        {!hideUI && (
          <div className="pointer-events-none absolute right-0 bottom-[60%] left-0 text-center transition-all duration-500 md:bottom-[20%]">
            <h2
              className="text-2xl font-bold tracking-wide md:text-3xl"
              style={{
                color: hexColor,
                textShadow: `0 0 30px ${hexColor}80, 0 0 60px ${hexColor}40`,
                animation: "star3d-text-in 0.6s ease-out 0.3s both",
              }}
            >
              {star.name || `Star #${star.id}`}
            </h2>
            <p className="mt-1 text-[12px] font-medium tracking-widest text-[#f5f5f7]/70 uppercase md:text-[14px]">
              {conName} ({star.con.toUpperCase()})
            </p>
          </div>
        )}
      </div>

      {/* Floating Side Info Panel - Moves to bottom on mobile */}
      {!hideUI && (
        <div
          className={isClosing ? "star3d-panel-exit" : "star3d-panel-animation"}
          style={{
            pointerEvents: "auto",
            position: "absolute",
            right: "1rem",
            bottom: "1rem",
            left: "1rem",
            display: "flex",
            width: "calc(100% - 2rem)",
            flexDirection: "column",
            overflow: "hidden",
            borderRadius: "18px",
            border: "1px solid rgba(134,134,139,0.3)",
            backgroundColor: "rgba(29,29,31,0.85)",
            boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)",
            backdropFilter: "blur(20px)",
          }}
        >
          {/* Close button */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 z-20 cursor-pointer rounded-full border border-[#86868b]/50 p-1 text-[#6e6e73] transition-colors hover:border-[#f5f5f7]/50 hover:text-[#f5f5f7]"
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

          <div className="px-5 py-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[14px] font-semibold tracking-[0.216px] text-[#f5f5f7]">
                Star Details
              </h3>
              <button
                onClick={handleShare}
                className="mr-8 flex cursor-pointer items-center gap-1.5 rounded-full border border-[#86868b]/50 px-3 py-1 text-[12px] font-medium text-[#f5f5f7] transition-colors hover:border-[#f5f5f7]/50 hover:bg-white/5"
                title="Copy a link to this star"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M4 12v7a2 2 0 0 0 2 2h7" />
                  <path d="M16 6h4a2 2 0 0 1 2 2v4" />
                  <path d="M21 3l-9 9" />
                  <path d="M15 3h6v6" />
                </svg>
                {copied ? "Link copied" : "Share"}
              </button>
            </div>

            {/* Spectral Classification */}
            <div
              className="mb-5 flex justify-start gap-3 border-y border-[#424245]/50 py-3"
              style={{ animation: "star3d-info-in 0.5s ease-out 0.35s both" }}
            >
              <div
                className="mt-1 h-3 w-3 shrink-0 rounded-full"
                style={{
                  backgroundColor: hexColor,
                  boxShadow: `0 0 8px ${hexColor}80`,
                }}
              />
              <div className="flex flex-col text-left">
                <span className="text-[14px] font-medium text-[#f5f5f7]">
                  {tempInfo.type} · {tempInfo.desc}
                </span>
                <span className="mt-0.5 font-mono text-[12px] text-[#6e6e73]">
                  {tempInfo.temp}
                </span>
              </div>
            </div>

            {/* Stats Grid */}
            <div
              className="grid grid-cols-2 gap-x-4 gap-y-4"
              style={{ animation: "star3d-info-in 0.5s ease-out 0.4s both" }}
            >
              <StatItem
                label="Magnitude"
                value={Number(star.mag ?? 0).toFixed(2)}
              />
              <StatItem
                label="Color Index"
                value={formatColorIndex(star.bv)}
                accent={hexColor}
              />
              <StatItem label="Right Ascension" value={formatRA(star.ra)} />
              <StatItem label="Declination" value={formatDec(star.dec)} />
            </div>


          </div>
        </div>
      )}

      {/* Inline keyframes */}
      <style>{`
        @keyframes star3d-canvas-in {
          from { opacity: 0; transform: scale(0.8); filter: blur(10px); }
          to { opacity: 1; transform: scale(1); filter: blur(0); }
        }
        @keyframes star3d-canvas-out {
          from { opacity: 1; transform: scale(1); filter: blur(0); }
          to { opacity: 0; transform: scale(1.1); filter: blur(20px); }
        }
        @keyframes star3d-overlay-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes star3d-panel-in {
          from { opacity: 0; transform: translateY(-50%) translateX(30px); }
          to { opacity: 1; transform: translateY(-50%) translateX(0); }
        }
        @keyframes star3d-panel-in-mobile {
          from { opacity: 0; transform: translateY(30px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes star3d-text-in {
          from { opacity: 0; transform: translateY(20px); filter: blur(5px); }
          to { opacity: 1; transform: translateY(0); filter: blur(0); }
        }
        @keyframes star3d-info-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        
        @keyframes star3d-overlay-out {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        @keyframes star3d-panel-out {
          from { opacity: 1; transform: translateY(-50%) translateX(0); }
          to { opacity: 0; transform: translateY(-50%) translateX(30px); }
        }
        @keyframes star3d-panel-out-mobile {
          from { opacity: 1; transform: translateY(0); }
          to { opacity: 0; transform: translateY(30px); }
        }
        
        .star3d-panel-animation {
          animation: star3d-panel-in 0.5s ease-out 0.1s both;
        }
        
        .star3d-panel-exit {
          animation: star3d-panel-out-mobile 0.35s ease-in both;
        }
        
        @media (min-width: 768px) {
          .star3d-panel-animation {
            position: absolute !important;
            top: 50% !important;
            right: 2rem !important;
            bottom: auto !important;
            left: auto !important;
            width: 20rem !important;
          }
          .star3d-panel-exit {
            position: absolute !important;
            top: 50% !important;
            right: 2rem !important;
            bottom: auto !important;
            left: auto !important;
            width: 20rem !important;
            animation: star3d-panel-out 0.35s ease-in both !important;
          }
        }
        
        @media (max-width: 767px) {
          .star3d-panel-animation {
            animation: star3d-panel-in-mobile 0.5s ease-out 0.1s both !important;
          }
        }
      `}</style>
    </div>
  );
}

function StatItem({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-[12px] font-medium text-[#6e6e73]">{label}</span>
      <span
        className="mt-0.5 font-mono text-[14px] text-[#f5f5f7]"
        style={{ color: accent || "#f5f5f7" }}
      >
        {value}
      </span>
    </div>
  );
}
