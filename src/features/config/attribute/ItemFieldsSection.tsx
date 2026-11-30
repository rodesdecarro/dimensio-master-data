import type { ReactNode } from 'react';
import { renderListItemRich } from '../../../domain/template';
import { listItems, type Attribute, type DataType, type Dimension, type ListConfig } from '../../../domain/types';
import { useStore } from '../../../state/store';
import { TemplateInput } from '../TemplateInput';

const SORTABLE: DataType[] = ['integer', 'decimal', 'string', 'date'];

interface Props {
  attr: Attribute; // a list attribute
  fields: Attribute[]; // its item fields, in order
  draft: Dimension;
  setList(patch: Partial<ListConfig>): void;
  onAddField(): void;
  /** the item field editors (rendered by AttributeEditor, which item fields are too) */
  children: ReactNode;
}

/** A list attribute's item fields (the columns of each item), their order field and the item display template. */
export function ItemFieldsSection({ attr, fields, draft, setList, onAddField, children }: Props) {
  const { lookup } = useStore();
  const selfRefs = fields.filter((f) => f.dataType === 'reference' && f.reference?.targetDimensionId === draft.id);
  // a real item from the data, for the template preview
  const sampleItem = lookup
    .recordsOf(draft.id)
    .map((r) => listItems(r.values[attr.id])[0])
    .find(Boolean);

  return (
    <div className="item-fields">
      <div className="item-fields-head">
        <strong>Item fields</strong>
        <span className="muted small">
          The columns of each item, e.g. a Reference to another record plus Order or Multiplier; or just an Email.
          {selfRefs.length > 0 &&
            (selfRefs.some((f) => f.reference?.allowCycles)
              ? ' A reference field points to this dimension and allows circular references, so the list can form a graph with loops.'
              : " A reference field points to this dimension, so the list forms a hierarchy: a record can't contain itself, directly or indirectly.")}
        </span>
      </div>
      {children}
      <div className="item-fields-foot">
        <button type="button" className="add" onClick={onAddField}>
          + Add item field
        </button>
      </div>
      <div className="item-fields-display">
        <label className="mini">
          Order items by
          <select value={attr.list?.sortBy ?? ''} onChange={(e) => setList({ sortBy: e.target.value || undefined })}>
            <option value="">— as entered —</option>
            {fields
              .filter((f) => SORTABLE.includes(f.dataType))
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label || f.key || '(unnamed)'}
                </option>
              ))}
          </select>
        </label>
        <TemplateInput
          label="Display template (each item)"
          value={attr.list?.displayTemplate ?? ''}
          onChange={(v) => setList({ displayTemplate: v || undefined })}
          attrs={fields}
          placeholder={fields.length ? `e.g. {${fields[0].key || 'Field'}} — empty shows all fields` : ''}
          preview={sampleItem ? renderListItemRich(attr, sampleItem, lookup) : undefined}
        />
      </div>
    </div>
  );
}
