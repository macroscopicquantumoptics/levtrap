/** Which ends of a row scrolled sideways have more past them (#103). */
export interface Edges {
  start: boolean;
  end: boolean;
}

/** More to scroll on each side, from the row's scroll position and sizes (1 px of slack for rounding). */
export function edgesOf(scrollLeft: number, clientWidth: number, scrollWidth: number): Edges {
  return { start: scrollLeft > 1, end: scrollLeft + clientWidth < scrollWidth - 1 };
}

/**
 * Where to scroll a row so an item in it shows whole, clear of the fades
 * (`pad` at each side), or null when it already does (#221). `itemLeft` is
 * from the row's start, not from what shows.
 */
export function scrollToShow(scrollLeft: number, clientWidth: number, scrollWidth: number, itemLeft: number, itemWidth: number, pad: number): number | null {
  const most = Math.max(0, scrollWidth - clientWidth);
  let to: number | null = null;
  if (itemLeft - pad < scrollLeft) to = itemLeft - pad;
  else if (itemLeft + itemWidth + pad > scrollLeft + clientWidth) to = itemLeft + itemWidth + pad - clientWidth;
  if (to === null) return null;
  to = Math.max(0, Math.min(to, most));
  return Math.abs(to - scrollLeft) < 1 ? null : to;
}
