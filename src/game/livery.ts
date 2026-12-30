import * as THREE from 'three';
import type { LiveryConfig, LiveryStripe, NumberPlateStyle, SponsorStickerId } from './types';
import type { VehicleSpec } from './vehicles';

export interface StripeOption {
  id: LiveryStripe;
  label: string;
  desc: string;
}

export interface NumberPlateOption {
  id: NumberPlateStyle;
  label: string;
}

export interface SponsorStickerMeta {
  id: SponsorStickerId;
  name: string;
  slot: string;
  accent: string;
  bg: string;
  text: string;
}

export interface LiveryPreset {
  id: string;
  name: string;
  config: LiveryConfig;
}

export const STRIPE_OPTIONS: StripeOption[] = [
  { id: 'none', label: 'Clean', desc: 'Solid factory paint' },
  { id: 'racing_twin', label: 'Twin Racing', desc: 'Dual center stripes' },
  { id: 'center_band', label: 'Baja Band', desc: 'Bold center stripe' },
  { id: 'side_slash', label: 'Trail Slash', desc: 'Angled side spears' },
  { id: 'rally_stripe', label: 'Heritage', desc: 'Triple retro stripes' },
  { id: 'two_tone', label: 'Two-Tone', desc: 'Lower body & hood' },
];

export const NUMBER_PLATE_OPTIONS: NumberPlateOption[] = [
  { id: 'none', label: 'Off' },
  { id: 'circle', label: 'Roundel' },
  { id: 'shield', label: 'Shield' },
  { id: 'square', label: 'Plate' },
  { id: 'outline', label: 'Die-Cut' },
];

export const SPONSOR_STICKERS: SponsorStickerMeta[] = [
  { id: 'apex', name: 'APEX 4X4', slot: 'Front Fender', accent: '#f59e0b', bg: '#111827', text: '#ffffff' },
  { id: 'mudco', name: 'MUDCO', slot: 'Lower Door', accent: '#ef4444', bg: '#18181b', text: '#f8fafc' },
  { id: 'terragrip', name: 'TERRA GRIP', slot: 'Rear Quarter', accent: '#84cc16', bg: '#141a12', text: '#f4f7f0' },
  { id: 'ironwinch', name: 'IRON WINCH', slot: 'Upper Fender', accent: '#38bdf8', bg: '#0f172a', text: '#e0f2fe' },
  { id: 'summit', name: 'SUMMIT OIL', slot: 'Rear Door', accent: '#f97316', bg: '#fafafa', text: '#111827' },
  { id: 'baja', name: 'BAJA FUEL', slot: 'Tailgate', accent: '#eab308', bg: '#1c1917', text: '#fef08a' },
];

export const ACCENT_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Arctic White', hex: '#f8fafc' },
  { name: 'Stealth Black', hex: '#141619' },
  { name: 'Baja Amber', hex: '#f59e0b' },
  { name: 'Race Red', hex: '#dc2626' },
  { name: 'Cobalt Blue', hex: '#2563eb' },
  { name: 'Lime Volt', hex: '#84cc16' },
  { name: 'Silver Foil', hex: '#cbd5e1' },
  { name: 'Desert Sand', hex: '#d6bc8b' },
];

export const NUMBER_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Charcoal', hex: '#111827' },
  { name: 'White', hex: '#f8fafc' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Crimson', hex: '#dc2626' },
  { name: 'Electric Blue', hex: '#2563eb' },
  { name: 'Lime', hex: '#84cc16' },
];

export const LIVERY_PRESETS: LiveryPreset[] = [
  {
    id: 'clean',
    name: 'Stock',
    config: {
      liveryStripe: 'none',
      stripeColor: '#f8fafc',
      raceNumber: '47',
      numberPlateStyle: 'none',
      numberColor: '#111827',
      sponsorStickers: [],
    },
  },
  {
    id: 'baja_works',
    name: 'Baja Works',
    config: {
      liveryStripe: 'racing_twin',
      stripeColor: '#f8fafc',
      raceNumber: '74',
      numberPlateStyle: 'circle',
      numberColor: '#111827',
      sponsorStickers: ['apex', 'mudco', 'terragrip', 'baja'],
    },
  },
  {
    id: 'dakar_pro',
    name: 'Dakar Pro',
    config: {
      liveryStripe: 'side_slash',
      stripeColor: '#f59e0b',
      raceNumber: '308',
      numberPlateStyle: 'square',
      numberColor: '#111827',
      sponsorStickers: ['apex', 'ironwinch', 'summit', 'terragrip', 'baja'],
    },
  },
  {
    id: 'heritage',
    name: 'Heritage 4x4',
    config: {
      liveryStripe: 'rally_stripe',
      stripeColor: '#f8fafc',
      raceNumber: '09',
      numberPlateStyle: 'outline',
      numberColor: '#f8fafc',
      sponsorStickers: ['apex', 'mudco'],
    },
  },
  {
    id: 'trail_beast',
    name: 'Full Sponsor',
    config: {
      liveryStripe: 'two_tone',
      stripeColor: '#141619',
      raceNumber: '88',
      numberPlateStyle: 'shield',
      numberColor: '#f59e0b',
      sponsorStickers: ['apex', 'mudco', 'terragrip', 'ironwinch', 'summit', 'baja'],
    },
  },
];

