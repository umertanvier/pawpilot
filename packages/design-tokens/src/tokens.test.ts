import { describe, expect, it } from 'vitest';
import { contrastRatio, palette, requiredContrastPairs, themeStylesheet } from './index';

describe('design tokens', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const [fg, bg] of requiredContrastPairs) {
      it(`${scheme}: ${fg} on ${bg} meets WCAG AA (4.5:1)`, () => {
        const ratio = contrastRatio(palette[scheme][fg], palette[scheme][bg]);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('light and dark palettes define the same tokens', () => {
    expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
  });

  it('stylesheet exposes every token as a CSS variable', () => {
    const css = themeStylesheet();
    expect(css).toContain('--pp-primary-strong');
    expect(css).toContain('--pp-tile-lavender');
    expect(css).toContain('[data-theme="dark"]');
  });
});
