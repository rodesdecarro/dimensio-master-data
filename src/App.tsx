import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NavArrows } from './components/NavArrows';
import { RequirePermission } from './components/RequirePermission';
import { UserMenu } from './components/UserMenu';
import { useDismiss } from './components/useDismiss';
import type { AppData } from './domain/types';
import { ConfigPage } from './features/config/ConfigPage';
import { HierarchyPage } from './features/hierarchy/HierarchyPage';
import { LogPage } from './features/log/LogPage';
import { MaintenancePage } from './features/maintenance/MaintenancePage';
import { UsersPage } from './features/users/UsersPage';
import { useStore } from './state/store';

export function App() {
  const store = useStore();
  const { can } = store;
  const { pathname } = useLocation();
  const fileInput = useRef<HTMLInputElement>(null);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(store.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `masterdata-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as AppData;
      if (!Array.isArray(parsed.dimensions) || !Array.isArray(parsed.records)) throw new Error('Expected { dimensions: [], records: [] }');
      if (!confirm(`Replace all current data with ${parsed.dimensions.length} dimension(s) and ${parsed.records.length} record(s)?`)) return;
      await store.replaceAll(parsed, `Imported ${file.name}`);
    } catch (e) {
      alert(`Import failed: ${(e as Error).message}`);
    }
  };

  // Defined once, shown in the header on wide screens and in the ☰ menu on narrow ones (see .topbar in styles.css).
  const tabs = (
    <>
      <NavLink to="/data">Maintenance</NavLink>
      <NavLink to="/hierarchy">Hierarchy</NavLink>
      {can('configure') && <NavLink to="/config">Configuration</NavLink>}
      {can('viewLog') && <NavLink to="/log">Log</NavLink>}
      {can('manageUsers') && <NavLink to="/users">Users</NavLink>}
    </>
  );
  const dataActions = (
    <>
      <button onClick={exportJson}>Export JSON</button>
      {can('configure') && (
        <>
          <button onClick={() => fileInput.current?.click()}>Import JSON</button>
          <button
            onClick={() => {
              if (confirm('Reset all data to the demo seed? Current data will be lost.')) void store.resetToSeed();
            }}
          >
            Reset demo
          </button>
        </>
      )}
    </>
  );

  return (
    <div className="app">
      <header className="topbar">
        <NavArrows />
        <span className="brand">Master Data</span>
        <nav className="topbar-tabs">{tabs}</nav>
        <div className="topbar-actions">
          <UserMenu />
          <span className="topbar-data">{dataActions}</span>
          <HeaderMenu tabs={tabs} actions={dataActions} />
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = '';
            }}
          />
        </div>
      </header>
      {/* a crash shows an error screen for this page only; navigating elsewhere starts fresh */}
      <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={<Navigate to="/data" replace />} />
          <Route path="/data" element={<MaintenancePage />} />
          <Route path="/data/:dimId" element={<MaintenancePage />} />
          <Route path="/hierarchy" element={<HierarchyPage />} />
          <Route
            path="/log"
            element={
              <RequirePermission permission="viewLog">
                <LogPage />
              </RequirePermission>
            }
          />
          <Route
            path="/config"
            element={
              <RequirePermission permission="configure">
                <ConfigPage />
              </RequirePermission>
            }
          />
          <Route
            path="/config/:dimId"
            element={
              <RequirePermission permission="configure">
                <ConfigPage />
              </RequirePermission>
            }
          />
          <Route
            path="/users"
            element={
              <RequirePermission permission="manageUsers">
                <UsersPage />
              </RequirePermission>
            }
          />
          <Route path="*" element={<Navigate to="/data" replace />} />
        </Routes>
      </ErrorBoundary>
    </div>
  );
}

/**
 * The ☰ menu for narrow windows: holds what no longer fits in the header. The data actions move here first,
 * then the tabs (CSS decides which section shows; the button itself is hidden on wide screens).
 */
function HeaderMenu({ tabs, actions }: { tabs: ReactNode; actions: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  return (
    <div className="header-menu" ref={ref}>
      <button
        type="button"
        className="header-menu-button"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Menu"
        onClick={() => setOpen((o) => !o)}
      >
        ☰
      </button>
      {open && (
        // any click on a link or button inside closes the menu
        <div className="header-menu-list" role="menu" onClick={(e) => (e.target as HTMLElement).closest('a, button') && close()}>
          <nav className="header-menu-tabs">{tabs}</nav>
          <div className="header-menu-actions">{actions}</div>
        </div>
      )}
    </div>
  );
}
