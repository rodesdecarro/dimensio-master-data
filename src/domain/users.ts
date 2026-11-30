/**
 * Users and what they may do. There is no login yet: the header's user menu switches between users
 * (a stand-in for signing in). A backend must check the same permissions with the user from its own session.
 */

export const ROLES = ['viewer', 'editor', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  name: string;
  role: Role;
}

export type Permission =
  | 'editData' // create, edit, delete records
  | 'viewLog' // the Log tab and record history
  | 'configure' // the Configuration tab, import and reset
  | 'manageUsers'; // the Users tab

export const ROLE_INFO: Record<Role, { label: string; description: string; permissions: Permission[] }> = {
  viewer: { label: 'Viewer', description: 'Read only: sees Maintenance and Hierarchy.', permissions: [] },
  editor: {
    label: 'Editor',
    description: 'Also creates, edits and deletes records, and sees the Log. No Configuration.',
    permissions: ['editData', 'viewLog'],
  },
  admin: {
    label: 'Admin',
    description: 'Everything, including Configuration, import / reset and Users.',
    permissions: ['editData', 'viewLog', 'configure', 'manageUsers'],
  },
};

export function can(user: User | undefined, permission: Permission): boolean {
  return !!user && (ROLE_INFO[user.role]?.permissions.includes(permission) ?? false);
}

/** Admins first, then editors, then viewers; by name within a role. */
export function sortUsers(users: User[]): User[] {
  return [...users].sort((a, b) => ROLES.indexOf(b.role) - ROLES.indexOf(a.role) || a.name.localeCompare(b.name));
}

/** The users a new installation starts with: the default admin plus one user per other role to try them out. */
export const DEFAULT_USERS: User[] = [
  { id: 'default', name: 'Default user', role: 'admin' },
  { id: 'demo_editor', name: 'Data editor', role: 'editor' },
  { id: 'demo_viewer', name: 'Read-only user', role: 'viewer' },
];

/**
 * Problems with saving `user` (new or changed) into `users`, or with deleting it (`deleting`). Empty = OK.
 * `actingUserId` is who makes the change: nobody can delete or demote themselves out of the Users screen by accident.
 */
export function validateUserChange(users: User[], user: User, actingUserId: string, deleting = false): string[] {
  const errors: string[] = [];
  const others = users.filter((u) => u.id !== user.id);
  if (!deleting) {
    if (!user.name.trim()) errors.push('Name is required.');
    else if (others.some((u) => u.name.trim().toLowerCase() === user.name.trim().toLowerCase()))
      errors.push(`Another user is already called "${user.name.trim()}".`);
    if (!ROLES.includes(user.role)) errors.push('Choose a role.');
  }
  const remainsAdmin = !deleting && user.role === 'admin';
  if (!remainsAdmin && !others.some((u) => u.role === 'admin') && users.some((u) => u.id === user.id && u.role === 'admin'))
    errors.push('There must be at least one admin.');
  if (user.id === actingUserId) {
    if (deleting) errors.push("You can't delete yourself.");
    else if (user.role !== 'admin' && users.find((u) => u.id === user.id)?.role === 'admin')
      errors.push("You can't remove your own admin role; ask another admin.");
  }
  return errors;
}

/** Log summary of a user change, e.g. ["Role: Editor → Admin"]. */
export function describeUserChange(before: User | undefined, after: User | undefined): string[] {
  if (!before && after) return [`Created as ${ROLE_INFO[after.role].label}`];
  if (before && !after) return [`Deleted (was ${ROLE_INFO[before.role].label})`];
  if (!before || !after) return [];
  const notes: string[] = [];
  if (before.name !== after.name) notes.push(`Name: ${before.name} → ${after.name}`);
  if (before.role !== after.role) notes.push(`Role: ${ROLE_INFO[before.role].label} → ${ROLE_INFO[after.role].label}`);
  return notes;
}
