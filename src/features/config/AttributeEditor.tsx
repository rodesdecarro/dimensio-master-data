import { blankAttribute, listFields, type Attribute, type Dimension, type ListConfig } from '../../domain/types';
import { AttributeHeader } from './attribute/AttributeHeader';
import { ConstraintsSection } from './attribute/ConstraintsSection';
import { DisplaySection } from './attribute/DisplaySection';
import { InheritSection } from './attribute/InheritSection';
import { ItemFieldsSection } from './attribute/ItemFieldsSection';

interface Props {
  attr: Attribute;
  index: number;
  total: number;
  /** key as currently saved (undefined for a new attribute), to flag renames */
  savedKey?: string;
  draft: Dimension; // the dimension being edited (for self-references)
  /** saved keys of all attributes and list item fields, by id */
  savedKeys: Map<string, string>;
  /** true when editing an item field of a list */
  nested?: boolean;
  onChange(a: Attribute): void;
  onMove(dir: -1 | 1): void;
  onRemove(): void;
}

/**
 * One attribute card in Configuration. The sections are in ./attribute/: header (key, label, type, flags),
 * constraints (or reference target), inheritance, item fields (lists; each item field is an AttributeEditor too)
 * and the DISPLAY strip. Item fields have no inheritance or display settings.
 */
export function AttributeEditor({ attr, index, total, savedKey, draft, savedKeys, nested, onChange, onMove, onRemove }: Props) {
  const set = (patch: Partial<Attribute>) => onChange({ ...attr, ...patch });

  // ----- item fields (list only)
  const fields = listFields(attr);
  const setList = (patch: Partial<ListConfig>) => set({ list: { ...(attr.list ?? { fields: [] }), ...patch } });
  const setFields = (next: Attribute[]) => {
    // renumber, and forget the order field if it was removed
    const sortBy = attr.list?.sortBy && next.some((f) => f.id === attr.list!.sortBy) ? attr.list.sortBy : undefined;
    setList({ fields: next.map((f, i) => ({ ...f, order: i + 1 })), sortBy });
  };
  const moveField = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j], next[i]];
    setFields(next);
  };

  return (
    <div className={nested ? 'attr-card nested' : 'attr-card'}>
      <AttributeHeader
        attr={attr}
        set={set}
        index={index}
        total={total}
        savedKey={savedKey}
        nested={nested}
        otherKeys={draft.attributes.some((a) => a.isKey && a.id !== attr.id)}
        onMove={onMove}
        onRemove={onRemove}
      />
      <ConstraintsSection attr={attr} set={set} draft={draft} />
      {!nested && <InheritSection attr={attr} set={set} draft={draft} />}
      {attr.dataType === 'list' && (
        <ItemFieldsSection
          attr={attr}
          fields={fields}
          draft={draft}
          setList={setList}
          onAddField={() => setFields([...fields, blankAttribute(fields.length + 1)])}
        >
          {fields.map((f, i) => (
            <AttributeEditor
              key={f.id}
              nested
              attr={f}
              index={i}
              total={fields.length}
              savedKey={savedKeys.get(f.id)}
              draft={draft}
              savedKeys={savedKeys}
              onChange={(next) => setFields(fields.map((x) => (x.id === next.id ? next : x)))}
              onMove={(dir) => moveField(i, dir)}
              onRemove={() => setFields(fields.filter((x) => x.id !== f.id))}
            />
          ))}
        </ItemFieldsSection>
      )}
      {!nested && <DisplaySection attr={attr} set={set} />}
    </div>
  );
}
