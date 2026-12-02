import { useCallback, useRef, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { downloadJson, parseDataFile } from '../data/dataFile';
import { configurationProblems } from '../domain/integrity';
import { useStore } from '../state/store';
import { NavArrows } from './NavArrows';
import { useDismiss } from './useDismiss';
import { UserMenu } from './UserMenu';

/**
 * The top bar: back/forward, title, tabs, user menu and the data actions (Export / Import / Reset demo).
 * Tabs and actions are defined once and shown either in the bar or, on narrow windows, in the ☰ menu
 * (CSS decides which; see .topbar in styles.css). Everything follows the signed-in user's permissions.
 */
export function Header() {
  const store = useStore();
  const { can } = store;
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (file: File) => {
    try {
      const data = parseDataFile(await file.text()); // refuses a broken file
      // configuration problems don't stop the import (they show up in Configuration), but the user should know
      const problems = configurationProblems(data);
      const list = problems.slice(0, 8).join('\n• ') + (problems.length > 8 ? '\n…' : '');
      const note = problems.length ? `\n\nThe file's configuration has ${problems.length} problem(s), to fix in Configuration afterwards:\n• ${list}` : '';
      if (!confirm(`Replace all current data with ${data.dimensions.length} dimension(s) and ${data.records.length} record(s)?${note}`)) return;
      await store.replaceAll(data, `Imported ${file.name}`);
    } catch (e) {
      alert(`Import failed: ${(e as Error).message}`);
    }
  };

  const tabs = (
    <>
      <NavLink to="/data">Maintenance</NavLink>
      <NavLink to="/hierarchy">Hierarchy</NavLink>
      {can('configure') && <NavLink to="/config">Configuration</NavLink>}
      {can('viewLog') && <NavLink to="/log">Log</NavLink>}
      {can('manageUsers') && <NavLink to="/users">Users</NavLink>}
    </>
  );
  const actions = (
    <>
      <button onClick={() => downloadJson(store.data)}>Export JSON</button>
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
    <header className="topbar">
      <NavArrows />
      <NavLink to="/data" className="brand" aria-label="Dimensio home">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" />
          <path d="M16 6.5 25 11.25v9.5L16 25.5 7 20.75v-9.5zM7 11.25 16 16l9-4.75M16 16v9.5" />
        </svg>
        Dimensio
      </NavLink>
      <nav className="topbar-tabs">{tabs}</nav>
      <div className="topbar-actions">
        <UserMenu />
        <span className="topbar-data">{actions}</span>
        <HeaderMenu tabs={tabs} actions={actions} />
        {/* one file picker for Import JSON, wherever the button is shown */}
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importFile(f);
            e.target.value = '';
          }}
        />
      </div>
    </header>
  );
}

/**
 * The ☰ menu for narrow windows: holds what no longer fits in the bar. The data actions move here first,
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
