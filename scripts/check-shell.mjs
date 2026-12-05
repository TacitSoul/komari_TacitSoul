import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Run after `vite build`: check the HTML the browser receives, not hand-written import declarations.
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const tags = [...html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*>/g)].map(m => m[0]);
assert(!tags.some(tag => /chunk-(?:charts|MetricCharts)-[\w-]+\.js/.test(tag)), 'the initial dashboard still eagerly preloads the charting library');
assert.equal([...html.matchAll(/<link\b[^>]*\brel="manifest"[^>]*>/g)].length, 1, 'serve one PWA manifest link');
console.log('Production shell: chart library is lazy; one web manifest.');
