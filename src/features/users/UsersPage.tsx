import { useState } from 'react';
import { newId } from '../../domain/types';
import { ROLE_INFO, ROLES, sortUsers, validateUserChange, type Role, type User } from '../../domain/users';
import { useStore } from '../../state/store';

/** Users and their roles (admins only). Each row saves on its own; the rules are in validateUserChange. */
export function UsersPage() {
  const store = useStore();
  const users = sortUsers(store.users);

  return (
    <div className="page">
      <main className="content users-page">
        <div className="toolbar">
          <div>
            <h1>Users</h1>
            <p className="muted">Who can use the app and what they may do. Until there is a login, switch between users with the menu at the top right.</p>
          </div>
        </div>

        <section className="card role-legend">
          {ROLES.map((r) => (
            <div key={r}>
              <span className={`role-badge ${r}`}>{ROLE_INFO[r].label}</span> <span className="muted small">{ROLE_INFO[r].description}</span>
            </div>
          ))}
        </section>

        <div className="table-wrap">
          <table className="grid users-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th className="actions-col" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <UserRow key={u.id} user={u} />
              ))}
              <UserRow key={`new-${store.users.length}`} />
            </tbody>
          </table>
        </div>
        <p className="muted small">{store.users.length} user(s). Deleting a user keeps their name in the Log.</p>
      </main>
    </div>
  );
}

/** One editable user; without `user` it's the "new user" row. */
function UserRow({ user }: { user?: User }) {
  const store = useStore();
  const [draft, setDraft] = useState<User>(() => user ?? { id: newId('usr'), name: '', role: 'editor' });
  const [error, setError] = useState<string | null>(null);
  const isNew = !user;
  const dirty = isNew ? draft.name.trim() !== '' : draft.name.trim() !== user.name || draft.role !== user.role;
  const isMe = user?.id === store.user.id;

  const save = async () => {
    const errors = validateUserChange(store.users, draft, store.user.id);
    if (errors.length) return setError(errors.join(' '));
    try {
      await store.saveUser(draft);
      setDraft((d) => ({ ...d, name: d.name.trim() })); // the repository saves the trimmed name
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const remove = async () => {
    if (!user) return;
    const errors = validateUserChange(store.users, user, store.user.id, true);
    if (errors.length) return setError(errors.join(' '));
    if (!confirm(`Delete user "${user.name}"?`)) return;
    try {
      await store.deleteUser(user.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <tr className={isNew ? 'no-hover new-row' : 'no-hover'}>
      <td>
        <input
          aria-label="Name"
          value={draft.name}
          placeholder={isNew ? 'New user name…' : undefined}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && dirty && void save()}
        />
        {error && <div className="error">{error}</div>}
      </td>
      <td>
        <select
          aria-label="Role"
          value={draft.role}
          onChange={(e) => setDraft({ ...draft, role: e.target.value as Role })}
          title={ROLE_INFO[draft.role].description}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_INFO[r].label}
            </option>
          ))}
        </select>
      </td>
      <td className="actions-col">
        {dirty && (
          <>
            <button type="button" className="primary" onClick={() => void save()}>
              {isNew ? 'Add' : 'Save'}
            </button>
            {!isNew && (
              <button type="button" className="link" onClick={() => (setDraft(user), setError(null))}>
                Cancel
              </button>
            )}
          </>
        )}
        {isMe && !dirty && (
          <span className="muted small" title="You can't delete yourself or switch to yourself">
            you
          </span>
        )}
        {!isNew && !dirty && !isMe && (
          <>
            <button type="button" className="link" onClick={() => store.switchUser(user.id)} title="Use the app as this user">
              Switch to
            </button>
            <button type="button" className="link danger" onClick={() => void remove()}>
              Delete
            </button>
          </>
        )}
      </td>
    </tr>
  );
}
