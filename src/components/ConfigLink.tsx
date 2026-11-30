import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../state/store';

/** A link into Configuration for users who may configure; plain text for everyone else. */
export function ConfigLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const { can } = useStore();
  return can('configure') ? (
    <Link to={to} className={className}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}
