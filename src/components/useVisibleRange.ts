import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Which of `count` fixed-height rows are on screen, plus `overscan` rows on each side, so only those need rendering.
 * `listRef` is the element where the rows start; it scrolls with its nearest scrolling ancestor, or the window.
 * The caller keeps the page as tall as all the rows (e.g. with spacers), so the scrollbar is right.
 */
export function useVisibleRange(listRef: RefObject<HTMLElement | null>, count: number, rowHeight: number, overscan = 20) {
  const [range, setRange] = useState({ start: 0, end: 0 });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const update = () => {
      const scroller = scrollParent(list); // looked up each time: a resize can make another element the one that scrolls
      const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const top = list.getBoundingClientRect().top;
      const start = Math.min(count, Math.max(0, Math.floor((view.top - top) / rowHeight) - overscan));
      const end = Math.min(count, Math.max(start, Math.ceil((view.bottom - top) / rowHeight) + overscan));
      setRange((r) => (r.start === start && r.end === end ? r : { start, end }));
    };
    update();
    // scroll events don't bubble, but they can be caught on the way down: this sees any element scrolling
    document.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    return () => {
      document.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
    };
  }, [listRef, count, rowHeight, overscan]);

  return range;
}

/**
 * The nearest ancestor that scrolls vertically. An element with only `overflow-x: auto` (e.g. `.table-wrap`) also
 * computes `overflow-y: auto` but never scrolls up and down, so it's skipped by checking that its content is taller.
 */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