export interface LiveryBodyDims {
  spec: VehicleSpec;
  frontNose: number;
  rearTail: number;
  bodyWidth: number;
  isShort: boolean;
  isMega: boolean;
  isTrophy: boolean;
  isVan: boolean;
  isThar: boolean;
  isScorpio: boolean;
  isJeep: boolean;
  isRearSpare: boolean;
}

export interface LiveryLayer {
  update: (cfg: LiveryConfig) => void;
  setMudCoverage: (coverage: number) => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function makeTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Lighten or darken hex color for subtle pinstripe secondary tones. */
function adjustHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.l = Math.max(0.06, Math.min(0.95, hsl.l * factor));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return `#${c.getHexString()}`;
}

function contrastStroke(hex: string): string {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return lum > 0.55 ? '#111827' : '#f8fafc';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function sanitizeNumber(raw: string): string {
  return raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 3) || '47';
}

/** Draw a crisp motorsport race number plate centered at (cx, cy). */
function drawNumberPlate(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  style: NumberPlateStyle,
  numStr: string,
  numColor: string,
  stripeColor: string
): void {
  if (style === 'none') return;
  const num = sanitizeNumber(numStr);
  const outline = contrastStroke(numColor);
  const bg = contrastStroke(numColor) === '#111827' ? '#14171a' : '#f8fafc';

  ctx.save();
  ctx.translate(cx, cy);

  if (style === 'circle') {
    const r = size * 0.48;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(4, size * 0.045);
    ctx.strokeStyle = outline === '#111827' ? stripeColor : '#18181b';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r - Math.max(6, size * 0.055), 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2, size * 0.018);
    ctx.strokeStyle = numColor;
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else if (style === 'square') {
    const w = size * 1.12;
    const h = size * 0.88;
    drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, size * 0.08);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(4, size * 0.04);
    ctx.strokeStyle = '#18181b';
    ctx.stroke();

    // Header accent bar
    ctx.fillStyle = stripeColor;
    ctx.fillRect(-w * 0.5 + 3, -h * 0.5 + 3, w - 6, h * 0.19);
    ctx.fillStyle = contrastStroke(stripeColor);
    ctx.font = `900 ${Math.round(size * 0.105)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MUDLINE 4X4', 0, -h * 0.5 + h * 0.115);
    ctx.translate(0, h * 0.08);
  } else if (style === 'shield') {
    const w = size * 0.98;
    const h = size * 0.98;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.44);
    ctx.lineTo(w * 0.46, -h * 0.44);
    ctx.lineTo(w * 0.52, -h * 0.06);
    ctx.lineTo(0, h * 0.49);
    ctx.lineTo(-w * 0.52, -h * 0.06);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(5, size * 0.048);
    ctx.strokeStyle = '#18181b';
    ctx.stroke();

    // Inner pinstripe
    ctx.beginPath();
    ctx.moveTo(-w * 0.37, -h * 0.35);
    ctx.lineTo(w * 0.37, -h * 0.35);
    ctx.lineTo(w * 0.41, -h * 0.05);
    ctx.lineTo(0, h * 0.37);
    ctx.lineTo(-w * 0.41, -h * 0.05);
    ctx.closePath();
    ctx.lineWidth = Math.max(2, size * 0.02);
    ctx.strokeStyle = stripeColor;
    ctx.stroke();
    ctx.translate(0, -h * 0.06);
  }

  // Bold italicized condensed numeral
  const fontScale = num.length >= 3 ? 0.48 : num.length === 2 ? 0.62 : 0.72;
  ctx.font = `italic 900 ${Math.round(size * fontScale)}px "Barlow Condensed", Impact, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (style === 'outline') {
    ctx.lineWidth = Math.max(8, size * 0.11);
    ctx.strokeStyle = outline;
    ctx.strokeText(num, 0, 2);
  } else {
    ctx.lineWidth = Math.max(2, size * 0.025);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.strokeText(num, 2, 4);
  }
  ctx.fillStyle = numColor;
  ctx.fillText(num, 0, 2);
  ctx.restore();
}

