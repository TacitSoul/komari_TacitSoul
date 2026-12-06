import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Static guards for the rc.4 accessibility audit. The rendered checks live in
// the browser QA suite; these keep the specific regressions from coming back.
const url = (path: string) => new URL(path, import.meta.url);
const read = (path: string) => readFileSync(url(path), 'utf8');
const walk = (dir: string): string[] => readdirSync(url(dir)).flatMap((name: string) => {
  const rel = `${dir}${name}`;
  return statSync(url(rel)).isDirectory() ? walk(`${rel}/`) : rel.endsWith('.tsx') && !rel.includes('.test.') ? [rel] : [];
});

describe('a11y audit guards', () => {
  it('never puts aria-label on a span that has no role', () => {
    const offenders = walk('./').flatMap(file =>
      [...read(file).matchAll(/<span\b[^>]*>/g)]
        .map(m => m[0])
        .filter(tag => /\saria-label=/.test(tag) && !/\srole=/.test(tag))
        .map(tag => `${file}: ${tag.slice(0, 80)}`));
    expect(offenders).toEqual([]);
  });

  it('keeps offline snapshot text at full muted ink', () => {
    expect(read('components/OfflineNodeState.tsx')).not.toMatch(/text-muted-foreground\/\d+/);
    expect(read('components/cards/tacit-card.css')).not.toMatch(/\.mcard\.is-offline \.mcard-body \{\s*[^}]*opacity: 0\.[0-7]\d*;/);
  });

  it('gives the dashboard a page heading and the probe table a named expand column', () => {
    expect(read('App.tsx')).toMatch(/<h1 className="sr-only">\{siteName\}<\/h1><Dashboard \/>/);
    expect(read('components/NodeNetwork.tsx')).toMatch(/<th className="w-8[^"]*"><span className="sr-only">\{t\('chart\.expandColumn'\)\}<\/span><\/th>/);
  });

  it('does not turn a grid card into an article link or a duplicate landmark', () => {
    const card = read('components/cards/TacitNodeCard.tsx');
    expect(card).not.toMatch(/<article\b/);
    expect(read('components/cards/PingSummary.tsx')).not.toMatch(/<section className="mcard-ping-panel is-speed"/);
  });

  it('moves the feed scanline by transform and drops the steady label colour pulse', () => {
    const css = read('index.css');
    expect(css).not.toMatch(/@keyframes globe-feed-scanline \{[^}]*background-position/);
    expect(css).toMatch(/@keyframes globe-feed-scanline \{\s*from \{ transform: translateX/);
    expect(css).not.toMatch(/animation: globe-feed-label-pulse 3\.2s/);
  });
});
