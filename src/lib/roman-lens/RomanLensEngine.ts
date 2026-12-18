import { FRAGMENT_SHADER, VERTEX_SHADER } from './shaders';
import type {
  FilterBandId,
  LensMode,
  RomanLensOptions,
} from './types';

const DEFAULT_META = {
  centerRaDeg: 266.416833,
  centerDecDeg: -29.007806,
  fovDeg: { width: 3.42, height: 1.92 },
};

const BAND_VECTORS: Record<FilterBandId, [number, number, number, number]> = {
  composite: [1, 0, 0, 0],
  f062: [0, 1, 0, 0],
  f158: [0, 0, 1, 0],
  f213: [0, 0, 0, 1],
};

function formatRA(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  const totalSec = (norm / 15) * 3600;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
}

function formatDec(deg: number): string {
  const sign = deg < 0 ? '−' : '+';
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const rem = (abs - d) * 60;
  const m = Math.floor(rem);
  const s = (rem - m) * 60;
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}′ ${s.toFixed(0).padStart(2, '0')}″`;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Unable to create WebGL program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

export class RomanLensEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  private opts: RomanLensOptions;
  private centerRaDeg: number;
  private centerDecDeg: number;
  private fovWidth: number;
  private fovHeight: number;

  private skyWidth = 1600;
  private skyHeight = 900;
  private viewWidth = 640;
  private viewHeight = 440;
  private dpr = 1;

  // Interactive physics state
  private mode: LensMode;
  private band: FilterBandId;
  private bandVec: [number, number, number, number];
  private targetBandVec: [number, number, number, number];
  private thetaE: number;
  private targetThetaE: number;
  private zoom: number;
  private targetZoom: number;
  private panX = 0.525;
  private panY = 0.505;
  private targetPanX = 0.525;
  private targetPanY = 0.505;
  private causticOverlay = 0;
  private targetCausticOverlay = 0;
  private exposure = 1.05;
  private ringGlow = 0.92;

  // Lens cursor in normalized viewport [0..1]
  private lensU = 0.55;
  private lensV = 0.48;
  private targetLensU = 0.55;
  private targetLensV = 0.48;
  private hovering = false;
  private draggingPan = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartPanX = 0.5;
  private dragStartPanY = 0.5;

  // Real-pixel photometric luminance buffer for live microlensing light curve A(t)
  private photW = 256;
  private photH = 144;
  private photData: Float32Array | null = null;
  private fluxHistory: number[] = new Array(64).fill(1.0);
  private currentMag = 1.0;

  private quality: 'loading' | 'hero' | 'full' = 'loading';
  private fullRequested = false;
  private reducedMotion: boolean;
  private visible = true;
  private disposed = false;
  private raf = 0;
  private lastTs = 0;
  private elapsed = 0;
  private lastTelemetryTs = 0;

  private ro: ResizeObserver | null = null;
  private io: IntersectionObserver | null = null;
  private cleanupListeners: Array<() => void> = [];

  constructor(opts: RomanLensOptions) {
    this.opts = opts;
    this.canvas = opts.canvas;
    this.mode = opts.initialMode ?? 'binary';
    this.band = opts.initialBand ?? 'composite';
    this.bandVec = [...BAND_VECTORS[this.band]];
    this.targetBandVec = [...BAND_VECTORS[this.band]];
    this.thetaE = opts.initialThetaE ?? 0.21;
    this.targetThetaE = this.thetaE;
    this.zoom = opts.initialZoom ?? 1.25;
    this.targetZoom = this.zoom;
    this.reducedMotion = Boolean(opts.reducedMotion);

    const meta = opts.metadata ?? {};
    this.centerRaDeg = meta.centerRaDeg ?? DEFAULT_META.centerRaDeg;
    this.centerDecDeg = meta.centerDecDeg ?? DEFAULT_META.centerDecDeg;
    this.fovWidth = meta.fovDeg?.width ?? DEFAULT_META.fovDeg.width;
    this.fovHeight = meta.fovDeg?.height ?? DEFAULT_META.fovDeg.height;

    this.initWebGL();
    this.bindEvents();
    this.resize();
    void this.loadTexture(opts.heroTextureUrl, 'hero');
  }

  private initWebGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) return;
    this.gl = gl;
    this.program = createProgram(gl);
    this.vao = gl.createVertexArray();

    const names = [
      'uSky',
      'uSkySize',
      'uResolution',
      'uTime',
      'uPan',
      'uZoom',
      'uLens1',
      'uLens2',
      'uThetaE1',
      'uThetaE2',
      'uRingGlow',
      'uCausticOverlay',
      'uBandWeights',
      'uExposure',
    ];
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name);
    }

    // Seed with 1x1 obsidian pixel while Roman mosaic streams in
    const tex = gl.createTexture();
    this.texture = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([9, 10, 12, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private async loadTexture(url: string, tier: 'hero' | 'full'): Promise<void> {
    try {
      const img = new Image();
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`Failed to load Roman texture: ${url}`));
        img.src = url;
      });
      if (this.disposed || !this.gl || !this.texture) return;

      const gl = this.gl;
      this.skyWidth = img.naturalWidth || 1600;
      this.skyHeight = img.naturalHeight || 900;

      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      // Build lightweight real-pixel photometry buffer on first load
      if (!this.photData) {
        this.buildPhotometryGrid(img);
      }

      this.quality = tier;
      this.opts.onReady?.(tier);
      this.renderFrame();
      this.emitTelemetry(true);
      this.start();
    } catch {
      // Fail gracefully without crashing the page
    }
  }

  private buildPhotometryGrid(img: HTMLImageElement): void {
    const off = document.createElement('canvas');
    off.width = this.photW;
    off.height = this.photH;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, this.photW, this.photH);
    const pixels = ctx.getImageData(0, 0, this.photW, this.photH).data;
    const out = new Float32Array(this.photW * this.photH * 3);
    for (let i = 0, j = 0; i < pixels.length; i += 4, j += 3) {
      out[j] = pixels[i] / 255;
      out[j + 1] = pixels[i + 1] / 255;
      out[j + 2] = pixels[i + 2] / 255;
    }
    this.photData = out;
  }

  private sampleRealFlux(uvX: number, uvY: number): number {
    if (!this.photData) return 0.35;
    const x = Math.max(0, Math.min(this.photW - 1, Math.round(uvX * (this.photW - 1))));
    const y = Math.max(0, Math.min(this.photH - 1, Math.round(uvY * (this.photH - 1))));
    const idx = (y * this.photW + x) * 3;
    const r = this.photData[idx];
    const g = this.photData[idx + 1];
    const b = this.photData[idx + 2];
    const [wc, wb, wg, wr] = this.bandVec;
    const comp = r * 0.34 + g * 0.52 + b * 0.14;
    return comp * wc + b * wb + g * wg + r * wr;
  }

  private computePhotometricMagnification(): { mag: number; skyU: number; skyV: number } {
    const viewAspect = this.viewWidth / Math.max(this.viewHeight, 1);
    const skyAspect = this.skyWidth / Math.max(this.skyHeight, 1);
    const coverX = viewAspect > skyAspect ? 1 : viewAspect / skyAspect;
    const coverY = viewAspect > skyAspect ? skyAspect / viewAspect : 1;

    const skyU = this.panX + ((this.lensU - 0.5) * coverX) / Math.max(this.zoom, 0.25);
    const skyV = this.panY + ((this.lensV - 0.5) * coverY) / Math.max(this.zoom, 0.25);

    // Sample real starlight right behind the lens center vs local surrounding annulus
    const centerFlux = this.sampleRealFlux(skyU, skyV);
    const radU = (this.thetaE * 0.45 * coverX) / (viewAspect * Math.max(this.zoom, 0.25));
    const radV = (this.thetaE * 0.45 * coverY) / Math.max(this.zoom, 0.25);

    let peakLocal = centerFlux;
    let ringAvg = 0;
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const sx = skyU + Math.cos(a) * radU;
      const sy = skyV + Math.sin(a) * radV;
      const f = this.sampleRealFlux(sx, sy);
      ringAvg += f;
      if (f > peakLocal) peakLocal = f;
    }
    ringAvg /= N;

    // Physical point-mass microlensing magnification response driven by real star contrast
    const contrast = Math.max(0, centerFlux * 1.15 + peakLocal * 0.35 - ringAvg * 0.55);
    const binaryBonus = this.mode === 'binary' ? 1.28 : 1.0;
    const mag = 1.0 + Math.pow(contrast * 3.1, 1.55) * binaryBonus * (this.thetaE / 0.19);
    return { mag: Math.min(18.5, Math.max(1.0, mag)), skyU, skyV };
  }

  private bindEvents(): void {
    const onPointerMove = (e: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      if (this.draggingPan && this.opts.interactivePanZoom) {
        const dx = (e.clientX - this.dragStartX) / rect.width;
        const dy = (e.clientY - this.dragStartY) / rect.height;
        const scale = 1 / Math.max(this.zoom, 0.5);
        this.targetPanX = Math.max(0.08, Math.min(0.92, this.dragStartPanX - dx * scale));
        this.targetPanY = Math.max(0.08, Math.min(0.92, this.dragStartPanY - dy * scale));
        if (this.reducedMotion) {
          this.panX = this.targetPanX;
          this.panY = this.targetPanY;
          this.renderFrame();
        }
        return;
      }

      const u = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
      const v = Math.max(0.08, Math.min(0.92, (e.clientY - rect.top) / rect.height));
      this.targetLensU = u;
      this.targetLensV = v;
      this.hovering = true;

      if (this.reducedMotion) {
        this.lensU = u;
        this.lensV = v;
        this.renderFrame();
        this.emitTelemetry(true);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (this.opts.interactivePanZoom && (e.shiftKey || e.button === 1 || e.button === 2)) {
        this.draggingPan = true;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.dragStartPanX = this.targetPanX;
        this.dragStartPanY = this.targetPanY;
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }
      onPointerMove(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.draggingPan) {
        this.draggingPan = false;
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    };

    const onPointerLeave = () => {
      this.hovering = false;
      this.draggingPan = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.opts.interactivePanZoom) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0014);
      this.setZoom(this.targetZoom * factor);
    };

    const onVisibility = () => {
      if (document.hidden) this.stop();
      else this.start();
    };

    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointerleave', onPointerLeave);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('visibilitychange', onVisibility);

    this.cleanupListeners.push(
      () => this.canvas.removeEventListener('pointermove', onPointerMove),
      () => this.canvas.removeEventListener('pointerdown', onPointerDown),
      () => this.canvas.removeEventListener('pointerup', onPointerUp),
      () => this.canvas.removeEventListener('pointerleave', onPointerLeave),
      () => this.canvas.removeEventListener('wheel', onWheel),
      () => document.removeEventListener('visibilitychange', onVisibility)
    );

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);

    this.io = new IntersectionObserver(
      (entries) => {
        this.visible = entries.some((entry) => entry.isIntersecting);
        if (this.visible) this.start();
        else this.stop();
      },
      { threshold: 0.02 }
    );
    this.io.observe(this.canvas);
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.viewWidth = rect.width;
    this.viewHeight = rect.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
    this.renderFrame();
  }

  public upgradeToFullResolution(): void {
    if (this.fullRequested || !this.opts.fullTextureUrl) return;
    this.fullRequested = true;
    void this.loadTexture(this.opts.fullTextureUrl, 'full');
  }

  public setMode(mode: LensMode): void {
    this.mode = mode;
    if (this.reducedMotion) this.renderFrame();
    this.emitTelemetry(true);
  }

  public getMode(): LensMode {
    return this.mode;
  }

  public setBand(band: FilterBandId): void {
    this.band = band;
    this.targetBandVec = [...BAND_VECTORS[band]];
    if (this.reducedMotion) {
      this.bandVec = [...this.targetBandVec];
      this.renderFrame();
    }
    this.emitTelemetry(true);
  }

  public getBand(): FilterBandId {
    return this.band;
  }

  public setThetaE(thetaE: number): void {
    this.targetThetaE = Math.max(0.08, Math.min(0.36, thetaE));
    if (this.reducedMotion) {
      this.thetaE = this.targetThetaE;
      this.renderFrame();
    }
    this.emitTelemetry(true);
  }

  public setZoom(zoom: number): void {
    this.targetZoom = Math.max(1.0, Math.min(4.8, zoom));
    if (this.targetZoom > 1.75) {
      this.upgradeToFullResolution();
    }
    if (this.reducedMotion) {
      this.zoom = this.targetZoom;
      this.renderFrame();
    }
    this.emitTelemetry(true);
  }

  public setCausticOverlay(enabled: boolean): void {
    this.targetCausticOverlay = enabled ? 1 : 0;
    if (this.reducedMotion) {
      this.causticOverlay = this.targetCausticOverlay;
      this.renderFrame();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.stop();
      this.renderFrame();
    } else {
      this.start();
    }
  }

  public flyTo(panX: number, panY: number, zoom = 1.8): void {
    this.targetPanX = Math.max(0.08, Math.min(0.92, panX));
    this.targetPanY = Math.max(0.08, Math.min(0.92, panY));
    this.setZoom(zoom);
    this.targetLensU = 0.5;
    this.targetLensV = 0.5;
    if (this.reducedMotion) {
      this.panX = this.targetPanX;
      this.panY = this.targetPanY;
      this.lensU = 0.5;
      this.lensV = 0.5;
      this.renderFrame();
      this.emitTelemetry(true);
    }
  }

  private renderFrame(): void {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture || !this.vao) return;

    const viewAspect = this.viewWidth / Math.max(this.viewHeight, 1);

    // Primary lens in isotropic viewport coordinates
    const l1x = (this.lensU - 0.5) * viewAspect;
    const l1y = -(this.lensV - 0.5);

    // Binary companion gently orbiting primary (exact Closest Approach double-ring proportion)
    const orbitAngle = -0.24 + this.elapsed * 0.22;
    const sep = this.thetaE * 1.18;
    const l2x = l1x + Math.cos(orbitAngle) * sep;
    const l2y = l1y + Math.sin(orbitAngle) * sep;
    const te2 = this.mode === 'binary' ? this.thetaE * 0.56 : 0.0;

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniforms.uSky, 0);
    gl.uniform2f(this.uniforms.uSkySize, this.skyWidth, this.skyHeight);
    gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniforms.uTime, this.elapsed);
    gl.uniform2f(this.uniforms.uPan, this.panX, this.panY);
    gl.uniform1f(this.uniforms.uZoom, this.zoom);
    gl.uniform2f(this.uniforms.uLens1, l1x, l1y);
    gl.uniform2f(this.uniforms.uLens2, l2x, l2y);
    gl.uniform1f(this.uniforms.uThetaE1, this.thetaE);
    gl.uniform1f(this.uniforms.uThetaE2, te2);
    gl.uniform1f(this.uniforms.uRingGlow, this.ringGlow);
    gl.uniform1f(this.uniforms.uCausticOverlay, this.causticOverlay);
    gl.uniform4f(
      this.uniforms.uBandWeights,
      this.bandVec[0],
      this.bandVec[1],
      this.bandVec[2],
      this.bandVec[3]
    );
    gl.uniform1f(this.uniforms.uExposure, this.exposure);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private emitTelemetry(force = false): void {
    if (!this.opts.onTelemetry) return;
    const now = performance.now();
    if (!force && now - this.lastTelemetryTs < 75) return;
    this.lastTelemetryTs = now;

    const { mag, skyU, skyV } = this.computePhotometricMagnification();
    this.currentMag += (mag - this.currentMag) * 0.35;
    this.fluxHistory.push(this.currentMag);
    if (this.fluxHistory.length > 64) this.fluxHistory.shift();

    // Map plate UV -> approximate real Sagittarius Galactic Center RA / DEC
    const raDeg = this.centerRaDeg - (skyU - 0.5) * this.fovWidth;
    const decDeg = this.centerDecDeg - (skyV - 0.5) * this.fovHeight;

    this.opts.onTelemetry({
      raFormatted: formatRA(raDeg),
      decFormatted: formatDec(decDeg),
      thetaE: this.thetaE,
      magnification: this.currentMag,
      mode: this.mode,
      band: this.band,
      zoom: this.zoom,
      quality: this.quality,
      fluxHistory: this.fluxHistory,
    });
  }

  private step = (ts: number): void => {
    this.raf = 0;
    if (this.disposed || !this.visible || document.hidden) return;

    const dt = this.lastTs ? Math.min(0.05, (ts - this.lastTs) / 1000) : 0.016;
    this.lastTs = ts;
    this.elapsed += dt;

    // Idle gentle Lissajous drift across the Sagittarius A* starfield when pointer isn't active
    if (!this.hovering && !this.draggingPan) {
      this.targetLensU = 0.51 + Math.sin(this.elapsed * 0.27) * 0.14;
      this.targetLensV = 0.49 + Math.cos(this.elapsed * 0.21 + 0.6) * 0.11;
    }

    const ease = 1 - Math.exp(-7.5 * dt);
    const slowEase = 1 - Math.exp(-5.0 * dt);

    this.lensU += (this.targetLensU - this.lensU) * ease;
    this.lensV += (this.targetLensV - this.lensV) * ease;
    this.panX += (this.targetPanX - this.panX) * slowEase;
    this.panY += (this.targetPanY - this.panY) * slowEase;
    this.zoom += (this.targetZoom - this.zoom) * slowEase;
    this.thetaE += (this.targetThetaE - this.thetaE) * ease;
    this.causticOverlay += (this.targetCausticOverlay - this.causticOverlay) * ease;

    for (let i = 0; i < 4; i++) {
      this.bandVec[i] += (this.targetBandVec[i] - this.bandVec[i]) * ease;
    }

    this.renderFrame();
    this.emitTelemetry(false);
    this.raf = requestAnimationFrame(this.step);
  };

  public start(): void {
    if (this.disposed || this.reducedMotion || this.raf || !this.visible || document.hidden) {
      return;
    }
    this.lastTs = 0;
    this.raf = requestAnimationFrame(this.step);
  }

  public stop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.ro?.disconnect();
    this.io?.disconnect();
    for (const fn of this.cleanupListeners) fn();
    this.cleanupListeners = [];

    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
      if (this.vao) this.gl.deleteVertexArray(this.vao);
    }
  }
}