/** Draw an authentic fictional off-road sponsor sticker badge centered at (cx, cy). */
function drawSponsorSticker(
  ctx: CanvasRenderingContext2D,
  id: SponsorStickerId,
  cx: number,
  cy: number,
  w: number,
  h: number
): void {
  const meta = SPONSOR_STICKERS.find((s) => s.id === id);
  if (!meta) return;

  ctx.save();
  ctx.translate(cx, cy);

  if (id === 'apex') {
    // Skewed mountain badge: APEX 4X4
    ctx.transform(1, 0, -0.16, 1, 0, 0);
    drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, 8);
    ctx.fillStyle = meta.bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = meta.accent;
    ctx.stroke();

    // Mountain twin peaks icon on left
    ctx.fillStyle = meta.accent;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, h * 0.28);
    ctx.lineTo(-w * 0.29, -h * 0.28);
    ctx.lineTo(-w * 0.16, h * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.06);
    ctx.lineTo(-w * 0.29, -h * 0.28);
    ctx.lineTo(-w * 0.24, -h * 0.06);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = meta.text;
    ctx.font = `900 ${Math.round(h * 0.52)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('APEX', -w * 0.12, -h * 0.04);
    ctx.fillStyle = meta.accent;
    ctx.font = `800 ${Math.round(h * 0.32)}px "Barlow Condensed", sans-serif`;
    ctx.fillText('4X4', -w * 0.12, h * 0.29);
  } else if (id === 'mudco') {
    // Bold racing banner with red chevron edge: MUDCO
    drawRoundedRect(ctx, -w * 0.5, -h * 0.46, w, h * 0.92, 6);
    ctx.fillStyle = meta.bg;
    ctx.fill();
    ctx.fillStyle = meta.accent;
    ctx.fillRect(-w * 0.5, -h * 0.46, w * 0.16, h * 0.92);
    ctx.fillRect(-w * 0.5, h * 0.32, w, h * 0.14);
    ctx.fillStyle = meta.text;
    ctx.font = `italic 900 ${Math.round(h * 0.56)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MUDCO', w * 0.08, -h * 0.05);
  } else if (id === 'terragrip') {
    // Tire tread diagonal bars + TERRA GRIP wordmark
    drawRoundedRect(ctx, -w * 0.5, -h * 0.48, w, h * 0.96, 8);
    ctx.fillStyle = meta.bg;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = meta.accent;
    ctx.stroke();

    ctx.fillStyle = meta.accent;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const bx = -w * 0.44 + i * (w * 0.065);
      ctx.moveTo(bx, h * 0.28);
      ctx.lineTo(bx + w * 0.035, -h * 0.28);
      ctx.lineTo(bx + w * 0.062, -h * 0.28);
      ctx.lineTo(bx + w * 0.027, h * 0.28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = meta.text;
    ctx.font = `900 ${Math.round(h * 0.44)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('TERRA', -w * 0.18, -h * 0.12);
    ctx.fillStyle = meta.accent;
    ctx.fillText('GRIP TIRES', -w * 0.18, h * 0.22);
  } else if (id === 'ironwinch') {
    // Heavy industrial blue/white stripe: IRON WINCH
    ctx.fillStyle = meta.bg;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.44);
    ctx.lineTo(w * 0.50, -h * 0.44);
    ctx.lineTo(w * 0.46, h * 0.44);
    ctx.lineTo(-w * 0.50, h * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = meta.accent;
    ctx.stroke();

    ctx.fillStyle = meta.accent;
    ctx.font = `900 ${Math.round(h * 0.44)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IRON', -w * 0.24, 0);
    ctx.fillStyle = meta.text;
    ctx.fillText('WINCH', w * 0.14, 0);
  } else if (id === 'summit') {
    // Classic motorsport oval crest: SUMMIT OIL
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.49, h * 0.47, 0, 0, Math.PI * 2);
    ctx.fillStyle = meta.bg;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = meta.accent;
    ctx.stroke();

    ctx.fillStyle = '#111827';
    ctx.font = `italic 900 ${Math.round(h * 0.46)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SUMMIT', 0, -h * 0.08);
    ctx.fillStyle = meta.accent;
    ctx.fillRect(-w * 0.26, h * 0.16, w * 0.52, h * 0.18);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(h * 0.17)}px "Barlow Condensed", sans-serif`;
    ctx.fillText('RACING OIL', 0, h * 0.255);
  } else {
    // BAJA FUEL oval/hex decal
    ctx.fillStyle = meta.bg;
    drawRoundedRect(ctx, -w * 0.48, -h * 0.46, w * 0.96, h * 0.92, h * 0.35);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = meta.accent;
    ctx.stroke();

    ctx.fillStyle = meta.accent;
    ctx.font = `italic 900 ${Math.round(h * 0.48)}px "Barlow Condensed", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BAJA', 0, -h * 0.10);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(h * 0.25)}px "Barlow Condensed", sans-serif`;
    ctx.fillText('RACE FUEL', 0, h * 0.24);
  }

  ctx.restore();
}

