import { useState, type FormEvent, type ReactNode } from 'react';
import { fromCandidates, type Effective } from '../../domain/inheritance';
import { formatValue, recordTitle } from '../../domain/template';
import { deepEqual, isEmpty, normalizeValues, sortedAttributes, type Attribute, type Dimension, type Value, type Values } from '../../domain/types';
import { validateRecord, type FieldErrors } from '../../domain/validation';
import { useStore } from '../../state/store';
import { FieldInput } from './fields/FieldInput';

interface Props {
  dimension: Dimension;
  initial?: Values;
  recordId?: string;
  readOnly?: boolean;
  /** Omit for preview mode (validates but doesn't save). */
  onSave?(values: Values): Promise<void> | void;
  /** Extra buttons rendered in the footer (Cancel, Edit, Delete…). */
  actions?: ReactNode;
}

export function emptyValues(dim: Dimension): Values {
  return Object.fromEntries(dim.attributes.map((a) => [a.id, a.dataType === 'boolean' ? false : a.dataType === 'list' ? [] : null]));
}

/** Form generated from the dimension's attributes, in configured order. */
export function RecordForm({ dimension, initial, recordId, readOnly, onSave, actions }: Props) {
  const { data, lookup } = useStore();
  const inheritance = lookup.inheritance(dimension);
  const [values, setValues] = useState<Values>(() => initial ?? emptyValues(dimension));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [checkedOk, setCheckedOk] = useState(false);

  const set = (attrId: string, v: Value) => {
    const next = { ...values, [attrId]: v };
    setValues(next);
    setCheckedOk(false);
    if (submitted) setErrors(validateRecord(dimension, next, data, recordId)); // live re-validation after first attempt
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validateRecord(dimension, values, data, recordId);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (onSave) await onSave(normalizeValues(dimension, values));
    else setCheckedOk(true);
  };

  return (
    <form className="record-form" onSubmit={submit} noValidate>
      <div className="form-grid">
        {sortedAttributes(dimension).map((attr) => {
          const inherits = inheritance.attributes.includes(attr);
          // what the parents provide, regardless of the value set here
          const parents = inherits ? fromCandidates(inheritance.fromParents(attr.id, recordId)) : undefined;
          const own = values[attr.id];
          const shown = parents?.kind === 'inherited' && isEmpty(own) ? formatValue(attr, parents.value, lookup) : undefined;
          return (
            <div key={attr.id} className="field" data-width={attr.width}>
              <label htmlFor={`f_${attr.id}`}>
                {attr.label || attr.key || <em className="muted">unnamed</em>}
                {(attr.required || attr.isKey) && !readOnly && <span className="req">*</span>}
                {attr.isKey && <span className="tag">key</span>}
                {inherits && (
                  <span className="tag inherits" title="Taken from the parents in the hierarchy when no value is set here">
                    inherits
                  </span>
                )}
              </label>
              <FieldInput
                attr={attr}
                value={own}
                onChange={(v) => set(attr.id, v)}
                readOnly={readOnly}
                invalid={!!errors[attr.id]}
                recordId={recordId}
                placeholder={shown}
              />
              {parents && <InheritNote attr={attr} own={own} parents={parents} readOnly={readOnly} onSet={(v) => set(attr.id, v)} dimension={dimension} />}
              {errors[attr.id] && <div className="error">{errors[attr.id]}</div>}
            </div>
          );
        })}
        {dimension.attributes.length === 0 && <p className="muted">No attributes defined.</p>}
      </div>
      <div className="form-actions">
        {actions}
        {!readOnly && (
          <button type="submit" className="primary">
            {onSave ? 'Save' : 'Test validation'}
          </button>
        )}
        {checkedOk && <span className="ok">✓ Valid</span>}
      </div>
    </form>
  );
}

/**
 * Where an inheriting field's value comes from: inherited (and from which records), a conflict between parents
 * (with a button per candidate to settle it), or an override of what the parents provide (with a way back).
 */
function InheritNote({
  attr,
  own,
  parents,
  readOnly,
  onSet,
  dimension,
}: {
  attr: Attribute;
  own: Value | undefined;
  parents: Effective;
  readOnly?: boolean;
  onSet(v: Value): void;
  dimension: Dimension;
}) {
  const { lookup } = useStore();
  const fmt = (v: Value) => formatValue(attr, v, lookup);
  const names = (ids: string[]) => {
    const titles = ids.flatMap((id) => {
      const r = lookup.record(id);
      return r ? [recordTitle(dimension, r, lookup)] : [];
    });
    return titles.length > 3 ? `${titles.slice(0, 3).join(', ')} +${titles.length - 3} more` : titles.join(', ');
  };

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
