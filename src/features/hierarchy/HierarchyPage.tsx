import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RecordDialog, type DialogState } from '../maintenance/RecordDialog';
import { ancestorsOf, buildHierarchy, countNodes, findCycles, flattenTree, hierarchyId, hierarchyOptions, type TreeNode } from '../../domain/hierarchy';
import { ConfigLink } from '../../components/ConfigLink';
import { RichText } from '../../components/RichText';
import { SearchSelect } from '../../components/SearchSelect';
import type { Lookup } from '../../domain/dataIndex';
import { compareRecords, displayTemplateOf, plainText, recordName, renderListItemRich, renderRecord, renderRecordRich } from '../../domain/template';
import { listFields } from '../../domain/types';
import { useStore } from '../../state/store';

/**
 * The trees of one hierarchy, rebuilt only when the data or the selection (passed as ids) changes.
 * `fullTree` feeds the "Top node" picker. With a top node, `roots` is built again from it rather than cut out of the
 * whole tree, because loop markers depend on where the walk starts.
 * Children follow the list's "Order items by"; top-level records the dimension's "Order by".
 */
function useTrees(lookup: Lookup, dimId: string | undefined, hId: string | undefined, topId: string | undefined) {
  return useMemo(() => {
    const dim = dimId ? lookup.dimension(dimId) : undefined;
    const h = dim && hierarchyOptions(dim).find((o) => hierarchyId(o) === hId);
    if (!dim || !h) return { fullTree: [], roots: [] };
    const options = { orderFieldId: h.list.list?.sortBy, compareRoots: compareRecords(dim, lookup) };
    const fullTree = buildHierarchy(lookup.data, dim.id, h, options);
    return { fullTree, roots: topId ? buildHierarchy(lookup.data, dim.id, h, { ...options, topId }) : fullTree };
  }, [lookup, dimId, hId, topId]);
}

/**
 * Tree view of a self-referencing list, e.g. Entity › Children.Child_Entity.
 * Everything about how it looks comes from Configuration:
 *  - top-level nodes: the dimension's display template and "Order by"
 *  - children: the list's display template (e.g. "{Child_Entity}" or "{Multiplier} {Child_Account}") and "Order items by"
 * Optionally starts from a chosen top node instead of the whole dataset.
 * Selections live in the URL (?dim=&h=&top=) so the view survives reloads and can be bookmarked.
 */