/** Paint side livery panel onto canvas. `frontOnLeft = true` means u=0 is truck nose (-Z), u=1 is tail (+Z). */
function paintSideCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: LiveryConfig,
  frontOnLeft: boolean,
  isShortBody: boolean
): void {
  ctx.clearRect(0, 0, w, h);

  const primary = cfg.stripeColor || '#f8fafc';
  const secondary = adjustHex(primary, 0.72);
  const darkEdge = contrastStroke(primary);

  // Helper maps normalized front-to-rear coordinate t in [0..1] to canvas X
  const tx = (t: number) => (frontOnLeft ? t * w : (1 - t) * w);

  // 1. Livery Stripe Patterns
  if (cfg.liveryStripe === 'racing_twin') {
    // Low flank twin racing pinstripes along lower doors + front fender hash marks
    ctx.fillStyle = primary;
    ctx.fillRect(tx(0.05), h * 0.56, Math.abs(tx(0.95) - tx(0.05)), h * 0.055);
    ctx.fillRect(tx(0.05), h * 0.64, Math.abs(tx(0.95) - tx(0.05)), h * 0.025);
    // Subtle dark pin border
    ctx.fillStyle = darkEdge;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(tx(0.05), h * 0.618, Math.abs(tx(0.95) - tx(0.05)), h * 0.008);
    ctx.globalAlpha = 1;

    // Twin diagonal fender hash marks
    for (let i = 0; i < 2; i++) {
      const f0 = 0.14 + i * 0.048;
      ctx.beginPath();
      ctx.moveTo(tx(f0), h * 0.04);
      ctx.lineTo(tx(f0 + 0.026), h * 0.04);
      ctx.lineTo(tx(f0 - 0.03), h * 0.52);
      ctx.lineTo(tx(f0 - 0.056), h * 0.52);
      ctx.closePath();
      ctx.fillStyle = primary;
      ctx.fill();
    }
  } else if (cfg.liveryStripe === 'center_band') {
    // Bold horizontal side competition rocker band with checkered tail fade
    const xStart = Math.min(tx(0.06), tx(0.94));
    ctx.fillStyle = primary;
    ctx.fillRect(xStart, h * 0.49, Math.abs(tx(0.94) - tx(0.06)), h * 0.16);
    ctx.fillStyle = secondary;
    ctx.fillRect(xStart, h * 0.45, Math.abs(tx(0.94) - tx(0.06)), h * 0.024);
    ctx.fillStyle = darkEdge;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(xStart, h * 0.65, Math.abs(tx(0.94) - tx(0.06)), h * 0.022);
    ctx.globalAlpha = 1;

    // Checkered rally blocks near rear quarter
    const sq = h * 0.052;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        if ((row + col) % 2 === 0) {
          ctx.fillStyle = darkEdge;
          ctx.globalAlpha = 0.72 - col * 0.18;
          ctx.fillRect(tx(0.82 + col * 0.032) - sq * 0.5, h * 0.495 + row * sq, sq, sq);
        }
      }
    }
    ctx.globalAlpha = 1;
  } else if (cfg.liveryStripe === 'side_slash') {
    // Aggressive sweeping rally speed slashes across doors and bed/quarter
    const drawPoly = (pts: Array<[number, number]>, color: string, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(tx(pts[0][0]), h * pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(tx(pts[i][0]), h * pts[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    };

    // Main sweeping rear spear
    drawPoly([[0.22, 0.70], [0.58, 0.12], [0.98, 0.04], [0.98, 0.28], [0.56, 0.38], [0.34, 0.70]], primary, 0.96);
    // Secondary trailing accent slash
    drawPoly([[0.36, 0.70], [0.60, 0.41], [0.98, 0.32], [0.98, 0.44], [0.63, 0.52], [0.46, 0.70]], secondary, 0.92);
    // Thin sharp lead dart
    drawPoly([[0.12, 0.68], [0.48, 0.12], [0.54, 0.12], [0.17, 0.68]], darkEdge, 0.68);
  } else if (cfg.liveryStripe === 'rally_stripe') {
    // Retro Baja heritage triple stripes curving upward onto rear quarter
    const colors = [primary, adjustHex(primary, 0.80), '#f59e0b'];
    if (primary.toLowerCase() === '#f59e0b') colors[2] = '#ef4444';
    colors.forEach((col, i) => {
      const y0 = 0.28 + i * 0.125;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(tx(0.03), h * (y0 + 0.09));
      ctx.lineTo(tx(0.62), h * (y0 + 0.09));
      ctx.lineTo(tx(0.84), h * (y0 - 0.16));
      ctx.lineTo(tx(0.98), h * (y0 - 0.16));
      ctx.lineTo(tx(0.98), h * (y0 - 0.065));
      ctx.lineTo(tx(0.86), h * (y0 - 0.065));
      ctx.lineTo(tx(0.65), h * (y0 + 0.185));
      ctx.lineTo(tx(0.03), h * (y0 + 0.185));
      ctx.closePath();
      ctx.fill();
    });
  } else if (cfg.liveryStripe === 'two_tone') {
    // Classic two-tone lower half paint band with bright beltline pinstripe
    const xStart = Math.min(tx(0), tx(1));
    ctx.fillStyle = primary;
    ctx.fillRect(xStart, h * 0.50, w, h * 0.50);
    // Bright thin separator stripe above beltline
    ctx.fillStyle = darkEdge;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(xStart, h * 0.455, w, h * 0.028);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#f8fafc';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(xStart, h * 0.49, w, h * 0.012);
    ctx.globalAlpha = 1;
  }

  // 2. Race Number Plate (placed on center front door area — always readable left-to-right!)
  const numCenterT = isShortBody ? 0.48 : 0.44;
  drawNumberPlate(
    ctx,
    tx(numCenterT),
    h * 0.36,
    h * 0.52,
    cfg.numberPlateStyle,
    cfg.raceNumber,
    cfg.numberColor,
    primary
  );

  // 3. Individual Sponsor Stickers (each in its own non-overlapping slot!)
  const has = (id: SponsorStickerId) => cfg.sponsorStickers.includes(id);

  if (has('apex')) {
    drawSponsorSticker(ctx, 'apex', tx(isShortBody ? 0.20 : 0.21), h * 0.34, w * 0.145, h * 0.24);
  }
  if (has('ironwinch')) {
    drawSponsorSticker(ctx, 'ironwinch', tx(isShortBody ? 0.20 : 0.21), h * 0.13, w * 0.14, h * 0.145);
  }
  if (has('mudco')) {
    drawSponsorSticker(ctx, 'mudco', tx(numCenterT), h * 0.67, w * 0.145, h * 0.175);
  }
  if (has('summit')) {
    drawSponsorSticker(ctx, 'summit', tx(isShortBody ? 0.72 : 0.66), h * 0.32, w * 0.125, h * 0.28);
  }
  if (has('terragrip')) {
    drawSponsorSticker(ctx, 'terragrip', tx(isShortBody ? 0.85 : 0.84), h * 0.34, w * 0.165, h * 0.22);
  }
}

/** Paint top-down hood or roof stripe/number canvas. */
function paintHoodCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: LiveryConfig,
  isMega: boolean
): void {
  ctx.clearRect(0, 0, w, h);
  const primary = cfg.stripeColor || '#f8fafc';
  const secondary = adjustHex(primary, 0.74);
  const darkEdge = contrastStroke(primary);

  if (cfg.liveryStripe === 'racing_twin') {
    const gap = isMega ? w * 0.26 : w * 0.055;
    const sw = isMega ? w * 0.11 : w * 0.14;
    // Left stripe
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw, 0, sw, h);
    // Right stripe
    ctx.fillRect(w * 0.5 + gap * 0.5, 0, sw, h);
    // Outer pinstripes
    const pinW = w * 0.018;
    ctx.fillStyle = secondary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw - pinW * 2.1, 0, pinW, h);
    ctx.fillRect(w * 0.5 + gap * 0.5 + sw + pinW * 1.1, 0, pinW, h);
  } else if (cfg.liveryStripe === 'center_band') {
    const bw = isMega ? w * 0.66 : w * 0.42;
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - bw * 0.5, 0, bw, h);
    ctx.fillStyle = darkEdge;
    ctx.globalAlpha = 0.4;
    ctx.fillRect(w * 0.5 - bw * 0.5 + 8, 0, 6, h);
    ctx.fillRect(w * 0.5 + bw * 0.5 - 14, 0, 6, h);
    ctx.globalAlpha = 1;
    // Outer racing pinstripes
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - bw * 0.5 - 22, 0, 10, h);
    ctx.fillRect(w * 0.5 + bw * 0.5 + 12, 0, 10, h);
  } else if (cfg.liveryStripe === 'side_slash') {
    // Angled corner rally flashes on hood edges
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.18);
    ctx.lineTo(w * 0.28, 0);
    ctx.lineTo(w * 0.42, 0);
    ctx.lineTo(0, h * 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, h * 0.18);
    ctx.lineTo(w * 0.72, 0);
    ctx.lineTo(w * 0.58, 0);
    ctx.lineTo(w, h * 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    ctx.lineTo(w * 0.22, h * 0.36);
    ctx.lineTo(w * 0.22, h * 0.48);
    ctx.lineTo(0, h * 0.64);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, h * 0.52);
    ctx.lineTo(w * 0.78, h * 0.36);
    ctx.lineTo(w * 0.78, h * 0.48);
    ctx.lineTo(w, h * 0.64);
    ctx.closePath();
    ctx.fill();
  } else if (cfg.liveryStripe === 'rally_stripe') {
    // Classic heritage triple chevron V-stripes across hood nose
    const colors = [primary, adjustHex(primary, 0.80), '#f59e0b'];
    if (primary.toLowerCase() === '#f59e0b') colors[2] = '#ef4444';
    colors.forEach((col, i) => {
      const y = h * (0.14 + i * 0.14);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(w * 0.04, y + h * 0.14);
      ctx.lineTo(w * 0.5, y);
      ctx.lineTo(w * 0.96, y + h * 0.14);
      ctx.lineTo(w * 0.96, y + h * 0.24);
      ctx.lineTo(w * 0.5, y + h * 0.10);
      ctx.lineTo(w * 0.04, y + h * 0.24);
      ctx.closePath();
      ctx.fill();
    });
  } else if (cfg.liveryStripe === 'two_tone') {
    // Matte blackout / contrast center hood cowl panel
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h);
    ctx.lineTo(w * 0.26, h * 0.05);
    ctx.lineTo(w * 0.74, h * 0.05);
    ctx.lineTo(w * 0.82, h);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = darkEdge;
    ctx.globalAlpha = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Mini hood race number (readable from the front of the truck) — skip center on Mega due to supercharger blower
  if (cfg.numberPlateStyle !== 'none' && !isMega) {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.44);
    ctx.rotate(Math.PI);
    drawNumberPlate(ctx, 0, 0, h * 0.44, cfg.numberPlateStyle, cfg.raceNumber, cfg.numberColor, primary);
    ctx.restore();
  }

  // Front hood edge sponsor sticker if enabled
  if (cfg.sponsorStickers.includes('ironwinch')) {
    ctx.save();
    ctx.translate(w * 0.5, h * 0.14);
    ctx.rotate(Math.PI);
    drawSponsorSticker(ctx, 'ironwinch', 0, 0, w * 0.34, h * 0.16);
    ctx.restore();
  }
}

