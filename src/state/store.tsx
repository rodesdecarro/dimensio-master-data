import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MasterDataRepository } from '../data/repository';
import { seedData } from '../data/seed';
import type { AuditEntry, ChangeContext } from '../domain/audit';
import { makeLookup, type Lookup } from '../domain/dataIndex';
import type { AppData, DataRecord, Dimension } from '../domain/types';
import { can, type Permission, type User } from '../domain/users';
import { pickUser, sessionUserId, setSessionUserId } from './session';

interface Store {
  data: AppData;
  lookup: Lookup;
  /** audit log, newest first */
  log: AuditEntry[];
  /** the signed-in user (switched with the header's user menu until there is a real login) */
  user: User;
  users: User[];
  /** may the signed-in user do this? (the repository checks it again on every change) */
  can(permission: Permission): boolean;
  switchUser(id: string): void;
  saveDimensions(dims: Dimension[]): Promise<void>;
  deleteDimension(id: string): Promise<void>;
  /** returns the record as stored (with createdBy/updatedBy etc.) */
  saveRecord(rec: DataRecord): Promise<DataRecord>;
  deleteRecord(id: string): Promise<void>;
  replaceAll(data: AppData, reason: string): Promise<void>;
  resetToSeed(): Promise<void>;
  saveUser(user: User): Promise<void>;
  deleteUser(id: string): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

async function load(repo: MasterDataRepository) {
  const [data, log, users] = await Promise.all([repo.loadAll(), repo.loadLog(), repo.loadUsers()]);
  return { data, log, users };
}

export function StoreProvider({ repo, children }: { repo: MasterDataRepository; children: ReactNode }) {
  const [state, setState] = useState<{ data: AppData; log: AuditEntry[]; users: User[] } | null>(null);
  const [userId, setUserId] = useState(sessionUserId);
  const refresh = useCallback(async () => setState(await load(repo)), [repo]);

  // first load; `cancelled` stops a stale load (e.g. React's development double-run) from overwriting a newer one
  useEffect(() => {
    let cancelled = false;
    void load(repo).then((loaded) => {
      if (!cancelled) setState(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  const store = useMemo<Store | null>(() => {
    if (!state) return null;
    const user = pickUser(state.users, userId);
    const ctx = (): ChangeContext => ({ userId: user.id, userName: user.name });
    const run =
      <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
      async (...args: A) => {
        try {
          return await fn(...args);
        } finally {
          await refresh(); // also after a failure, so the screen shows what is actually stored
        }
      };
    return {
      data: state.data,
      log: state.log,
      lookup: makeLookup(state.data),
      user,
      users: state.users,
      can: (p) => can(user, p),
      switchUser: (id) => {
        setSessionUserId(id);
        setUserId(id);
      },
      saveDimensions: run((d: Dimension[]) => repo.saveDimensions(d, ctx())),
      deleteDimension: run((id: string) => repo.deleteDimension(id, ctx())),
      saveRecord: run((r: DataRecord) => repo.saveRecord(r, ctx())),
      deleteRecord: run((id: string) => repo.deleteRecord(id, ctx())),
      replaceAll: run((d: AppData, reason: string) => repo.replaceAll(d, ctx(), reason)),
      resetToSeed: run(() => repo.replaceAll(structuredClone(seedData), ctx(), 'Reset to demo data')),
      saveUser: run((u: User) => repo.saveUser(u, ctx())),
      deleteUser: run((id: string) => repo.deleteUser(id, ctx())),
    };
  }, [state, repo, refresh, userId]);

  if (!store) return <div className="loading">Loading…</div>;
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside <StoreProvider>');
  return store;
}
