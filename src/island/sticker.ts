import { parseTagLabels } from '@/lib/parseTags';

const choices = ['cottage', 'boat', 'tent', 'mill', 'hill', 'grove'] as const;
export type Sticker = typeof choices[number];

/** Node tags may select one of the bundled symbols, never a path, URL or raw markup. */
export function chooseSticker(uuid: string, tags?: string): Sticker {
  for (const label of parseTagLabels(tags)) {
    const lower = label.toLowerCase();
    const match = choices.find(key => lower === `island:${key}`);
    if (match) return match;
  }
  // Keep the same illustration through reorders, filtering and telemetry updates.
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) hash = (Math.imul(hash, 31) + uuid.charCodeAt(i)) >>> 0;
  return choices[hash % choices.length];
}

/** Preserve all ordinary labels. Only the control tag actually represented by the sticker is consumed. */
export function visibleStickerTags<T extends { label: string }>(tags: T[], sticker: Sticker | null): T[] {
  if (!sticker) return tags;
  const control = `island:${sticker}`;
  return tags.filter(tag => tag.label.toLowerCase() !== control);
}