/** Paint matching roof stripe canvas. */
function paintRoofCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, cfg: LiveryConfig): void {
  ctx.clearRect(0, 0, w, h);
  const primary = cfg.stripeColor || '#f8fafc';
  const secondary = adjustHex(primary, 0.74);

  if (cfg.liveryStripe === 'racing_twin') {
    const gap = w * 0.055;
    const sw = w * 0.14;
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw, 0, sw, h);
    ctx.fillRect(w * 0.5 + gap * 0.5, 0, sw, h);
    ctx.fillStyle = secondary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw - 18, 0, 8, h);
    ctx.fillRect(w * 0.5 + gap * 0.5 + sw + 10, 0, 8, h);
  } else if (cfg.liveryStripe === 'center_band' || cfg.liveryStripe === 'two_tone') {
    const bw = cfg.liveryStripe === 'two_tone' ? w : w * 0.42;
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - bw * 0.5, 0, bw, h);
  } else if (cfg.liveryStripe === 'rally_stripe') {
    const colors = [primary, adjustHex(primary, 0.80), '#f59e0b'];
    if (primary.toLowerCase() === '#f59e0b') colors[2] = '#ef4444';
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(w * (0.34 + i * 0.11), 0, w * 0.09, h);
    });
  } else if (cfg.liveryStripe === 'side_slash') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(w * 0.1, h * 0.85);
    ctx.lineTo(w * 0.45, 0);
    ctx.lineTo(w * 0.65, 0);
    ctx.lineTo(w * 0.30, h * 0.85);
    ctx.closePath();
    ctx.fill();
  }

  // Optional roof number plate for aerial/chase views
  if (cfg.numberPlateStyle !== 'none') {
    drawNumberPlate(ctx, w * 0.5, h * 0.5, Math.min(w, h) * 0.54, cfg.numberPlateStyle, cfg.raceNumber, cfg.numberColor, primary);
  }
}

