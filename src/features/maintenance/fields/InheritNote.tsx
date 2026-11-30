import type { Effective } from '../../../domain/inheritance';
import { formatValue, recordNames } from '../../../domain/template';
import { deepEqual, isEmpty, type Attribute, type Value } from '../../../domain/types';
import { useStore } from '../../../state/store';

/**
 * Where an inheriting field's value comes from: inherited (and from which records), a conflict between parents
 * (with a button per candidate to settle it), or an override of what the parents provide (with a way back).
 */
export function InheritNote({
  attr,
  own,
  parents,
  readOnly,
  onSet,
}: {
  attr: Attribute;
  own: Value | undefined;
  parents: Effective;
  readOnly?: boolean;
  onSet(v: Value): void;
}) {
  const { lookup } = useStore();
  const fmt = (v: Value) => formatValue(attr, v, lookup);
  const names = (ids: string[]) => recordNames(ids, lookup, 3);

  if (isEmpty(own)) {
    if (parents.kind === 'inherited')
      return (
        <div className="inherit-note">
          ↳ Inherited <strong>{fmt(parents.value)}</strong> from {names(parents.sources)}
        </div>
      );
    if (parents.kind === 'conflict')
      return (
        <div className="inherit-note conflict">
          ⚠ Parents disagree, so nothing is inherited:
          {parents.candidates.map((c, i) => (
            <span key={i}>
              <strong>{fmt(c.value)}</strong> from {names(c.sources)}
              {!readOnly && (
                <>
                  {' '}
                  <button type="button" className="link" onClick={() => onSet(c.value)}>
                    use
                  </button>
                </>
              )}
            </span>
          ))}
          {!readOnly && <span>Set a value here to resolve.</span>}
        </div>
      );
    return <div className="inherit-note">↳ Nothing to inherit: no parent has a value.</div>;
  }

  if (parents.kind === 'none' || parents.kind === 'own') return null;
  const same = parents.kind === 'inherited' && deepEqual(parents.value, own);
  return (
    <div className="inherit-note">
      {parents.kind === 'conflict' ? (
        <>Set here; the parents disagree ({parents.candidates.map((c) => fmt(c.value)).join(' vs ')}).</>
      ) : same ? (
        <>Set here, same as the inherited value.</>
      ) : (
        <>
          Overrides inherited <strong>{fmt(parents.value)}</strong> from {names(parents.sources)}.
        </>
      )}
      {!readOnly && parents.kind === 'inherited' && (
        <button type="button" className="link" onClick={() => onSet(null)}>
          Use inherited
        </button>
      )}
    </div>
  );
}
