import type { BrandTheme } from '../domain/types';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const DEFAULT_THEME: BrandTheme = {
  primary: '#153C35',
  primaryDark: '#102F2A',
  accent: '#D6E8DD',
  surface: '#F6F3EC',
  ink: '#252825',
  source: 'default',
};

/**
 * Update 2 uses a single fixed palette for every café. Light/dark appearance is
 * a user preference handled by CSS variables, not by changing brand colours.
 */
export const FIXED_THEME: BrandTheme = { ...DEFAULT_THEME, source: 'default' };

const clamp = (value: number, min = 0, max = 255) => Math.min(max, Math.max(min, Math.round(value)));

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 21, g: 60, b: 53 };
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((value) => clamp(value).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function hexToRgbTriplet(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `${r} ${g} ${b}`;
}

export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const channels = [r, g, b].map((value) => {
    const scaled = value / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function mix(a: string, b: string, weightOfB: number): string {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  const t = clamp(weightOfB * 100, 0, 100) / 100;
  return rgbToHex({
    r: first.r + (second.r - first.r) * t,
    g: first.g + (second.g - first.g) * t,
    b: first.b + (second.b - first.b) * t,
  });
}

export function darken(hex: string, amount: number): string {
  return mix(hex, '#000000', amount);
}

function saturation({ r, g, b }: Rgb): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function distance(a: string, b: string): number {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  return Math.sqrt((first.r - second.r) ** 2 + (first.g - second.g) ** 2 + (first.b - second.b) ** 2);
}

export function ensureContrast(color: string, background = '#FFFFFF', minimum = 4.5): string {
  let candidate = color;
  for (let step = 0; step < 20 && contrastRatio(candidate, background) < minimum; step += 1) {
    candidate = darken(candidate, 0.06);
  }
  return contrastRatio(candidate, background) >= minimum ? candidate : '#1B1B1B';
}

/**
 * Deterministic logo palette extraction. It runs entirely in the browser on a
 * downscaled canvas; no image is sent to an external service.
 */
export function extractPaletteFromPixels(data: Uint8ClampedArray, sampleStep = 4): string[] {
  const buckets = new Map<string, { count: number; r: number; g: number; b: number; saturation: number }>();

  for (let index = 0; index < data.length; index += 4 * sampleStep) {
    const alpha = data[index + 3];
    if (alpha < 200) continue;
    const rgb = { r: data[index], g: data[index + 1], b: data[index + 2] };
    const lightness = luminance(rgbToHex(rgb));
    if (lightness > 0.94 || lightness < 0.035) continue;
    if (saturation(rgb) < 0.12) continue;

    const quantize = (value: number) => Math.min(255, Math.round(value / 32) * 32);
    const key = `${quantize(rgb.r)}-${quantize(rgb.g)}-${quantize(rgb.b)}`;
    const entry = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0, saturation: 0 };
    entry.count += 1;
    entry.r += rgb.r;
    entry.g += rgb.g;
    entry.b += rgb.b;
    entry.saturation += saturation(rgb);
    buckets.set(key, entry);
  }

  const ranked = [...buckets.values()]
    .map((entry) => ({
      color: rgbToHex({ r: entry.r / entry.count, g: entry.g / entry.count, b: entry.b / entry.count }),
      score: entry.count * (0.35 + entry.saturation / entry.count),
    }))
    .sort((a, b) => b.score - a.score);

  const picked: string[] = [];
  for (const entry of ranked) {
    if (picked.every((color) => distance(color, entry.color) > 55)) picked.push(entry.color);
    if (picked.length === 6) break;
  }
  return picked;
}

export function themeFromPalette(palette: string[], source: BrandTheme['source'] = 'logo'): BrandTheme {
  const seed = palette[0] ?? DEFAULT_THEME.primary;
  const secondary = palette.find((color) => distance(color, seed) > 55) ?? palette[1] ?? seed;
  const primary = ensureContrast(seed, '#FFFFFF', 4.5);
  const surface = mix(secondary, '#FFFFFF', 0.93);
  const ink = ensureContrast(mix(primary, '#252825', 0.72), surface, 7);

  return {
    primary,
    primaryDark: ensureContrast(darken(primary, 0.2), '#FFFFFF', 4.5),
    accent: mix(secondary, '#FFFFFF', 0.58),
    surface: luminance(surface) > 0.88 ? surface : '#F6F3EC',
    ink,
    source,
  };
}

export function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function isValidTheme(value: unknown): value is BrandTheme {
  if (!value || typeof value !== 'object') return false;
  const theme = value as Record<string, unknown>;
  return (
    ['primary', 'primaryDark', 'accent', 'surface', 'ink'].every((key) => isValidHex(theme[key])) &&
    ['default', 'logo', 'manual'].includes(String(theme.source))
  );
}
