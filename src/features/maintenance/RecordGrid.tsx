import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfigLink } from '../../components/ConfigLink';
import { useVisibleRange } from '../../components/useVisibleRange';
import { isActive, type ColumnFilter, type Filters } from '../../domain/filter';
import { inGrid, sortedAttributes, type DataRecord, type Dimension } from '../../domain/types';
import { useStore } from '../../state/store';
import { FilterCell } from './grid/FilterCell';
import { GridCell } from './grid/GridCell';
import { useGridRows, type GridSort } from './grid/useGridRows';
import { deleteRecordChecked, RecordDialog, type DialogState } from './RecordDialog';

/** Height of one grid row in px. Rows are one line high, so only the ones on screen need rendering. */
const ROW_HEIGHT = 40;

/**
 * A column's minimum width, from its longest value (capped: longer values end in "…"). Only the rows on screen are
 * rendered, so without it columns would change width while scrolling.
 */
const columnWidth = (chars: number) => `${(Math.min(chars, 32) * 0.4 + 1.5).toFixed(1)}rem`;

/** The maintenance grid of one dimension: toolbar (search, filters, + New), the table and the record dialog. Parts in ./grid/. */
export function RecordGrid({ dimension }: { dimension: Dimension }) {
  const store = useStore();
  const { lookup } = store;
  const canEdit = store.can('editData');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<GridSort>(null);
  const [params, setParams] = useSearchParams();
  // ?record=<id> (links from the Log and the hierarchy) opens that record. Following such a link always mounts a
  // fresh grid (MaintenancePage keys it by dimension, and the links come from other pages), so reading it once is enough.
  const [modal, setModal] = useState<DialogState>(() => {
    const id = params.get('record');
    const rec = id ? lookup.record(id) : undefined;
    return rec?.dimensionId === dimension.id ? { mode: 'view', record: rec } : null;
  });
  const [filters, setFilters] = useState<Filters>({});
  const [showFilters, setShowFilters] = useState(false);

  // then drop the parameter, so reloading or going back doesn't reopen the dialog
  useEffect(() => {
    if (!params.has('record')) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.delete('record');
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  // Columns are the attributes marked "In grid" in Configuration (default: all but lists).
  // Search looks at every attribute, so hidden ones (e.g. list contents) can still be found.
  const attributes = useMemo(() => sortedAttributes(dimension), [dimension]);
  const columns = useMemo(() => attributes.filter(inGrid), [attributes]);
  const hasAttributes = dimension.attributes.length > 0;
  const activeFilters = columns.filter((c) => isActive(filters[c.id])).length;
  const total = lookup.recordsOf(dimension.id).length;
  const inheritance = lookup.inheritance(dimension);
  const { rows, matchedHidden, longest } = useGridRows({ dimension, lookup, attributes, columns, search, filters, sort });

  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const { start, end } = useVisibleRange(bodyRef, rows.length, ROW_HEIGHT);
  const colSpan = columns.length + (canEdit ? 1 : 0);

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
                  <th key={c.id} onClick={() => toggleSort(c.id)} className="sortable" style={{ minWidth: columnWidth(longest[c.id]) }}>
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
            <tbody ref={bodyRef}>
              {start > 0 && <Spacer height={start * ROW_HEIGHT} colSpan={colSpan} />}
              {rows.slice(start, end).map((row) => (
                <tr key={row.rec.id} style={{ height: ROW_HEIGHT }} onClick={() => setModal({ mode: 'view', record: row.rec })}>
                  {columns.map((c) => (
                    <GridCell key={c.id} attr={c} row={row} lookup={lookup} inheritance={inheritance} />
                  ))}
                  {canEdit && (
                    <td className="actions-col">
                      <button
                        className="link"
                        onClick={(e) => {
                          e.stopPropagation();
                          setModal({ mode: 'edit', record: row.rec });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="link danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          void remove(row.rec);
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {end < rows.length && <Spacer height={(rows.length - end) * ROW_HEIGHT} colSpan={colSpan} />}
              {rows.length === 0 && (
                <tr className="no-hover">
                  <td colSpan={colSpan} className="empty">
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

/** Stands in for the rows above or below the screen, so the scrollbar matches the whole list. */
function Spacer({ height, colSpan }: { height: number; colSpan: number }) {
  return (
    <tr className="spacer no-hover" aria-hidden>
      <td colSpan={colSpan} style={{ height }} />
    </tr>
  );
}
