import type { ReactNode } from 'react';
import { fieldPathChecker, renderListItemRich } from '../../../domain/template';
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
        {selfRefs.length > 0 && (
          <span className="muted small">
            {selfRefs.some((f) => f.reference?.allowCycles) ? 'Forms a graph: loops are allowed.' : 'Forms a hierarchy: no record can contain itself.'}
          </span>
        )}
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
          fieldCheck={fieldPathChecker(fields, (id) => (id === draft.id ? draft : lookup.dimension(id)))}
          placeholder={fields.length ? `e.g. {${fields[0].key || 'Field'}} — empty shows all fields` : ''}
          preview={sampleItem ? renderListItemRich(attr, sampleItem, lookup) : undefined}
        />
      </div>
    </div>
  );
}
