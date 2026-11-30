import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { RequirePermission } from './components/RequirePermission';
import type { Permission } from './domain/users';
import { ConfigPage } from './features/config/ConfigPage';
import { HierarchyPage } from './features/hierarchy/HierarchyPage';
import { LogPage } from './features/log/LogPage';
import { MaintenancePage } from './features/maintenance/MaintenancePage';
import { UsersPage } from './features/users/UsersPage';

/** A page only users with the permission may see (others go to Maintenance). */
const guard = (permission: Permission, page: ReactNode) => <RequirePermission permission={permission}>{page}</RequirePermission>;

/** Layout and routes. The header is in components/Header.tsx; each page in features/. */
export function App() {
  const { pathname } = useLocation();
  return (
    <div className="app">
      <Header />
      {/* a crash shows an error screen for this page only; navigating elsewhere starts fresh */}
      <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={<Navigate to="/data" replace />} />
          <Route path="/data" element={<MaintenancePage />} />
          <Route path="/data/:dimId" element={<MaintenancePage />} />
          <Route path="/hierarchy" element={<HierarchyPage />} />
          <Route path="/log" element={guard('viewLog', <LogPage />)} />
          <Route path="/config" element={guard('configure', <ConfigPage />)} />
          <Route path="/config/:dimId" element={guard('configure', <ConfigPage />)} />
          <Route path="/users" element={guard('manageUsers', <UsersPage />)} />
          <Route path="*" element={<Navigate to="/data" replace />} />
        </Routes>
      </ErrorBoundary>
    </div>
  );
}
