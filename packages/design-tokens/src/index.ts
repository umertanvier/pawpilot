/**
 * PawPilot design tokens — the single source of truth for colors, type, spacing,
 * radius and shadows on web and mobile. (ARCHITECTURE.md §9)
 *
 * Visual direction: warm cream backgrounds, caramel primary, soft pastel tiles,
 * generous rounded corners (inspired by the owner's reference mockup).
 */

export const palette = {
  light: {
    bg: '#FBF7F2',
    surface: '#FFFFFF',
    surfaceMuted: '#F4EDE4',
    primary: '#9E6236',
    primaryStrong: '#8A5428',
    onPrimary: '#FFFFFF',
    text: '#2B2118',
    textMuted: '#6E6257',
    border: '#E8DED2',
    focus: '#2D6CB5',
    tileMint: '#E6F4EE',
    tileSky: '#E7F0FB',
    tilePeach: '#FCEEDD',
    tileLavender: '#EEEAFB',
    success: '#2A7453',
    successBg: '#E6F4EE',
    warning: '#8F5500',
    warningBg: '#FCEEDD',
    danger: '#B3261E',
    dangerBg: '#FBE9E7',
    info: '#2D6CB5',
    infoBg: '#E7F0FB',
    // Money charts (validated for color-vision deficiency against the surface): paid vs estimated.
    chartPaid: '#0089A6',
    chartEstimated: '#B8601C',
    chartGrid: '#EEE6DC',
  },
  dark: {
    bg: '#1A1612',
    surface: '#24201B',
    surfaceMuted: '#2E2822',
    primary: '#D39A6A',
    primaryStrong: '#E4B48A',
    onPrimary: '#1A1612',
    text: '#F5EEE6',
    textMuted: '#B9AC9F',
    border: '#3A332C',
    focus: '#7FB1EE',
    tileMint: '#1F3329',
    tileSky: '#1E2A3A',
    tilePeach: '#3A2C1E',
    tileLavender: '#2B2740',
    success: '#5FC79A',
    successBg: '#1F3329',
    warning: '#F2B45A',
    warningBg: '#3A2C1E',
    danger: '#F2867E',
    dangerBg: '#3D211F',
    info: '#7FB1EE',
    infoBg: '#1E2A3A',
    chartPaid: '#1FAAB6',
    chartEstimated: '#D9843E',
    chartGrid: '#3A332C',
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ColorToken = keyof (typeof palette)['light'];

export const fontFamily = {
  /** Loaded with next/font on web and expo-font on mobile. */
  sans: 'Plus Jakarta Sans',
  fallback: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

/** [fontSize, lineHeight] in px. */
export const typeScale = {
  display: [32, 40],
  h1: [26, 34],
  h2: [21, 28],
  h3: [18, 24],
  body: [16, 24],
  bodySm: [14, 20],
  caption: [12, 16],
} as const;

export const fontWeight = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const;

export const spacing = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const;

export const gutter = { mobile: 16, tablet: 24, desktop: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

export const shadow = {
  card: '0 1px 2px rgba(43,33,24,0.04), 0 4px 16px rgba(43,33,24,0.06)',
  raised: '0 8px 32px rgba(43,33,24,0.14)',
} as const;

/** Minimum touch target (iOS HIG 44pt, Material 48dp → we use 48 on Android). */
export const minTouchTarget = { ios: 44, android: 48, web: 44 } as const;

/** Text/background pairs that must meet WCAG AA (4.5:1 normal text). */
export const requiredContrastPairs: ReadonlyArray<[ColorToken, ColorToken]> = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'surfaceMuted'],
  ['textMuted', 'bg'],
  ['textMuted', 'surface'],
  ['onPrimary', 'primary'],
  ['primaryStrong', 'bg'],
  ['primaryStrong', 'surface'],
  ['success', 'successBg'],
  ['warning', 'warningBg'],
  ['danger', 'dangerBg'],
  ['info', 'infoBg'],
  ['danger', 'surface'],
];

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) throw new Error(`Invalid hex color: ${hex}`);
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** CSS custom properties (`--pp-*`) for one color scheme. Used by the website. */
export function cssVariables(scheme: ColorScheme): string {
  return Object.entries(palette[scheme])
    .map(([k, v]) => `--pp-${kebab(k)}: ${v};`)
    .join(' ');
}

/** Full stylesheet: light by default, dark via prefers-color-scheme or [data-theme]. */
export function themeStylesheet(): string {
  return [
    `:root { ${cssVariables('light')} color-scheme: light; }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${cssVariables('dark')} color-scheme: dark; } }`,
    `:root[data-theme="dark"] { ${cssVariables('dark')} color-scheme: dark; }`,
  ].join('\n');
}
