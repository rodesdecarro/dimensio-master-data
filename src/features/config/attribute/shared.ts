import type { Attribute, DataType } from '../../../domain/types';

/** Applies a partial change to the attribute being edited (each section of the attribute card gets one). */
export type SetAttribute = (patch: Partial<Attribute>) => void;

export const TYPE_LABELS: Record<DataType, string> = {
  string: 'Text',
  integer: 'Integer',
  decimal: 'Decimal',
  boolean: 'Yes / No',
  date: 'Date',
  reference: 'Reference →',
  list: 'List (table)',
};

/** Types that can't be a key or unique (a Yes/No has two values; a list is not a single value). */
export const noKey = (t: DataType) => t === 'boolean' || t === 'list';
