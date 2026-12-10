/**
 * QR scannability guard.
 *
 * Brand colours come from tenant settings, so a pale or malformed value could
 * produce a code that cameras fail to read. Codes are always dark-on-white, so
 * we require a valid hex value with enough contrast against white and fall back
 * to a near-black otherwise.
 */
export const SAFE_QR_DARK = '#111827';

const HEX = /^#([0-9a-f]{6})$/i;

function channelToLinear(value: number): number {
  const srgb = value / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const match = HEX.exec(hex.trim());
  if (!match) return 1;
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** Contrast ratio of a colour against pure white (WCAG formula). */
export function contrastWithWhite(hex: string): number {
  const luminance = relativeLuminance(hex);
  return (1.05) / (luminance + 0.05);
}

/**
 * Returns a scannable dark colour for a QR module. Minimum 3:1 against white is
 * sufficient for large, high-error-correction graphics while still allowing
 * brand colours like emerald or berry.
 */
export function safeQrDark(value: unknown): string {
  if (typeof value !== 'string' || !HEX.test(value.trim())) return SAFE_QR_DARK;
  const candidate = value.trim();
  return contrastWithWhite(candidate) >= 3 ? candidate.toUpperCase() : SAFE_QR_DARK;
}
