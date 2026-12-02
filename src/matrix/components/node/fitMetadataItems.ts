/** Keep even a one-pixel clipped price available in the full metadata view. */
export function isMetadataPriceClipped(scrollWidth: number, clientWidth: number): boolean {
  return scrollWidth > clientWidth;
}

/** Choose the metadata chips that fit in one row. The renewal price has already
 * claimed its own space. A chip is either fully visible or counted in +N. */
export function fitMetadataItems(
  available: number,
  widths: readonly number[],
  moreWidth: number,
  gap: number,
  reserveMore = false,
): number[] {
  if (!(available > 0) || !(moreWidth > 0)) return [];
  const size = widths.map(width => Number.isFinite(width) && width > 0 ? width : Infinity);
  const spacing = Math.max(0, gap);
  const complete = size.reduce((sum, width) => sum + width, 0) + Math.max(0, size.length - 1) * spacing;
  if (!reserveMore && complete <= available) return size.map((_, index) => index);
  const visible: number[] = [];
  let used = moreWidth;
  for (let i = 0; i < size.length; i++) {
    const next = used + spacing + size[i];
    if (next <= available) {
      visible.push(i);
      used = next;
    }
  }
  return visible;
}
