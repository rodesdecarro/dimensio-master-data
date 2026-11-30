import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { Permission } from '../domain/users';
import { useStore } from '../state/store';

/** Shows the page only to users with the permission; everyone else goes to Maintenance (e.g. after switching to a viewer). */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  return useStore().can(permission) ? <>{children}</> : <Navigate to="/data" replace />;
}
