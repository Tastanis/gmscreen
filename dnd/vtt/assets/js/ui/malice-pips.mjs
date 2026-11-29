// The Malice bar: ten spots and no more (Brandon, November 28, 2026: "it'll have 10 spots only, and it'll fill up with
// the little purple dots, just like normal. But when it gets to 10 ... it'll continue to fill up a second time with
// each dot becoming a different color. So it doesn't stretch across the entire screen.").
//
// Each spot says how many times it has been filled: 0 is empty, 1 is the purple dot, 2 the next colour laid over it
// from the left, and so on. Malice 7 is seven 1s and three 0s; Malice 13 is three 2s and seven 1s; Malice 20 is ten 2s.

export const MALICE_SPOTS = 10;
/** The colours there are before they come round again (board.css .vtt-malice__pip[data-fill]). */
export const MALICE_COLOURS = 5;

export function malicePipFills(count, spots = MALICE_SPOTS) {
  const total = Math.max(0, Math.trunc(Number(count) || 0));
  const size = Math.max(1, Math.trunc(Number(spots) || MALICE_SPOTS));
  return Array.from({ length: size }, (_, index) => (total > index ? Math.floor((total - index - 1) / size) + 1 : 0));
}

/** Which of the colours a fill is drawn in: 1 to MALICE_COLOURS, round again after the last (0 stays empty). */
export function malicePipColour(fill) {
  const times = Math.max(0, Math.trunc(Number(fill) || 0));
  return times ? ((times - 1) % MALICE_COLOURS) + 1 : 0;
}