/** Paint rear tailgate / hatch stripe & Baja Fuel sponsor sticker. */
function paintRearCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: LiveryConfig,
  isRearSpare: boolean
): void {
  ctx.clearRect(0, 0, w, h);
  const primary = cfg.stripeColor || '#f8fafc';
  const secondary = adjustHex(primary, 0.74);

  if (cfg.liveryStripe === 'racing_twin') {
    const gap = w * 0.06;
    const sw = w * 0.15;
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw, 0, sw, h);
    ctx.fillRect(w * 0.5 + gap * 0.5, 0, sw, h);
    ctx.fillStyle = secondary;
    ctx.fillRect(w * 0.5 - gap * 0.5 - sw - 14, 0, 7, h);
    ctx.fillRect(w * 0.5 + gap * 0.5 + sw + 7, 0, 7, h);
  } else if (cfg.liveryStripe === 'center_band') {
    ctx.fillStyle = primary;
    ctx.fillRect(w * 0.28, 0, w * 0.44, h);
  } else if (cfg.liveryStripe === 'two_tone') {
    ctx.fillStyle = primary;
    ctx.fillRect(0, h * 0.52, w, h * 0.48);
  } else if (cfg.liveryStripe === 'rally_stripe') {
    const colors = [primary, adjustHex(primary, 0.80), '#f59e0b'];
    if (primary.toLowerCase() === '#f59e0b') colors[2] = '#ef4444';
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, h * (0.14 + i * 0.2), w, h * 0.14);
    });
  } else if (cfg.liveryStripe === 'side_slash') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w * 0.55, h * 0.08);
    ctx.lineTo(w * 0.85, h * 0.08);
    ctx.lineTo(w * 0.30, h * 0.72);
    ctx.closePath();
    ctx.fill();
  }

  if (cfg.sponsorStickers.includes('baja')) {
    const bx = isRearSpare ? w * 0.76 : w * 0.26;
    drawSponsorSticker(ctx, 'baja', bx, h * 0.46, w * 0.34, h * 0.44);
  }
  if (!isRearSpare && cfg.numberPlateStyle !== 'none') {
    drawNumberPlate(ctx, w * 0.74, h * 0.46, h * 0.62, cfg.numberPlateStyle, cfg.raceNumber, cfg.numberColor, primary);
  }
}

