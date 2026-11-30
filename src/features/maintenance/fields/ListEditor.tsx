import { isEmpty, listFields, listItems, sortListItems, type Attribute, type ListItem, type Value } from '../../../domain/types';
import { validateList } from '../../../domain/validation';
import { useStore } from '../../../state/store';
import { FieldInput } from './FieldInput';

interface Props {
  id: string;
  attr: Attribute;
  value: Value | undefined;
  onChange(v: Value): void;
  disabled?: boolean;
  invalid?: boolean;
  recordId?: string;
}

const isNum = (f: Attribute) => f.dataType === 'integer' || f.dataType === 'decimal';

/**
 * Editable table: one row per item, one column per item field.
 * Rows keep the order they were entered in while editing; the form sorts them by "Order items by" on save.
 */
export function ListEditor({ id, attr, value, onChange, disabled, invalid, recordId }: Props) {
  const { data } = useStore();
  const items = listItems(value);
  const rows = disabled ? sortListItems(attr, items) : items;
  const fields = listFields(attr);
  const rowErrors = invalid ? validateList(attr, items, data, recordId).rows : [];

  const setItem = (i: number, item: ListItem) => onChange(items.map((x, j) => (j === i ? item : x)));
  const remove = (i: number) => onChange(items.filter((_, j) => j !== i));
  const add = () => {
    const item: ListItem = Object.fromEntries(fields.map((f) => [f.id, f.dataType === 'boolean' ? false : null]));
    // convenience: continue the numbering of an integer "order by" field
    const by = fields.find((f) => f.id === attr.list?.sortBy);
    if (by?.dataType === 'integer') {
      const used = items.map((x) => x[by.id]).filter((v): v is number => typeof v === 'number');
      item[by.id] = used.length ? Math.max(...used) + 1 : Math.max(1, by.constraints.min ?? 1);
    }
    onChange([...items, item]);
  };

  /** Options a reference field shouldn't offer in row i: the record itself, and values other rows use if unique. */
  const excludeFor = (f: Attribute, i: number) => {
    const ex = new Set<string>();
    if (recordId) ex.add(recordId);
    if (f.unique) items.forEach((x, j) => j !== i && typeof x[f.id] === 'string' && ex.add(x[f.id] as string));
    return ex;
  };

  return (
    <div className="list-field" id={id}>
      <table className="list-table">
        <thead>
          <tr>
            {fields.map((f) => (
              <th key={f.id} className={isNum(f) ? 'num' : undefined}>
                {f.label}
                {f.required && !disabled && <span className="req">*</span>}
              </th>
            ))}
            {!disabled && <th className="actions-col" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((item, i) => {
            const errs = rowErrors[i] ?? {};
            return (
              <tr key={i}>
                {fields.map((f, k) => (
                  <td key={f.id} className={isNum(f) ? 'num' : f.dataType === 'reference' ? 'ref' : undefined}>
                    <FieldInput
                      id={`${id}_${i}_${f.id}`}
                      attr={f}
                      value={item[f.id]}
                      readOnly={disabled}
                      invalid={!!errs[f.id]}
                      exclude={f.dataType === 'reference' ? excludeFor(f, i) : undefined}
                      onChange={(v) => setItem(i, { ...item, [f.id]: v })}
                    />
                    {errs[f.id] && <div className="error">{errs[f.id]}</div>}
                    {k === 0 && errs._row && <div className="error">{errs._row}</div>}
                  </td>
                ))}
                {!disabled && (
                  <td className="actions-col">
                    <button type="button" className="icon danger" title="Remove" onClick={() => remove(i)}>
                      ×
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr>
              <td colSpan={fields.length + 1} className="muted small">
                {disabled ? 'None' : 'No items yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!disabled && (
        <button type="button" className="add small" onClick={add} disabled={fields.length === 0}>
          + Add {fields.length === 1 ? fields[0].label : 'item'}
        </button>
      )}
      {!disabled && !isEmpty(value) && attr.list?.sortBy && (
        <p className="muted small">Sorted by {fields.find((f) => f.id === attr.list!.sortBy)?.label} when saved.</p>
      )}
    </div>
  );
}
