import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

function ruleColor(css: string, selector: string) {
  const body = css.split(`\n${selector} {`)[1]?.split('}')[0];
  return body?.match(/(?:^|;)\s*color:\s*([^;]+);/)?.[1].trim();
}

describe('globe readable ink', () => {
  it('uses light ink on the muted count only for unknown markers in the light theme', () => {
    const css = read('./dot-globe.css');
    expect(ruleColor(css, '.dot-marker-count')).toBe('#06121a');
    expect(ruleColor(css, 'html[data-appearance="light"] .dot-marker.status-unknown .dot-marker-count')).toBe('var(--background)');
  });
});

describe('globe flags', () => {
  it('keeps the full flag image at its natural aspect ratio in Island', () => {
    const css = read('./dot-globe.css');
    const flag = css.split('\n.dot-marker img {')[1].split('}')[0];
    expect(flag).toContain('width: 100%;');
    expect(flag).toContain('height: auto;');
    expect(flag).not.toMatch(/border-radius|object-fit:\s*cover/);
    expect(css).not.toMatch(/\[data-theme="island"\]\s+\.dot-marker(?:\s+img|:not\(\.is-lite\))?\s*\{/);
  });
});
