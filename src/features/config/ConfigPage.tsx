import { Link, NavLink, useParams } from 'react-router-dom';
import { useStore } from '../../state/store';
import { DimensionEditor } from './DimensionEditor';

export function ConfigPage() {
  const { dimId } = useParams();
  const { data, lookup } = useStore();
  const dims = [...data.dimensions].sort((a, b) => a.label.localeCompare(b.label));
  const current = dimId ? lookup.dimension(dimId) : undefined;

  return (
    <div className="page">
      <aside className="sidebar">
        <h3>Dimensions</h3>
        {dims.map((d) => (
          <NavLink key={d.id} to={`/config/${d.id}`}>
            <span>{d.label}</span>
            <span className="count" title="attributes">
              {d.attributes.length}
            </span>
          </NavLink>
        ))}
        <Link to="/config/new" className="new-link">
          + New dimension
        </Link>
      </aside>
      <main className="content">
        {dimId === 'new' ? (
          <DimensionEditor key="new" />
        ) : current ? (
          <DimensionEditor key={current.id} original={current} />
        ) : dimId ? (
          <p className="empty">Dimension not found.</p>
        ) : (
          <p className="empty">Select a dimension to configure, or create a new one.</p>
        )}
      </main>
    </div>
  );
}
