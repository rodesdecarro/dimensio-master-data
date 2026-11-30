import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EMPTY, filterKind, isActive, matchesFilter, type ColumnFilter, type Filters } from '../../domain/filter';
import { ConfigLink } from '../../components/ConfigLink';
import { RichText } from '../../components/RichText';
import { compareRecords, formatValue, formatValueRich, renderListItem, renderListItemRich, renderRecord, type Lookup } from '../../domain/template';
import type { Attribute } from '../../domain/types';
import { inGrid, isEmpty, listItems, sortedAttributes, sortListItems, type DataRecord, type Dimension, type Value } from '../../domain/types';
import { useStore } from '../../state/store';
import { deleteRecordChecked, RecordDialog, type DialogState } from './RecordDialog';

export function RecordGrid({ dimension }: { dimension: Dimension }) {
  const store = useStore();
  const { lookup } = store;
  const canEdit = store.can('editData');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ attrId: string; dir: 1 | -1 } | null>(null);
  const [modal, setModal] = useState<DialogState>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [showFilters, setShowFilters] = useState(false);
  const [params, setParams] = useSearchParams();

  // ?record=<id> opens that record (used by links from the Log)
  useEffect(() => {
    const id = params.get('record');
    const found = id ? lookup.record(id) : undefined;
    const rec = found?.dimensionId === dimension.id ? found : undefined;
    if (rec) setModal({ mode: 'view', record: rec });
    if (id)
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.delete('record');
          return next;
        },
        { replace: true },
      );
  }, [params, lookup, dimension.id, setParams]);

  // Columns are the attributes marked "In grid" in Configuration (default: all but lists).
  // Search looks at every attribute, so hidden ones (e.g. list contents) can still be found.
  const allAttrs = sortedAttributes(dimension);
  const columns = allAttrs.filter(inGrid);
  const hidden = allAttrs.filter((a) => !inGrid(a));
  const hasAttributes = dimension.attributes.length > 0;
  const activeFilters = columns.filter((c) => isActive(filters[c.id])).length;
  const total = lookup.recordsOf(dimension.id).length;
  const inheritance = lookup.inheritance(dimension);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const recs = lookup
      .recordsOf(dimension.id)
      .map((r) => {
        const values = lookup.values(r); // with inherited values
        return { rec: r, values, cells: Object.fromEntries(allAttrs.map((c) => [c.id, formatValue(c, values[c.id], lookup)])) as Record<string, string> };
      })
      .filter((row) => !q || Object.values(row.cells).some((t) => t.toLowerCase().includes(q)))
      .filter((row) => columns.every((c) => matchesFilter(c, row.values[c.id], row.cells[c.id], filters[c.id])));
    if (sort) {
      recs.sort((a, b) => {
        const va = a.values[sort.attrId];
        const vb = b.values[sort.attrId];
        const cmp =
          typeof va === 'number' && typeof vb === 'number' ? va - vb : a.cells[sort.attrId].localeCompare(b.cells[sort.attrId], undefined, { numeric: true });
        return cmp * sort.dir;
      });
    } else {
      const byDimensionOrder = compareRecords(dimension, lookup); // the dimension's configured "Order by"
      recs.sort((a, b) => byDimensionOrder(a.rec, b.rec));
    }
    return recs;
  }, [dimension, allAttrs, columns, lookup, search, sort, filters]);

  // Hidden attributes that are the only reason some shown rows match the search (shown as a hint).
  const matchedHidden = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const has = (row: (typeof rows)[number], a: Attribute) => row.cells[a.id].toLowerCase().includes(q);
    const onlyHidden = rows.filter((row) => !columns.some((c) => has(row, c)));
    return hidden.filter((a) => onlyHidden.some((row) => has(row, a))).map((a) => a.label);
  }, [rows, columns, hidden, search]);

  const titles = (ids: string[]) =>
    ids
      .map((id) => lookup.record(id))
      .map((r) => (r ? renderRecord(dimension, r, lookup) : '?'))
      .join(', ');

  const setFilter = (attrId: string, f: ColumnFilter) => setFilters((all) => ({ ...all, [attrId]: f }));

  const toggleSort = (attrId: string) => setSort((s) => (s?.attrId !== attrId ? { attrId, dir: 1 } : s.dir === 1 ? { attrId, dir: -1 } : null));

  const remove = async (rec: DataRecord) => {
    if ((await deleteRecordChecked(store, dimension, rec)) && modal && modal.mode !== 'new' && modal.record.id === rec.id) setModal(null);
  };

  return (
    <section className="grid-section">
      <div className="toolbar">
        <div>
          <h1>{dimension.label}</h1>
          {dimension.description && <p className="muted">{dimension.description}</p>}
          {store.can('configure') && (
            <Link to={`/config/${dimension.id}`} className="small">
              Open in Configuration
            </Link>
          )}
        </div>
        <div className="toolbar-actions">
          <input type="search" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button
            className={showFilters ? 'toggled' : undefined}
            onClick={() => setShowFilters((s) => !s)}
            disabled={columns.length === 0}
            title="Filter by column"
          >
            Filters{activeFilters > 0 && <span className="badge">{activeFilters}</span>}
          </button>
          {activeFilters > 0 && (
            <button className="link" onClick={() => setFilters({})}>
              Clear
            </button>
          )}
          {canEdit && (
            <button className="primary" onClick={() => setModal({ mode: 'new' })} disabled={!hasAttributes}>
              + New
            </button>
          )}
        </div>
      </div>

      {columns.length === 0 ? (
        <p className="empty">
          {hasAttributes ? (
            <>
              No attributes are shown in the grid. Tick "In grid" in <ConfigLink to={`/config/${dimension.id}`}>Configuration</ConfigLink>
              {canEdit && ', or open records with + New'}.
            </>
          ) : (
            <>
              This dimension has no attributes yet. Define them in <ConfigLink to={`/config/${dimension.id}`}>Configuration</ConfigLink>.
            </>
          )}
        </p>
      ) : (
        <div className="table-wrap">
          <table className="grid">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.id} onClick={() => toggleSort(c.id)} className="sortable">
                    {c.label}
                    {sort?.attrId === c.id && <span className="sort">{sort.dir === 1 ? ' ▲' : ' ▼'}</span>}
                  </th>
                ))}
                {canEdit && <th className="actions-col" />}
              </tr>
              {showFilters && (
                <tr className="filter-row">
                  {columns.map((c) => (
                    <th key={c.id}>
                      <FilterCell attr={c} filter={filters[c.id]} onChange={(f) => setFilter(c.id, f)} />
                    </th>
                  ))}
                  {canEdit && <th className="actions-col" />}
                </tr>
              )}
            </thead>
            <tbody>
              {rows.map(({ rec, values, cells }) => (
                <tr key={rec.id} onClick={() => setModal({ mode: 'view', record: rec })}>
                  {columns.map((c) => {
                    const content =
                      c.dataType === 'reference' ? (
                        <RichText value={formatValueRich(c, values[c.id], lookup)} />
                      ) : c.dataType === 'list' ? (
                        <ListCell attr={c} value={values[c.id]} lookup={lookup} />
                      ) : (
                        cells[c.id]
                      );
                    const inherited = inheritance.attributes.includes(c) && isEmpty(rec.values[c.id]) ? inheritance.resolve(c, null, rec.id) : undefined;
                    return (
                      <td key={c.id} className={c.dataType === 'integer' || c.dataType === 'decimal' ? 'num' : undefined}>
                        {inherited?.kind === 'inherited' ? (
                          <span className="inherited" title={`Inherited from ${titles(inherited.sources)}`}>
                            {content}
                          </span>
                        ) : inherited?.kind === 'conflict' ? (
                          <span
                            className="conflict"
                            title={`Parents disagree:\n${inherited.candidates.map((x) => `${formatValue(c, x.value, lookup)} from ${titles(x.sources)}`).join('\n')}`}
                          >
                            ⚠ conflict
                          </span>
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                  {canEdit && (
                    <td className="actions-col">
                      <button
                        className="link"
                        onClick={(e) => {
                          e.stopPropagation();
                          setModal({ mode: 'edit', record: rec });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="link danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          void remove(rec);
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr className="no-hover">
                  <td colSpan={columns.length + (canEdit ? 1 : 0)} className="empty">
                    {search || activeFilters ? 'No records match your search or filters.' : 'No records yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        {rows.length === total ? `${total} record(s)` : `${rows.length} of ${total} record(s)`}
        {matchedHidden.length > 0 && <> · some matched in hidden fields: {matchedHidden.join(', ')}</>}
      </p>

      <RecordDialog dimension={dimension} state={modal} onChange={setModal} />
    </section>
  );
}

const LIST_CELL_MAX = 3;

/** A list in a grid cell: its items rendered with the list template, the first few only; hover shows them all. */
function ListCell({ attr, value, lookup }: { attr: Attribute; value: Value | undefined; lookup: Lookup }) {
  const items = sortListItems(attr, listItems(value));
  if (items.length === 0) return null;
  const shown = items.slice(0, LIST_CELL_MAX);
  const full = items.map((i) => renderListItem(attr, i, lookup)).join(', ');
  return (
    <span title={full}>
      {shown.map((item, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <RichText value={renderListItemRich(attr, item, lookup)} />
        </span>
      ))}
      {items.length > LIST_CELL_MAX && <span className="muted"> +{items.length - LIST_CELL_MAX} more</span>}
    </span>
  );
}

/** Filter control for one column; the control depends on the column's data type. */
function FilterCell({ attr, filter, onChange }: { attr: Attribute; filter?: ColumnFilter; onChange(f: ColumnFilter): void }) {
  const { lookup } = useStore();
  const label = `Filter ${attr.label}`;

  switch (filterKind(attr)) {
    case 'text': {
      const q = filter?.kind === 'text' ? filter.q : '';
      return <input type="search" aria-label={label} placeholder="contains…" value={q} onChange={(e) => onChange({ kind: 'text', q: e.target.value })} />;
    }
    case 'list': {
      const f = filter?.kind === 'list' ? filter : { kind: 'list' as const, q: '', items: '' as const };
      return (
        <div className="filter-range">
          <select aria-label={`${label}: items`} value={f.items} onChange={(e) => onChange({ ...f, items: e.target.value as '' | 'some' | 'none' })}>
            <option value="">Any</option>
            <option value="some">Has items</option>
            <option value="none">Empty</option>
          </select>
          <input type="search" aria-label={label} placeholder="contains…" value={f.q} onChange={(e) => onChange({ ...f, q: e.target.value })} />
        </div>
      );
    }
    case 'range': {
      const f = filter?.kind === 'range' ? filter : { kind: 'range' as const };
      const type = attr.dataType === 'date' ? 'date' : 'number';
      return (
        <div className="filter-range">
          <input
            type={type}
            aria-label={`${label} from`}
            placeholder="from"
            value={f.min ?? ''}
            onChange={(e) => onChange({ ...f, min: e.target.value || undefined })}
          />
          <input
            type={type}
            aria-label={`${label} to`}
            placeholder="to"
            value={f.max ?? ''}
            onChange={(e) => onChange({ ...f, max: e.target.value || undefined })}
          />
        </div>
      );
    }
    case 'bool': {
      const value = filter?.kind === 'bool' ? filter.value : '';
      return (
        <select aria-label={label} value={value} onChange={(e) => onChange({ kind: 'bool', value: e.target.value as '' | 'yes' | 'no' })}>
          <option value="">Any</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select>
      );
    }
    case 'ref': {
      const value = filter?.kind === 'ref' ? filter.value : '';
      const ref = attr.reference;
      const target = ref && lookup.dimension(ref.targetDimensionId);
      const options = target
        ? [...lookup.recordsOf(target.id)].sort(compareRecords(target, lookup)).map((r) => ({ id: r.id, label: renderRecord(target, r, lookup) }))
        : [];
      return (
        <select aria-label={label} value={value} onChange={(e) => onChange({ kind: 'ref', value: e.target.value })}>
          <option value="">Any</option>
          <option value={EMPTY}>(empty)</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
  }
}
