import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Rich } from '../domain/templateLang';
import { RichText } from './RichText';

export interface SearchOption {
  id: string;
  /** plain text: shown in the input and matched against what the user types */
  label: string;
  /** formatted label for the list (defaults to `label`) */
  rich?: Rich;
  /** indentation level, e.g. for tree pickers */
  depth?: number;
}

interface Props {
  id?: string;
  options: SearchOption[];
  value: string | null;
  onChange(id: string | null): void;
  disabled?: boolean;
  invalid?: boolean;
  /** shown when nothing is selected; with `clearable`, × goes back to it */
  placeholder?: string;
  clearable?: boolean;
  /** option ids that can't be chosen (hidden from the list) */
  exclude?: Set<string>;
  'aria-label'?: string;
}

/**
 * Searchable dropdown: focus or type to filter (case-insensitive "contains"), ↑/↓ to move, Enter to pick, Esc to close.
 * Used for reference fields and the hierarchy pickers.
 */
const MAX_LIST_HEIGHT = 240;
/** space kept between the list and the window edge */
const GAP = 8;

export function SearchSelect({ id, options, value, onChange, disabled, invalid, placeholder, clearable, exclude, ...rest }: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = options.filter((o) => !exclude?.has(o.id) && (!q || o.label.toLowerCase().includes(q)));
  const selected = options.find((o) => o.id === value);

  // keep the highlighted option in view while moving with the keyboard
  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  // The list is `position: fixed` so a scrolling container (e.g. a dialog body) can't cut it off.
  // Place it under the input, or above when there's more room there; follow the input on scroll/resize.
  // Its width comes from CSS via --combo-width (the input's width): a list may be wider (Hierarchy pickers), and is
  // then kept inside the window. A percentage width wouldn't work: for a fixed element it is relative to the window.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const list = listRef.current;
      const input = inputRef.current;
      if (!list || !input) return;
      const r = input.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - GAP;
      const above = r.top - GAP;
      const up = below < MAX_LIST_HEIGHT && above > below;
      list.style.setProperty('--combo-width', `${r.width}px`);
      Object.assign(list.style, {
        left: `${r.left}px`,
        top: up ? '' : `${r.bottom + 2}px`,
        bottom: up ? `${window.innerHeight - r.top + 2}px` : '',
        maxHeight: `${Math.min(MAX_LIST_HEIGHT, up ? above : below)}px`,
      });
      const overflow = list.getBoundingClientRect().right - (window.innerWidth - GAP);
      if (overflow > 0) list.style.left = `${Math.max(GAP, r.left - overflow)}px`;
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const openList = () => {
    setQuery('');
    setOpen(true);
    setActive(
      Math.max(
        0,
        options.filter((o) => !exclude?.has(o.id)).findIndex((o) => o.id === value),
      ),
    );
  };
  const pick = (o: SearchOption | undefined) => {
    if (!o) return;
    onChange(o.id);
    setOpen(false);
  };

  return (
    <div className="combo">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && filtered[active] ? `${listId}-${active}` : undefined}
        aria-label={rest['aria-label']}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        placeholder={disabled ? (placeholder ?? '') : open ? 'Search…' : (placeholder ?? 'Search…')}
        value={open ? query : (selected?.label ?? '')}
        onFocus={openList}
        onClick={() => !open && openList()}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (!open) return; // nothing to close: let Esc reach the dialog
            // close only the list; without this the dialog around it (Modal listens on window) closes too
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) openList();
            else setActive((i) => Math.min(i + 1, filtered.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            pick(filtered[active] ?? filtered[0]);
          }
        }}
      />
      {clearable && value && !disabled && (
        <button
          type="button"
          className="combo-clear"
          title="Clear"
          aria-label="Clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault(); // inside a <label>, don't let the click re-open the list
            onChange(null);
          }}
        >
          ×
        </button>
      )}
      {open && (
        <ul id={listId} role="listbox" className="combo-list" ref={listRef} onClick={(e) => e.preventDefault() /* inside a <label>, don't re-open */}>
          {filtered.length === 0 && (
            <li role="presentation" className="muted">
              No matches
            </li>
          )}
          {filtered.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.id === value}
              className={[o.id === value && 'selected', i === active && 'active'].filter(Boolean).join(' ') || undefined}
              style={o.depth ? { paddingLeft: `${0.6 + o.depth * 1.1}rem` } : undefined}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus; avoid blur before click
                pick(o);
              }}
            >
              {o.rich ? <RichText value={o.rich} /> : o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
