import { Link, Navigate, NavLink, useParams } from 'react-router-dom';
import { useStore } from '../../state/store';
import { RecordGrid } from './RecordGrid';

export function MaintenancePage() {
  const { dimId } = useParams();
  const { data, lookup, can } = useStore();
  const dims = [...data.dimensions].sort((a, b) => a.label.localeCompare(b.label));
  const current = dimId ? lookup.dimension(dimId) : undefined;

  if (!dimId && dims.length) return <Navigate to={`/data/${dims[0].id}`} replace />;

  return (
    <div className="page">
      <aside className="sidebar">
        <h3>Dimensions</h3>
        {dims.map((d) => (
          <NavLink key={d.id} to={`/data/${d.id}`}>
            <span>{d.label}</span>
            <span className="count">{lookup.recordsOf(d.id).length}</span>
          </NavLink>
        ))}
        {dims.length === 0 && <p className="muted small">None yet.</p>}
      </aside>
      <main className="content">
        {current ? (
          <RecordGrid key={current.id} dimension={current} />
        ) : (
          <p className="empty">
            {dims.length ? (
              'Dimension not found.'
            ) : (
              <>
                No dimensions defined.
                {can('configure') && (
                  <>
                    {' '}
                    <Link to="/config/new">Create one</Link>.
                  </>
                )}
              </>
            )}
          </p>
        )}
      </main>
    </div>
  );
}
