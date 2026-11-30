import { RichText } from '../../../components/RichText';
import type { Inheritance } from '../../../domain/inheritance';
import { formatValue, formatValueRich, renderListItem, renderListItemRich, renderRecord, type Lookup } from '../../../domain/template';
import { isEmpty, listItems, sortListItems, type Attribute, type Dimension, type Value } from '../../../domain/types';
import type { GridRow } from './useGridRows';

interface Props {
  attr: Attribute;
  row: GridRow;
  dimension: Dimension;
  lookup: Lookup;
  inheritance: Inheritance;
}

/** One cell of the maintenance grid. Inherited values are grey (hover: where from); conflicts show "⚠ conflict". */
export function GridCell({ attr, row, dimension, lookup, inheritance }: Props) {
  const value = row.values[attr.id];
  const content =
    attr.dataType === 'reference' ? (
      <RichText value={formatValueRich(attr, value, lookup)} />
    ) : attr.dataType === 'list' ? (
      <ListCell attr={attr} value={value} lookup={lookup} />
    ) : (
      row.cells[attr.id]
    );

  // only cells without a stored value can be inherited
  const inherited = inheritance.attributes.includes(attr) && isEmpty(row.rec.values[attr.id]) ? inheritance.resolve(attr, null, row.rec.id) : undefined;
  const titles = (ids: string[]) =>
    ids
      .map((id) => lookup.record(id))
      .map((r) => (r ? renderRecord(dimension, r, lookup) : '?'))
      .join(', ');

  return (
    <td className={attr.dataType === 'integer' || attr.dataType === 'decimal' ? 'num' : undefined}>
      {inherited?.kind === 'inherited' ? (
        <span className="inherited" title={`Inherited from ${titles(inherited.sources)}`}>
          {content}
        </span>
      ) : inherited?.kind === 'conflict' ? (
        <span
          className="conflict"
          title={`Parents disagree:\n${inherited.candidates.map((x) => `${formatValue(attr, x.value, lookup)} from ${titles(x.sources)}`).join('\n')}`}
        >
          ⚠ conflict
        </span>
      ) : (
        content
      )}
    </td>
  );
}

const LIST_CELL_MAX = 3;

/** A list in a grid cell: its items rendered with the list template, the first few only; hover shows them all. */
function ListCell({ attr, value, lookup }: { attr: Attribute; value: Value | undefined; lookup: Lookup }) {
  const items = sortListItems(attr, listItems(value));
  if (items.length === 0) return null;
  const full = items.map((i) => renderListItem(attr, i, lookup)).join(', ');
  return (
    <span title={full}>
      {items.slice(0, LIST_CELL_MAX).map((item, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <RichText value={renderListItemRich(attr, item, lookup)} />
        </span>
      ))}
      {items.length > LIST_CELL_MAX && <span className="muted"> +{items.length - LIST_CELL_MAX} more</span>}
    </span>
  );
}
