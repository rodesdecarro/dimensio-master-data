import type { User } from '../domain/users';

/**
 * Who is "signed in". There is no login yet: the header's user menu switches between the users of the Users screen,
 * and the choice is remembered in this browser. Replace this with the identity from your auth provider (and have
 * the backend take it from its session, not from the client) when authentication is added.
 */
const SESSION_KEY = 'masterdata.session.v1';

export function sessionUserId(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function setSessionUserId(id: string) {
  localStorage.setItem(SESSION_KEY, id);
}

/** The signed-in user: the remembered one, or (if it was deleted) the first admin. */
export function pickUser(users: User[], id: string | null): User {
  return users.find((u) => u.id === id) ?? users.find((u) => u.role === 'admin') ?? users[0];
}
