import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_INFO, sortUsers } from '../domain/users';
import { useStore } from '../state/store';
import { useDismiss } from './useDismiss';

/** The signed-in user in the header; click to switch user (a stand-in for logging in as someone else). */
export function UserMenu() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const users = sortUsers(store.users);
  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Changes are logged under this user. Click to switch user."
        onClick={() => setOpen((o) => !o)}
      >
        <span className="user-name">{store.user.name}</span> <span className={`role-badge ${store.user.role}`}>{ROLE_INFO[store.user.role].label}</span> ▾
      </button>
      {open && (
        <div className="user-menu-list" role="menu">
          <div className="muted small user-menu-head">Switch user</div>
          {users.map((u) => (
            <button
              key={u.id}
              type="button"
              role="menuitemradio"
              aria-checked={u.id === store.user.id}
              className={u.id === store.user.id ? 'current' : undefined}
              title={ROLE_INFO[u.role].description}
              onClick={() => {
                store.switchUser(u.id);
                setOpen(false);
              }}
            >
              <span className="check">{u.id === store.user.id ? '✓' : ''}</span>
              <span className="name">{u.name}</span>
              <span className={`role-badge ${u.role}`}>{ROLE_INFO[u.role].label}</span>
            </button>
          ))}
          {store.can('manageUsers') && (
            <Link to="/users" className="user-menu-foot" onClick={() => setOpen(false)}>
              Manage users…
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