export function HierarchyPage() {
  const { data, lookup, can } = useStore();
  const [params, setParams] = useSearchParams();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const dims = [...data.dimensions].sort((a, b) => a.label.localeCompare(b.label));
  const withHierarchies = dims.filter((d) => hierarchyOptions(d).length > 0);
  const dim = dims.find((d) => d.id === params.get('dim') && hierarchyOptions(d).length) ?? withHierarchies[0];
  const options = dim ? hierarchyOptions(dim) : [];
  const h = options.find((o) => hierarchyId(o) === params.get('h')) ?? options[0];

  const [dialog, setDialog] = useState<DialogState>(null);

  /** `step: true` adds a history entry (so the Back arrow returns to the previous view); otherwise the URL is replaced. */
  const update = (patch: Record<string, string | null>, step = false) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null) next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace: !step },
    );

  const topParam = params.get('top');
  const found = topParam ? lookup.record(topParam) : undefined;
  const top = dim && found?.dimensionId === dim.id ? found : undefined;

  const { fullTree, roots } = useTrees(lookup, dim?.id, h && hierarchyId(h), top?.id);
  const path = top && dim && h ? ancestorsOf(data, dim.id, h, top.id) : [];
  const focus = (id: string | null) => {
    update({ top: id }, true); // changing the top node is a navigation step
    setCollapsed(new Set());
  };

  const parentKeys = (nodes: TreeNode[], prefix = ''): string[] =>
    nodes.flatMap((n) => {
      const key = `${prefix}/${n.record.id}`;
      return n.children.length ? [key, ...parentKeys(n.children, key)] : [];
    });
  const toggle = (key: string) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  if (!dim || !h)
    return (
      <div className="page">
        <main className="content">
          <p className="empty">
            No hierarchies defined yet. In <ConfigLink to="/config">Configuration</ConfigLink>, add a List attribute with a Reference item field that points to
            its own dimension (e.g. Entity › Children with Child_Entity).
          </p>
        </main>
      </div>
    );

  const label = (n: TreeNode) => (n.link ? renderListItemRich(h.list, n.link, lookup) : renderRecordRich(dim, n.record, lookup));
  const orderField = listFields(h.list).find((f) => f.id === h.list.list?.sortBy);
  const rootOrder = dim.attributes.find((a) => a.id === dim.sortBy);
  const name = (id: string) => recordName(id, lookup);
  const cycles = findCycles(roots);
  const loopsAllowed = !!h.field.reference?.allowCycles; // configured on the reference field: loops are valid data (graph)

  const renderNodes = (nodes: TreeNode[], prefix = ''): ReactNode => (
    <ul className="tree">
      {nodes.map((n) => {
        const key = `${prefix}/${n.record.id}`;
        const open = !collapsed.has(key);
        return (
          <li key={key}>
            <div className="tree-row">
              {n.cycle ? (
                <span className={loopsAllowed ? 'tree-leaf cycle allowed' : 'tree-leaf cycle'} aria-hidden>
                  ↻
                </span>
              ) : n.children.length ? (
                <button type="button" className="tree-toggle" onClick={() => toggle(key)} aria-expanded={open} title={open ? 'Collapse' : 'Expand'}>
                  {open ? '▾' : '▸'}
                </button>
              ) : (
                <span className="tree-leaf" />
              )}
              {(() => {
                const l = label(n);
                return (
                  <button type="button" className="tree-label" title="Open details" onClick={() => setDialog({ mode: 'view', record: n.record })}>
                    {plainText(l) ? <RichText value={l} /> : <em className="muted">(empty)</em>}
                  </button>
                );
              })()}
              {n.cycle &&
                (loopsAllowed ? (
                  <span className="repeat-badge" title={`Loop: ${n.cycle.map(name).join(' → ')}. Allowed by configuration; not expanded again.`}>
                    repeats · not expanded
                  </span>
                ) : (
                  <span className="cycle-badge" title={`Circular reference: ${n.cycle.map(name).join(' → ')}. Not expanded further.`}>
                    circular reference
                  </span>
                ))}
              {n.children.length > 0 && !open && <span className="muted small">({countNodes(n.children)})</span>}
              {n.children.length > 0 && n.record.id !== top?.id && (
                <button type="button" className="tree-focus link small" onClick={() => focus(n.record.id)} title="Show only this node and what's below it">
                  Focus
                </button>
              )}
            </div>
            {open && n.children.length > 0 && renderNodes(n.children, key)}
          </li>
        );
      })}
    </ul>
  );

  // Top node picker: every node in tree order, indented by depth (also while searching, so matches keep their place)
  const topOptions = flattenTree(fullTree).map(({ record, depth }) => {
    const rich = renderRecordRich(dim, record, lookup);
    return { id: record.id, label: plainText(rich), rich, depth };
  });

  return (
    <div className="page">
      <main className="content">
        <div className="toolbar">
          <h1>Hierarchy</h1>
          <div className="toolbar-actions">
            <button onClick={() => setCollapsed(new Set())}>Expand all</button>
            <button onClick={() => setCollapsed(new Set(parentKeys(roots)))}>Collapse all</button>
          </div>
        </div>

        <section className="card hierarchy-controls">
          <label className="mini">
            Dimension
            <SearchSelect
              options={withHierarchies.map((d) => ({ id: d.id, label: d.label }))}
              value={dim.id}
              onChange={(id) => id && update({ dim: id, h: null, top: null })}
            />
          </label>
          <label className="mini">
            Hierarchy
            <SearchSelect
              options={options.map((o) => ({ id: hierarchyId(o), label: `${o.list.key}.${o.field.key}` }))}
              value={hierarchyId(h)}
              onChange={(id) => id && update({ h: id, top: null })}
            />
          </label>
          <label className="mini top-node">
            Top node
            <SearchSelect options={topOptions} value={top?.id ?? null} onChange={(id) => focus(id)} placeholder="All (full hierarchy)" clearable />
          </label>
          <div className="hierarchy-config muted small">
            <div>
              Top level: <code>{displayTemplateOf(dim) || '—'}</code>, ordered by {rootOrder?.label ?? 'display text'}
            </div>
            <div>
              Children: <code>{h.list.list?.displayTemplate?.trim() || 'all fields'}</code>, ordered by {orderField?.label ?? 'entry order'}
            </div>
            {can('configure') && <Link to={`/config/${dim.id}`}>Change in Configuration</Link>}
          </div>
        </section>

        {top && (
          <nav className="breadcrumb" aria-label="Position in the hierarchy">
            <button type="button" className="link" onClick={() => focus(null)}>
              All
            </button>
            {path.map((r) => (
              <span key={r.id}>
                <span className="muted"> › </span>
                <button type="button" className="link" onClick={() => focus(r.id)}>
                  <RichText value={renderRecordRich(dim, r, lookup)} />
                </button>
              </span>
            ))}
            <span className="muted"> › </span>
            <strong>
              <RichText value={renderRecordRich(dim, top, lookup)} />
            </strong>
          </nav>
        )}

        {cycles.length > 0 && loopsAllowed && (
          <p className="muted small loops-note">
            ↻ {cycles.length} loop(s) — allowed for {h.list.key}.{h.field.key}, so this isn't an error. Records that repeat on their own path are shown once
            more but not expanded again.
          </p>
        )}
        {cycles.length > 0 && !loopsAllowed && (
          <div className="issue error cycle-banner">
            <strong>{cycles.length === 1 ? 'Circular reference found' : `${cycles.length} circular references found`}</strong> — {h.list.key}.{h.field.key}{' '}
            doesn't allow loops. The record that closes the loop is marked ↻ and not expanded further. Remove one of the links to fix it (saving an affected
            record is blocked until then), or allow circular references on {h.field.key} in <ConfigLink to={`/config/${dim.id}`}>Configuration</ConfigLink>:
            <ul>
              {cycles.map((c) => {
                const fixIn = c[c.length - 2]; // the record whose list contains the link that closes the loop
                return (
                  <li key={c.join('>')}>
                    {c.map(name).join(' → ')} <Link to={`/data/${dim.id}?record=${fixIn}`}>open {name(fixIn)}</Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <section className="card tree-card">{roots.length ? renderNodes(roots) : <p className="muted">No {dim.label} records yet.</p>}</section>
        <p className="muted small">
          {top
            ? `${countNodes(roots)} node(s) from ${renderRecord(dim, top, lookup)} down.`
            : `${lookup.recordsOf(dim.id).length} record(s), ${roots.length} at the top level.`}{' '}
          A record with several parents appears under each.
        </p>
        <RecordDialog dimension={dim} state={dialog} onChange={setDialog} />
      </main>
    </div>
  );
}
