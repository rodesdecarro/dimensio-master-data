import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Which of `count` fixed-height rows are on screen, plus `overscan` rows on each side, so only those need rendering.
 * `listRef` is the element that holds all the rows (as tall as all of them); it scrolls with its nearest scrollable
 * ancestor, or the window.
 */
export function useVisibleRange(listRef: RefObject<HTMLElement | null>, count: number, rowHeight: number, overscan = 20) {
  const [range, setRange] = useState({ start: 0, end: 0 });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const scroller = scrollParent(list);
    const update = () => {
      const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const top = list.getBoundingClientRect().top;
      const start = Math.min(count, Math.max(0, Math.floor((view.top - top) / rowHeight) - overscan));
      const end = Math.min(count, Math.max(start, Math.ceil((view.bottom - top) / rowHeight) + overscan));
      setRange((r) => (r.start === start && r.end === end ? r : { start, end }));
    };
    update();
    const target = scroller ?? window;
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [listRef, count, rowHeight, overscan]);

  return range;
}

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === 'auto' || overflowY === 'scroll') return p;
  }
  return null;
}
