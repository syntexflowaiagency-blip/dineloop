import type { BrandTheme, BusinessType, ThemePresetId } from '@/lib/domain/types';

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  description: string;
  /** Business types this preset is designed for; the first match is the setup default. */
  businessTypes: BusinessType[];
  theme: BrandTheme;
  swatches: [string, string, string];
}

/**
 * Brand presets consumed by CSS (`html[data-brand]`) for the interface and by
 * `restaurant.theme` for tenant-scoped QR / gateway branding. Values must stay
 * in sync with the matching `data-brand` blocks in `app/globals.css`.
 */
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'neutral',
    label: 'DineLoop Neutral',
    description: 'A calm slate identity for the platform default.',
    businessTypes: ['restaurant', 'cafe', 'bakery'],
    swatches: ['#1F2937', '#E2E8F0', '#F8FAFC'],
    theme: {
      primary: '#1F2937',
      primaryDark: '#0F172A',
      accent: '#E2E8F0',
      surface: '#F8FAFC',
      ink: '#0F172A',
      source: 'default',
    },
  },
  {
    id: 'restaurant',
    label: 'Restaurant Emerald',
    description: 'Deep green with fresh mint accents for full-service dining.',
    businessTypes: ['restaurant'],
    swatches: ['#065F46', '#D1FAE5', '#F7FBF8'],
    theme: {
      primary: '#065F46',
      primaryDark: '#064E3B',
      accent: '#D1FAE5',
      surface: '#F7FBF8',
      ink: '#0F2A20',
      source: 'default',
    },
  },
  {
    id: 'cafe',
    label: 'Café Espresso',
    description: 'Warm terracotta and cream for coffee bars and casual cafés.',
    businessTypes: ['cafe'],
    swatches: ['#7C2D12', '#F5E6D3', '#FBF7F1'],
    theme: {
      primary: '#7C2D12',
      primaryDark: '#431407',
      accent: '#F5E6D3',
      surface: '#FBF7F1',
      ink: '#292524',
      source: 'default',
    },
  },
  {
    id: 'bakery',
    label: 'Bakery Berry',
    description: 'Soft berry tones for bakeries and dessert counters.',
    businessTypes: ['bakery'],
    swatches: ['#9D174D', '#FCE7F3', '#FFF7FB'],
    theme: {
      primary: '#9D174D',
      primaryDark: '#831843',
      accent: '#FCE7F3',
      surface: '#FFF7FB',
      ink: '#3F1D2B',
      source: 'default',
    },
  },
];

export const DEFAULT_THEME_PRESET: ThemePresetId = 'neutral';

const presetById = new Map(THEME_PRESETS.map((preset) => [preset.id, preset]));

export function isThemePresetId(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && presetById.has(value as ThemePresetId);
}

export function presetForBusinessType(type: BusinessType): ThemePresetId {
  return THEME_PRESETS.find((preset) => preset.businessTypes[0] === type)?.id ?? DEFAULT_THEME_PRESET;
}

export function themeForPreset(id: ThemePresetId): BrandTheme {
  const preset = presetById.get(id) ?? presetById.get(DEFAULT_THEME_PRESET);
  return { ...(preset?.theme ?? THEME_PRESETS[0].theme) };
}

export function themePreset(id: ThemePresetId): ThemePreset {
  return presetById.get(id) ?? THEME_PRESETS[0];
}
