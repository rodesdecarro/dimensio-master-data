import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findDimensionUsages, prepareDimensionSave, validateDimension, type Issues } from '../../domain/integrity';
import { renderRecordRich, suggestTemplate } from '../../domain/template';
import { blankAttribute, deepEqual, listFields, newId, sortedAttributes, type Attribute, type Dimension } from '../../domain/types';
import { useStore } from '../../state/store';
import { RecordForm } from '../maintenance/RecordForm';
import { AttributeEditor } from './AttributeEditor';
import { TemplateInput } from './TemplateInput';

const blankDimension = (): Dimension => ({ id: newId('dim'), key: '', label: '', description: '', attributes: [], displayTemplate: '' });

export function DimensionEditor({ original }: { original?: Dimension }) {
  const store = useStore();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Dimension>(() => (original ? structuredClone(original) : blankDimension()));
  const [issues, setIssues] = useState<Issues | null>(null);

  const savedKeys = useMemo(() => new Map(original?.attributes.flatMap((a) => [a, ...listFields(a)]).map((a) => [a.id, a.key]) ?? []), [original]);
  const attrs = sortedAttributes(draft);
  const dirty = !original || !deepEqual(draft, original);
  const recordCount = store.lookup.recordsOf(draft.id).length;
  const sample = store.lookup.recordsOf(draft.id)[0];

  const updateAttr = (a: Attribute) => setDraft((d) => ({ ...d, attributes: d.attributes.map((x) => (x.id === a.id ? a : x)) }));

  const addAttr = () =>
    setDraft((d) => ({
      ...d,
      attributes: [...d.attributes, blankAttribute(Math.max(0, ...d.attributes.map((a) => a.order)) + 1)],
    }));

  const move = (id: string, dir: -1 | 1) => {
    const list = sortedAttributes(draft);
    const i = list.findIndex((a) => a.id === id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setDraft((d) => ({ ...d, attributes: list.map((a, k) => ({ ...a, order: k + 1 })) }));
  };

  const removeAttr = (id: string) =>
    setDraft((d) => ({ ...d, sortBy: d.sortBy === id ? undefined : d.sortBy, attributes: d.attributes.filter((a) => a.id !== id) }));

  const save = async () => {
    const normalized: Dimension = {
      ...draft,
      key: draft.key.trim(),
      label: draft.label.trim(),
      attributes: sortedAttributes(draft).map((a, i) => ({
        ...a,
        key: a.key.trim(),
        label: a.label.trim(),
        order: i + 1,
        ...(a.list && {
          list: { ...a.list, fields: listFields(a).map((f, j) => ({ ...f, key: f.key.trim(), label: f.label.trim(), order: j + 1 })) },
        }),
      })),
    };
    const prepared = prepareDimensionSave(normalized, store.data); // templates follow renamed keys
    const result = validateDimension(prepared, store.data);
    setIssues(result);
    if (result.errors.length) return;
    if (result.warnings.length && !confirm(`Please confirm:\n\n• ${result.warnings.join('\n• ')}\n\nSave anyway?`)) return;
    await store.saveDimensions([prepared]);
    setDraft(prepared);
    setIssues(null);
    if (!original) void navigate(`/config/${prepared.id}`, { replace: true });
  };

  const discard = () => {
    if (!original) return navigate('/config');
    setDraft(structuredClone(original));
    setIssues(null);
  };

  const remove = async () => {
    if (!original) return;
    const usages = findDimensionUsages(original.id, store.data);
    if (usages.length) {
      alert(`Can't delete: referenced by\n\n${usages.map((u) => `• ${u.dimension.label} › ${u.attribute.label}`).join('\n')}`);
      return;
    }
    if (!confirm(`Delete dimension "${original.label}"${recordCount ? ` and its ${recordCount} record(s)` : ''}? This cannot be undone.`)) return;
    await store.deleteDimension(original.id);
    void navigate('/config');
  };

  // The actions stay in view while scrolling, but errors are listed at the top: bring them into view.
  const issuesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (issues?.errors.length) issuesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [issues]);

  const actions = (
    <div className="toolbar-actions">
      {dirty && <span className="muted small">Unsaved changes</span>}
      {original && (
        <button className="danger" onClick={() => void remove()}>
          Delete
        </button>
      )}
      <button onClick={discard} disabled={!dirty}>
        {original ? 'Discard' : 'Cancel'}
      </button>
      <button className="primary" onClick={() => void save()} disabled={!dirty}>
        Save
      </button>
    </div>
  );

  return (
    <div className="editor">
      {/* Title + Save / Discard / Delete: a bar pinned to the top while the form scrolls (see .editor-toolbar). */}
      <div className="toolbar editor-toolbar">
        <h1>{original ? original.label : 'New dimension'}</h1>
        {actions}
      </div>

      {issues && (issues.errors.length > 0 || issues.warnings.length > 0) && (
        <div className="issues" ref={issuesRef}>
          {issues.errors.map((e, i) => (
            <div key={`e${i}`} className="issue error">
              {e}
            </div>
          ))}
          {issues.warnings.map((w, i) => (
            <div key={`w${i}`} className="issue warning">
              {w}
            </div>
          ))}
        </div>
      )}

      <div className="editor-columns">
        <div className="editor-main">
          <section className="card">
            <div className="dim-fields">
              <label className="mini">
                Key
                <input
                  value={draft.key}
                  placeholder="e.g. EntityCategory"
                  title={original && original.key !== draft.key ? `Renamed from "${original.key}"` : undefined}
                  onChange={(e) => {
                    const key = e.target.value;
                    setDraft((d) => ({ ...d, key, label: d.label === '' || d.label === d.key ? key : d.label }));
                  }}
                />
              </label>
              <label className="mini">
                Label
                <input value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} />
              </label>
              <label className="mini grow">
                Description
                <input value={draft.description} onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))} />
              </label>
            </div>
            {original && <p className="muted small">{recordCount} record(s) exist. Changes must keep them valid.</p>}
          </section>

          <h2>Display</h2>
          <p className="muted small">
            How {draft.label || 'this dimension'}'s records are shown and ordered everywhere: in references from other dimensions, pickers, the hierarchy and
            record titles.
          </p>
          <section className="card dim-display">
            <label className="mini">
              Order by
              <select value={draft.sortBy ?? ''} onChange={(e) => setDraft((d) => ({ ...d, sortBy: e.target.value || undefined }))}>
                <option value="">— display text —</option>
                {attrs
                  .filter((a) => a.dataType !== 'list')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label || a.key || '(unnamed)'}
                    </option>
                  ))}
              </select>
            </label>
            <TemplateInput
              label="Display template"
              value={draft.displayTemplate}
              onChange={(v) => setDraft((d) => ({ ...d, displayTemplate: v }))}
              attrs={attrs}
              placeholder={suggestTemplate(draft) ? `${suggestTemplate(draft)} (suggested)` : 'e.g. {Alias} ({ID})'}
              preview={sample ? renderRecordRich(draft, sample, store.lookup) : undefined}
            />
          </section>

          <h2>Attributes</h2>
          <p className="muted small">The order below is the order of fields in the maintenance form and of columns in the grid.</p>
          {attrs.map((a, i) => (
            <AttributeEditor
              key={a.id}
              attr={a}
              index={i}
              total={attrs.length}
              savedKey={savedKeys.get(a.id)}
              draft={draft}
              savedKeys={savedKeys}
              onChange={updateAttr}
              onMove={(dir) => move(a.id, dir)}
              onRemove={() => removeAttr(a.id)}
            />
          ))}
          <button className="add" onClick={addAttr}>
            + Add attribute
          </button>
        </div>

        <aside className="editor-preview card">
          <h3>Form preview</h3>
          <p className="muted small">Live preview of the maintenance form. Try values to test your constraints.</p>
          <RecordForm dimension={draft} />
        </aside>
      </div>
    </div>
  );
}
