import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

function ruleColor(css: string, selector: string) {
  const body = css.split(`\n${selector} {`)[1]?.split('}')[0];
  return body?.match(/(?:^|;)\s*color:\s*([^;]+);/)?.[1].trim();
}

describe('globe readable ink', () => {
  it('uses the readable direction tokens rather than chart fill colors for fleet rate arrows', () => {
    const css = read('../fleet/fleet-panel.css');
    expect(ruleColor(css, '.fleet-rate-arrow.is-up')).toBe('var(--ts-readable-up)');
    expect(ruleColor(css, '.fleet-rate-arrow.is-down')).toBe('var(--ts-readable-down)');
  });

  it('uses light ink on the muted count only for unknown markers in the light theme', () => {
    const css = read('./dot-globe.css');
    expect(ruleColor(css, '.dot-marker-count')).toBe('#06121a');
    expect(ruleColor(css, 'html[data-appearance="light"] .dot-marker.status-unknown .dot-marker-count')).toBe('var(--background)');
  });
});
