import {
  raDecToVec3,
  quatConjugate,
  quatRotateVec3,
  magToRadius,
  bvToColor,
} from "./astronomy";
import type {
  Star,
  Constellations,
  ProjectedStar,
  MapState,
  Vec3,
} from "./types";

/** Degrees to radians */
const DEG = Math.PI / 180;

export class StarMapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;
  private width = 0;
  private height = 0;
  private projectedStars: ProjectedStar[] = [];
  private renderedStarMap = new Map<number, ProjectedStar>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.dpr = window.devicePixelRatio || 1;
  }

  resize(w: number, h: number) {
    this.dpr = window.devicePixelRatio || 1;
    this.width = w;
    this.height = h;
    this.canvas.width = w * this.dpr;
    this.canvas.height = h * this.dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  getProjectedStars(): ProjectedStar[] {
    return this.projectedStars;
  }

  /**
   * Project a 3D world-space vector through the camera to screen coordinates.
   * Returns null if the point is behind the camera.
   */
  private projectToScreen(
    worldVec: Vec3,
    invQuat: ReturnType<typeof quatConjugate>,
    fovScale: number,
    cx: number,
    cy: number,
  ): { sx: number; sy: number } | null {
    // Rotate star into camera space
    const camVec = quatRotateVec3(invQuat, worldVec);

    // Camera looks along +x. Stars in front have camVec[0] > 0.
    if (camVec[0] <= 0.001) return null; // behind camera

    // Perspective divide: project onto the yz plane
    const sx = cx + (-camVec[1] / camVec[0]) * fovScale; // negate y so RA increases leftward (east)
    const sy = cy + (-camVec[2] / camVec[0]) * fovScale; // negate z so Dec increases upward

    return { sx, sy };
  }

  render(
    stars: Star[],
    constellations: Constellations,
    state: MapState,
    isModalOpen: boolean = false,
  ) {
    const { ctx, width, height } = this;
    const cx = width / 2;
    const cy = height / 2;

    // FOV-based scale: pixels per unit on the tangent plane
    // tan(fov/2) = (halfWidth) / focalLength → focalLength = halfWidth / tan(fov/2)
    const halfFovRad = (state.fov / 2) * DEG;
    const fovScale = Math.min(width, height) / 2 / Math.tan(halfFovRad);

    // Inverse camera quaternion (world → camera space)
    const invQuat = quatConjugate(state.cameraQuat);

    // Zoom magnification for display purposes (star sizing, glow, etc.)
    const zoomMag = 60 / state.fov; // 1× at 60° FOV, higher when zoomed in

    // Project all stars
    this.renderedStarMap.clear();
    const starMap = this.renderedStarMap;
    this.projectedStars = [];

    for (const star of stars) {
      // Apply filters
      if (star.mag < state.magnitudeMin || star.mag > state.magnitudeMax)
        continue;
      let alpha = 1.0;
      if (state.fadeFilter && star.con !== state.fadeFilter) {
        alpha = state.inactiveAlpha;
      }
      if (alpha <= 0.01) continue;

      const worldVec = raDecToVec3(star.ra, star.dec);
      const screen = this.projectToScreen(worldVec, invQuat, fovScale, cx, cy);
      if (!screen) continue;

      const { sx, sy } = screen;

      let baseR = magToRadius(star.mag);

      // Dim stars (baseR ~0.3) need an additive boost when zoomed in,
      // otherwise their multiplicative growth still leaves them as tiny 1px dots.
      if (zoomMag > 1.5) {
        baseR += Math.min(1.0, (zoomMag - 1.5) * 0.06);
      }

      // Stars grow smoothly with zoom
      const sizeFactor = 1 + Math.sqrt(Math.max(0, zoomMag - 1)) * 0.7;
      let radius = baseR * Math.min(sizeFactor, 5.0);

      const isSelected = state.selectedStar?.id === star.id;

      if (!isSelected) {
        // Hard cap to prevent bright stars from becoming massive screen-filling blobs at max zoom
        radius = Math.min(radius, 16);
      } else {
        // Selected star explodes in size at very deep zoom to match the 3D modal scale
        if (zoomMag > 10) {
          // targetFov = 0.2 means max zoomMag = 300
          const maxZoomMag = 300;
          // Use a smaller target radius so it's not overwhelmingly huge
          const targetModalRadius = Math.min(this.width, this.height) * 0.08;

          const progress = Math.min(
            1,
            Math.max(0, (zoomMag - 10) / (maxZoomMag - 10)),
          );
          // Cubic ease-in so it grows rapidly at the very end of the animation
          const easeProgress = Math.pow(progress, 3);

          radius = radius + (targetModalRadius - radius) * easeProgress;
        }
      }

      const color = bvToColor(star.bv);
      const ps: ProjectedStar = {
        ...star,
        sx,
        sy,
        radius,
        color,
        alpha,
        visible: true,
      };
      this.projectedStars.push(ps);
      starMap.set(star.id, ps);
    }

    // Clear + background
    ctx.save();
    const bgGrad = ctx.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      Math.max(width, height) * 0.7,
    );
    bgGrad.addColorStop(0, "#050d1f");
    bgGrad.addColorStop(0.7, "#020810");
    bgGrad.addColorStop(1, "#000000");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Grid
    if (state.showGrid) {
      this.drawGrid(cx, cy, fovScale, invQuat, state);
    }

    // Constellation lines
    if (state.showConstellations) {
      this.drawConstellations(constellations, state);
    }

    // Stars
    this.drawStars(state, isModalOpen);

    // Labels
    if (state.showLabels) {
      this.drawLabels();
    }

    // Selected star highlight
    if (state.selectedStar && !isModalOpen) {
      const ps = starMap.get(state.selectedStar.id);
      if (ps && ps.visible) {
        let alpha = 1.0;
        if (state.fov < 0.5) {
          // Fade out between FOV 0.5 (max scroll wheel zoom) and 0.2 (modal zoom)
          alpha = Math.max(0, (state.fov - 0.2) / (0.5 - 0.2));
        }
        if (alpha > 0) {
          this.drawSelection(ps, alpha);
        }
      }
    }

    ctx.restore();
  }

  private drawGrid(
    cx: number,
    cy: number,
    fovScale: number,
    invQuat: ReturnType<typeof quatConjugate>,
    state: MapState,
  ) {
    const { ctx, width, height } = this;
    ctx.strokeStyle = "rgba(50, 80, 140, 1)";
    ctx.lineWidth = 0.5;

    // Adaptive grid spacing based on FOV
    const raStep =
      state.fov < 5 ? 0.25 : state.fov < 15 ? 0.5 : state.fov < 40 ? 1 : 2;
    const decStep = state.fov < 5 ? 5 : state.fov < 15 ? 10 : 15;

    // Draw RA lines (meridians)
    for (let ra = 0; ra < 24; ra += raStep) {
      ctx.beginPath();
      let first = true;
      for (let dec = -90; dec <= 90; dec += 2) {
        const worldVec = raDecToVec3(ra, dec);
        const screen = this.projectToScreen(
          worldVec,
          invQuat,
          fovScale,
          cx,
          cy,
        );
        if (!screen) {
          first = true;
          continue;
        }
        const { sx, sy } = screen;
        if (sx < -100 || sx > width + 100 || sy < -100 || sy > height + 100) {
          first = true;
          continue;
        }
        if (first) {
          ctx.moveTo(sx, sy);
          first = false;
        } else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Draw Dec lines (parallels)
    for (let dec = -90 + decStep; dec < 90; dec += decStep) {
      ctx.beginPath();
      let first = true;
      const raSubStep = state.fov < 10 ? 0.05 : 0.1;
      for (let raF = 0; raF <= 24; raF += raSubStep) {
        const worldVec = raDecToVec3(raF, dec);
        const screen = this.projectToScreen(
          worldVec,
          invQuat,
          fovScale,
          cx,
          cy,
        );
        if (!screen) {
          first = true;
          continue;
        }
        const { sx, sy } = screen;
        if (sx < -100 || sx > width + 100 || sy < -100 || sy > height + 100) {
          first = true;
          continue;
        }
        if (first) {
          ctx.moveTo(sx, sy);
          first = false;
        } else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // RA / Dec labels
    ctx.fillStyle = "rgba(80, 120, 180, 0.35)";
    ctx.font = "10px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";

    const labelRAStep = state.fov < 15 ? 1 : 2;
    for (let ra = 0; ra < 24; ra += labelRAStep) {
      const worldVec = raDecToVec3(ra, state.centralDec);
      const screen = this.projectToScreen(worldVec, invQuat, fovScale, cx, cy);
      if (!screen) continue;
      const { sx, sy } = screen;
      if (sx > 20 && sx < width - 20 && sy > 20 && sy < height - 20) {
        ctx.fillText(`${ra}h`, sx, sy - 6);
      }
    }

    for (let dec = -75; dec <= 75; dec += decStep) {
      if (dec === 0) continue;
      const worldVec = raDecToVec3(state.centralRA, dec);
      const screen = this.projectToScreen(worldVec, invQuat, fovScale, cx, cy);
      if (!screen) continue;
      const { sx, sy } = screen;
      if (sx > 20 && sx < width - 20 && sy > 20 && sy < height - 20) {
        ctx.fillText(`${dec > 0 ? "+" : ""}${dec}°`, sx + 8, sy + 3);
      }
    }
  }

  private drawConstellations(
    constellations: Constellations,
    state: MapState,
  ) {
    const { ctx, width, height } = this;
    const cx = width / 2;
    const cy = height / 2;
    const halfFovRad = (state.fov / 2) * DEG;
    const fovScale =
      Math.min(width, height) / 2 / Math.tan(halfFovRad);
    const invQuat = quatConjugate(state.cameraQuat);

    ctx.lineWidth = 1.1;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Scale font size based on zoom level (FOV)
    const zoomMag = 60 / state.fov;
    const fontScale = 1 + Math.sqrt(Math.max(0, zoomMag - 1)) * 0.3;
    const fontSize = Math.min(24, 8 * fontScale);
    ctx.font = `${fontSize}px Inter, system-ui, sans-serif`;

    for (const key of Object.keys(constellations)) {
      const con = constellations[key];

      let baseAlpha = 1.0;
      let isActive = false;
      let isHovered = false;

      if (state.fadeFilter) {
        if (key === state.fadeFilter) {
          isActive = true;
        } else {
          baseAlpha = state.inactiveAlpha;
        }
      }

      if (state.hoveredConstellation === key) {
        isHovered = true;
      }

      if (baseAlpha <= 0.01 && !isHovered) continue;

      if (isActive || isHovered) {
        const drawAlpha = isHovered ? 0.8 : 0.6 * baseAlpha;
        const fillAlpha = isHovered ? 1.0 : 0.9 * baseAlpha;
        ctx.strokeStyle = `rgba(255, 255, 255, ${drawAlpha})`;
        ctx.fillStyle = `rgba(255, 255, 255, ${fillAlpha})`;
        ctx.shadowBlur = isHovered ? 8 : 6;
        ctx.shadowColor = `rgba(255, 255, 255, ${drawAlpha})`;
      } else {
        ctx.strokeStyle = `rgba(100, 200, 255, ${0.3 * baseAlpha})`;
        ctx.fillStyle = `rgba(100, 200, 255, ${0.5 * baseAlpha})`;
        ctx.shadowBlur = 4;
        ctx.shadowColor = `rgba(100, 200, 255, ${0.4 * baseAlpha})`;
      }

      // Draw explicit GeoJSON lines
      for (const segment of con.lines) {
        ctx.beginPath();
        let first = true;
        for (const [ra, dec] of segment) {
          const worldVec = raDecToVec3(ra, dec);
          const screen = this.projectToScreen(
            worldVec,
            invQuat,
            fovScale,
            cx,
            cy,
          );
          if (screen) {
            if (first) ctx.moveTo(screen.sx, screen.sy);
            else ctx.lineTo(screen.sx, screen.sy);
            first = false;
          } else {
            // Segment crosses behind camera, split it
            ctx.stroke();
            ctx.beginPath();
            first = true;
          }
        }
        ctx.stroke();
      }

      // Label at constellation center
      if (state.showLabels && con.labelPosition) {
        const [ra, dec] = con.labelPosition;
        const worldVec = raDecToVec3(ra, dec);
        const screen = this.projectToScreen(
          worldVec,
          invQuat,
          fovScale,
          cx,
          cy,
        );

        if (
          screen &&
          screen.sx > 0 &&
          screen.sx < width &&
          screen.sy > 0 &&
          screen.sy < height
        ) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.fillText(con.name, screen.sx, screen.sy);
          ctx.restore();
        }
      }
    }
    ctx.shadowBlur = 0;
  }

  private drawStars(state: MapState, isModalOpen: boolean) {
    const { ctx } = this;

    for (const ps of this.projectedStars) {
      if (!ps.visible) continue;

      // Prevent 2D star from bleeding behind the 3D star modal
      if (isModalOpen && state.selectedStar?.id === ps.id) continue;
      if (
        ps.sx < -50 ||
        ps.sx > this.width + 50 ||
        ps.sy < -50 ||
        ps.sy > this.height + 50
      )
        continue;

      const r = ps.radius;

      // Apply star-specific opacity for crossfading
      ctx.globalAlpha = ps.alpha;

      // Glow for bright stars
      if (ps.mag < 3.0) {
        const glowR = r * (ps.mag < 1 ? 6 : 4);
        const glow = ctx.createRadialGradient(
          ps.sx,
          ps.sy,
          0,
          ps.sx,
          ps.sy,
          glowR,
        );
        glow.addColorStop(0, ps.color + "40");
        glow.addColorStop(0.5, ps.color + "15");
        glow.addColorStop(1, ps.color + "00");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ps.sx, ps.sy, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Star point
      ctx.fillStyle = ps.color;
      ctx.globalAlpha = (ps.mag < 2 ? 1.0 : ps.mag < 4 ? 0.9 : 0.7) * ps.alpha;
      ctx.beginPath();
      ctx.arc(ps.sx, ps.sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1.0;

      // Bright star or Custom star name
      let labelAlpha = ps.alpha;
      if (state.selectedStar?.id === ps.id && state.fov < 0.5) {
        labelAlpha *= Math.max(0, (state.fov - 0.2) / (0.5 - 0.2));
      }

      const isCustomStar = !!ps.referenceId || !!ps.tychoId;

      if (state.showLabels && ps.name && (ps.mag < 2.5 || isCustomStar) && labelAlpha > 0) {
        // Scale font size based on zoom level, but cap it so it doesn't get ridiculously large
        const zoomMag = 60 / state.fov;
        const fontScale = 1 + Math.sqrt(Math.max(0, zoomMag - 1)) * 0.3;
        
        // Ensure custom stars have a readable font size even if their magnitude is mathematically faint
        const effectiveMag = isCustomStar ? Math.min(ps.mag, 2.0) : ps.mag;
        const baseFontSize = Math.max(9, 11 - effectiveMag);
        const fontSize = Math.min(28, baseFontSize * fontScale);

        // Highlight custom stars with a slightly different color to make them stand out
        if (isCustomStar) {
            ctx.fillStyle = `rgba(255, 215, 0, ${0.8 * labelAlpha})`; // Gold color for custom stars
        } else {
            ctx.fillStyle = `rgba(180, 200, 255, ${0.6 * labelAlpha})`;
        }
        
        ctx.font = `${fontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        // Offset text horizontally away from the star radius
        const offsetX = r + 8 * fontScale;
        ctx.fillText(ps.name, ps.sx + offsetX, ps.sy);
      }
    }
  }

  private drawLabels() {
    // Constellation name labels at centroid of their stars
    // (handled inline in drawStars for star names)
  }

  private drawSelection(ps: ProjectedStar, alpha: number = 1.0) {
    const { ctx } = this;
    const r = ps.radius + 6;

    ctx.globalAlpha = alpha;

    // Animated ring
    ctx.strokeStyle = "#4fc3f7";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(ps.sx, ps.sy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosshairs
    ctx.strokeStyle = "rgba(79, 195, 247, 0.4)";
    ctx.lineWidth = 0.5;
    const cr = r + 10;
    ctx.beginPath();
    ctx.moveTo(ps.sx - cr, ps.sy);
    ctx.lineTo(ps.sx - r - 2, ps.sy);
    ctx.moveTo(ps.sx + r + 2, ps.sy);
    ctx.lineTo(ps.sx + cr, ps.sy);
    ctx.moveTo(ps.sx, ps.sy - cr);
    ctx.lineTo(ps.sx, ps.sy - r - 2);
    ctx.moveTo(ps.sx, ps.sy + r + 2);
    ctx.lineTo(ps.sx, ps.sy + cr);
    ctx.stroke();

    ctx.globalAlpha = 1.0;
  }

  hitTest(mx: number, my: number): ProjectedStar | null {
    let closest: ProjectedStar | null = null;
    let closestDist = Infinity;
    const threshold = 12;

    for (const ps of this.projectedStars) {
      if (!ps.visible) continue;
      const dx = ps.sx - mx;
      const dy = ps.sy - my;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const hitR = Math.max(ps.radius + 4, threshold);
      if (dist < hitR && dist < closestDist) {
        closestDist = dist;
        closest = ps;
      }
    }
    return closest;
  }

  hitTestConstellation(
    mx: number,
    my: number,
    constellations: Constellations,
    state: MapState,
  ): string | null {
    const { width, height } = this;
    const cx = width / 2;
    const cy = height / 2;
    const halfFovRad = (state.fov / 2) * DEG;
    const fovScale =
      Math.min(width, height) / 2 / Math.tan(halfFovRad);
    const invQuat = quatConjugate(state.cameraQuat);

    let closestCon: string | null = null;
    let closestDist = 12; // hit radius in pixels

    for (const [key, con] of Object.entries(constellations)) {
      for (const segment of con.lines) {
        for (let i = 0; i < segment.length - 1; i++) {
          const p1 = segment[i];
          const p2 = segment[i + 1];

          const s1 = this.projectToScreen(
            raDecToVec3(p1[0], p1[1]),
            invQuat,
            fovScale,
            cx,
            cy,
          );
          const s2 = this.projectToScreen(
            raDecToVec3(p2[0], p2[1]),
            invQuat,
            fovScale,
            cx,
            cy,
          );

          if (s1 && s2) {
            const dist = this.distToSegment(mx, my, s1.sx, s1.sy, s2.sx, s2.sy);
            if (dist < closestDist) {
              closestDist = dist;
              closestCon = key;
            }
          }
        }
      }
    }
    return closestCon;
  }

  private distToSegment(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): number {
    const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
    if (l2 === 0) {
      const dx = px - x1;
      const dy = py - y1;
      return Math.sqrt(dx * dx + dy * dy);
    }
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    const projX = x1 + t * (x2 - x1);
    const projY = y1 + t * (y2 - y1);
    const dx = px - projX;
    const dy = py - projY;
    return Math.sqrt(dx * dx + dy * dy);
  }
}