export function createLiveryLayer(
  bodyGroup: THREE.Group,
  dims: LiveryBodyDims,
  track: <T extends { dispose: () => void }>(item: T) => T
): LiveryLayer {
  const { frontNose, rearTail, bodyWidth, isShort, isMega, isTrophy, isVan, isThar, isScorpio, isJeep, isRearSpare } = dims;
  const bodyLen = rearTail - frontNose;
  const bodyZMid = (frontNose + rearTail) * 0.5;
  const isShortBody = isShort || isThar;

  const makeDecalMat = (map: THREE.CanvasTexture) =>
    track(
      new THREE.MeshPhysicalMaterial({
        map,
        transparent: true,
        alphaTest: 0.02,
        roughness: 0.34,
        metalness: 0.12,
        clearcoat: 0.82,
        clearcoatRoughness: 0.16,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );

  // Side canvases (Left: front=u0, rear=u1; Right: rear=u0, front=u1)
  const [leftCanvas, leftCtx] = makeCanvas(1024, 256);
  const [rightCanvas, rightCtx] = makeCanvas(1024, 256);
  const leftTex = track(makeTex(leftCanvas));
  const rightTex = track(makeTex(rightCanvas));
  const leftMat = makeDecalMat(leftTex);
  const rightMat = makeDecalMat(rightTex);

  const sideLen = bodyLen - 0.18;
  const sideH = 0.54;
  const sideY = 0.205;
  // Flush just outside lower extruded bevel/crease (0.105) and inside mudSkirt (0.110)
  const sideX = bodyWidth * 0.5 + 0.107;
  const sideGeo = track(new THREE.PlaneGeometry(sideLen, sideH));

  const leftDecal = new THREE.Mesh(sideGeo, leftMat);
  leftDecal.position.set(-sideX, sideY, bodyZMid);
  leftDecal.rotation.y = -Math.PI / 2;
  leftDecal.renderOrder = 2;

  const rightDecal = new THREE.Mesh(sideGeo, rightMat);
  rightDecal.position.set(sideX, sideY, bodyZMid);
  rightDecal.rotation.y = Math.PI / 2;
  rightDecal.renderOrder = 2;

  // Hood canvas
  const [hoodCanvas, hoodCtx] = makeCanvas(512, 512);
  const hoodTex = track(makeTex(hoodCanvas));
  const hoodMat = makeDecalMat(hoodTex);
  const hoodZRear = -0.84;
  const hoodZFront = frontNose + 0.14;
  const hoodLen = Math.max(0.75, Math.abs(hoodZRear - hoodZFront));
  const hoodYRear = 0.542;
  const hoodYFront = isTrophy ? 0.448 : isScorpio ? 0.514 : 0.494;
  const hoodSlope = Math.atan2(hoodYRear - hoodYFront, hoodLen);
  const hoodGeo = track(new THREE.PlaneGeometry(bodyWidth * 0.94, hoodLen));
  hoodGeo.rotateX(-Math.PI / 2);
  const hoodDecal = new THREE.Mesh(hoodGeo, hoodMat);
  hoodDecal.position.set(0, (hoodYRear + hoodYFront) * 0.5, (hoodZRear + hoodZFront) * 0.5);
  hoodDecal.rotation.x = -hoodSlope;
  hoodDecal.renderOrder = 2;

  // Roof canvas (skipped for open rollcage Ridge Crawler)
  const [roofCanvas, roofCtx] = makeCanvas(512, 512);
  const roofTex = track(makeTex(roofCanvas));
  const roofMat = makeDecalMat(roofTex);
  const roofMeshes: THREE.Mesh[] = [];

  if (!isShort) {
    if (isScorpio) {
      // Front flat roof section + rear raised stepped roof section
      const frontRoofGeo = track(new THREE.PlaneGeometry(bodyWidth * 0.86, 0.92));
      frontRoofGeo.rotateX(-Math.PI / 2);
      const fr = new THREE.Mesh(frontRoofGeo, roofMat);
      fr.position.set(0, 1.416, -0.35);
      fr.renderOrder = 2;
      const rearRoofGeo = track(new THREE.PlaneGeometry(bodyWidth * 0.78, 1.66));
      rearRoofGeo.rotateX(-Math.PI / 2);
      const rr = new THREE.Mesh(rearRoofGeo, roofMat);
      rr.position.set(0, 1.476, 1.05);
      rr.renderOrder = 2;
      roofMeshes.push(fr, rr);
    } else if (isVan) {
      const cabRoofGeo = track(new THREE.PlaneGeometry(bodyWidth * 0.86, 1.38));
      cabRoofGeo.rotateX(-Math.PI / 2);
      const cr = new THREE.Mesh(cabRoofGeo, roofMat);
      cr.position.set(0, 1.356, -0.25);
      cr.renderOrder = 2;
      roofMeshes.push(cr);
    } else {
      const rLen = isThar ? 2.16 : isJeep ? 2.38 : 1.62;
      const rY = isThar ? 1.374 : isJeep ? 1.326 : 1.307;
      const rZ = isThar ? 0.44 : isJeep ? 0.52 : -0.02;
      const rW = bodyWidth * (isThar || isJeep ? 0.86 : 0.84);
      const rGeo = track(new THREE.PlaneGeometry(rW, rLen));
      rGeo.rotateX(-Math.PI / 2);
      const rm = new THREE.Mesh(rGeo, roofMat);
      rm.position.set(0, rY, rZ);
      rm.renderOrder = 2;
      roofMeshes.push(rm);
    }
  }

  // Rear tailgate / hatch canvas
  const [rearCanvas, rearCtx] = makeCanvas(512, 256);
  const rearTex = track(makeTex(rearCanvas));
  const rearMat = makeDecalMat(rearTex);
  const rearGeo = track(new THREE.PlaneGeometry(bodyWidth * 0.72, 0.42));
  const rearDecal = new THREE.Mesh(rearGeo, rearMat);
  rearDecal.position.set(0, 0.22, rearTail + 0.092);
  rearDecal.renderOrder = 2;

  const group = new THREE.Group();
  group.add(leftDecal, rightDecal, hoodDecal, rearDecal, ...roofMeshes);
  bodyGroup.add(group);

  const allMats = [leftMat, rightMat, hoodMat, roofMat, rearMat];

  const update = (cfg: LiveryConfig): void => {
    const active =
      cfg.liveryStripe !== 'none' ||
      cfg.numberPlateStyle !== 'none' ||
      cfg.sponsorStickers.length > 0;
    group.visible = active;
    if (!active) return;

    paintSideCanvas(leftCtx, leftCanvas.width, leftCanvas.height, cfg, true, isShortBody);
    paintSideCanvas(rightCtx, rightCanvas.width, rightCanvas.height, cfg, false, isShortBody);
    paintHoodCanvas(hoodCtx, hoodCanvas.width, hoodCanvas.height, cfg, isMega);
    paintRearCanvas(rearCtx, rearCanvas.width, rearCanvas.height, cfg, isRearSpare);
    if (roofMeshes.length > 0) {
      paintRoofCanvas(roofCtx, roofCanvas.width, roofCanvas.height, cfg);
      roofTex.needsUpdate = true;
    }

    leftTex.needsUpdate = true;
    rightTex.needsUpdate = true;
    hoodTex.needsUpdate = true;
    rearTex.needsUpdate = true;
  };

  const setMudCoverage = (c: number): void => {
    const rough = 0.34 + c * 0.56;
    const coat = Math.max(0.06, 0.82 - c * 0.72);
    for (let i = 0; i < allMats.length; i++) {
      allMats[i].roughness = rough;
      allMats[i].clearcoat = coat;
    }
  };

  return { update, setMudCoverage };
}
