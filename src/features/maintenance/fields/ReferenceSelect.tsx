import { useMemo } from 'react';
import { SearchSelect } from '../../../components/SearchSelect';
import { compareRecords, plainText, renderRecordRich } from '../../../domain/template';
import type { Attribute } from '../../../domain/types';
import { useStore } from '../../../state/store';

interface Props {
  id: string;
  attr: Attribute;
  value: string | null;
  onChange(v: string | null): void;
  disabled?: boolean;
  invalid?: boolean;
  /** Record ids that can't be chosen (e.g. already used in another row of a list). */
  exclude?: Set<string>;
  /** shown while nothing is selected, e.g. the inherited value */
  placeholder?: string;
}

/** Searchable select over the records of the target dimension, labelled with the display template. */
export function ReferenceSelect({ id, attr, value, onChange, disabled, invalid, exclude, placeholder }: Props) {
  const { lookup } = useStore();

  const options = useMemo(() => {
    const ref = attr.reference;
    const dim = ref && lookup.dimension(ref.targetDimensionId);
    if (!ref || !dim) return [];
    // in the target dimension's order, labelled with its display template
    return [...lookup.recordsOf(dim.id)].sort(compareRecords(dim, lookup)).map((r) => {
      const rich = renderRecordRich(dim, r, lookup);
      return { id: r.id, label: plainText(rich), rich };
    });
  }, [attr.reference, lookup]);

  // a dangling reference still shows what is stored
  const all = value && !options.some((o) => o.id === value) ? [...options, { id: value, label: `⚠ missing (${value})` }] : options;
  return (
    <SearchSelect
      id={id}
      options={all}
      value={value}
      onChange={onChange}
      disabled={disabled}
      invalid={invalid}
      exclude={exclude}
      placeholder={placeholder}
      clearable
    />
  );
}
