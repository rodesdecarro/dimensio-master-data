import { hierarchyId, hierarchyOptions } from '../../../domain/hierarchy';
import { canInherit, INHERITABLE } from '../../../domain/inheritance';
import type { Attribute, Dimension } from '../../../domain/types';
import type { SetAttribute } from './shared';

/**
 * "Inherit from <hierarchy>": shown when the dimension has a hierarchy and the type can inherit. A data setting
 * (it changes effective values), so it sits above the DISPLAY strip. Rules: domain/inheritance.ts.
 */
export function InheritSection({ attr, set, draft }: { attr: Attribute; set: SetAttribute; draft: Dimension }) {
  const hierarchies = hierarchyOptions(draft);
  // still shown while set, so a setting whose hierarchy was removed can be seen and cleared
  if (!INHERITABLE.includes(attr.dataType) || (hierarchies.length === 0 && !attr.inherit)) return null;
  const value = attr.inherit ? `${attr.inherit.listId}.${attr.inherit.fieldId}` : '';

  return (
    <div className="attr-inherit">
      <label
        className="inline"
        title={
          canInherit(attr)
            ? 'A record without its own value takes the value of its parents in this hierarchy. Setting a value on a record overrides it. When parents disagree, nothing is picked: the record shows a conflict until a value is set on it.'
            : "Key and unique attributes can't inherit: children would repeat their parent's value."
        }
      >
        Inherit from
        <select
          value={value}
          // still enabled while set, so an attribute that became unique can be switched off
          disabled={!canInherit(attr) && !attr.inherit}
          onChange={(e) => {
            const h = hierarchies.find((x) => hierarchyId(x) === e.target.value);
            set({ inherit: h ? { listId: h.list.id, fieldId: h.field.id } : undefined });
          }}
        >
          <option value="">— no inheritance —</option>
          {hierarchies.map((h) => (
            <option key={hierarchyId(h)} value={hierarchyId(h)}>
              {h.list.key || '(list)'}.{h.field.key || '(field)'} hierarchy
            </option>
          ))}
          {attr.inherit && !hierarchies.some((h) => hierarchyId(h) === value) && <option value={value}>⚠ hierarchy no longer exists</option>}
        </select>
      </label>
      {attr.inherit && (
        <span className="muted small grow-text">
          Records without their own value take it from their parents; a value set on a record overrides it. Parents that disagree are shown as a conflict.
        </span>
      )}
    </div>
  );
}
