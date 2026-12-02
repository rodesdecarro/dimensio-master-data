# Dimensio: notes for agents

Dimensio is a metadata-driven master data app. Admins define **dimensions** (e.g. Entity, Account) and their **attributes** in Configuration; records are edited in Maintenance with forms and grids generated from that configuration. React 19 + TypeScript + Vite + react-router. There is no backend yet: data lives in the browser (localStorage or IndexedDB, chosen with `VITE_STORAGE` in `.env`) behind a repository interface that a real backend will replace. README.md has the user-facing overview.

## Commands

- `npm run check`: type check + lint + format check + unit tests + build. Run it before saying a change is done and before committing.
- `npm run lint` (oxlint, type-aware; ESLint's TypeScript plugin doesn't support TypeScript 7 yet), `npm run format` (Prettier, `.ts`/`.tsx` only; `styles.css` keeps its one-line rules). Why some lint rules are off is noted in `.oxlintrc.json`.
- `npm test`: unit tests only (Vitest, `src/**/*.test.ts`).
- `npm run dev` (http://localhost:5173), or `server.bat start|stop|restart|status` on Windows.
- `npm run e2e`: browser tests (Playwright, `e2e/*.e2e.ts`, ~20 s). Every test runs once per storage option, each with its own dev server (5174 localStorage, 5175 IndexedDB), in the installed Chrome; each test starts from the demo data with empty storage. Don't read or write storage directly in a test (it differs per option); if you must, skip the other options like `errors.e2e.ts` does. Run them after any UI change, and add or update a test for the behaviour you changed (helpers in `e2e/helpers.ts`: `signInAs`, `row`, `openRecord`, ...). They rely on demo data, so update them when the demo changes. Prefer roles and visible text over CSS classes in selectors.

## Where things are

```
src/domain/     pure logic, no React (keep it that way: a backend will reuse it)
  types.ts        data model, attribute() builder, deepEqual, list helpers
  dataIndex.ts    makeLookup(data): the index of a data snapshot (see rules)
  validation.ts   validateRecord / validateList (record rules)
  integrity.ts    validateDimension, usages, key renames (configuration rules)
  inheritance.ts  inherited attribute values and conflicts
  hierarchy.ts    trees built from List › Reference-to-self attributes
  template.ts, templateLang.ts   display templates (Excel-like formulas + [b]/[color] tags)
  audit.ts        log entries; users.ts  roles and permissions; filter.ts  grid filters; format.ts  timestamps
src/data/       repository.ts (the contract), storedRepository.ts (its rules on top of a storage), storage/ (StorageBackend:
                localStorage, IndexedDB, memory for tests), backends.ts (the options VITE_STORAGE picks from; how to add one),
                seed.ts (demo), testFixture.ts (unit tests), dataFile.ts (Export / Import JSON files)
src/config.ts   settings from .env (VITE_*)
src/state/      store.tsx (useStore: data, lookup, user, can(), actions), session.ts (current user)
src/features/   one folder per screen: config, maintenance, hierarchy, log, users
  config/AttributeEditor.tsx   the attribute card; its sections are in config/attribute/
  maintenance/RecordGrid.tsx   the grid; rows (search/filter/sort), cells and filters are in maintenance/grid/
  maintenance/RecordForm.tsx   the record form; field inputs and the inheritance note are in maintenance/fields/
src/test/       builders.ts: small builders for test scenarios (dimension, attributes, records)
src/components/ shared UI: Header (top bar, tabs, ☰ menu, data actions), UserMenu, SearchSelect, RequirePermission, ...
src/App.tsx     layout and routes only
```

## Rules that are easy to break

- **Every change goes UI → store → repository.** The repository (`StoredRepository`) is the backend stand-in: each mutating method checks the user's permission (`require(ctx, ...)`) and writes its audit log entry in the same commit. Storages (`storage/*`) only store; keep rules out of them. A new kind of change must do both, and a new `AuditTarget` needs a label in `LogPage`'s `TARGET_LABELS`.
- **Data is keyed by ids, never by keys.** Keys (`attr.key`) are only used inside display templates, also in paths through references (`{Child_Entity.Currency.Code}`, resolved by `resolveFieldPath`). Renaming a key rewrites every template that reaches it, in any dimension: `prepareDimensionSave` returns the draft plus those dimensions; save them together and pass them to `validateDimension`, which also blocks a change that breaks another dimension's template.
- **AppData snapshots are never edited in place**; the store replaces them. Use the index instead of scanning arrays: `lookup.record(id)`, `lookup.recordsOf(dimId)` (shared array: copy before sorting), `lookup.values(rec)`, `lookup.inheritance(dim)`, and `lookup.links(dimId, ref)` for a hierarchy's parents and children. In domain code, `makeLookup(data)` returns the cached index.
- **Stored vs effective values.** `rec.values` is what is stored (and what the log records). Anything shown, searched, filtered or sorted uses effective values, `lookup.values(rec)`, which include inherited ones.
- **Use the shared helpers:** `attribute({...})` to build attributes (defaults: label = key; a key is required + unique), `emptyValue(attr)` for a new value, `deepEqual` instead of `JSON.stringify` comparisons, `recordName(s)` to show records by name, and `findHierarchy` / `hierarchyRef` / `hierarchyKey` to go between a hierarchy and a `{ listId, fieldId }` reference such as `attr.inherit`.
- **Adding an Attribute property:** update `types.ts`, the checks in `integrity.ts`, the log summary in `audit.ts` (`ATTRIBUTE_PROPS` / `describeDimensionChange`) and the matching section in `features/config/attribute/`. Presentation-only settings go in `DisplaySection` (the DISPLAY strip); settings that change the data don't.
- **Adding a data type:** `DATA_TYPES` and `validateValue`, `FieldInput`, `filterKind` / `matchesFilter`, `formatValueRich`, `TYPE_LABELS` in `features/config/attribute/shared.ts`.
- **Errors are never swallowed.** Await promises or mark them `void`; a failure nobody catches is shown to the user as a notice (`components/Notices.tsx`, installed in `main.tsx`). Catch an error only to show it better yourself (e.g. inline, like the Users screen). Rendering crashes show an error screen (`ErrorBoundary`, one per page plus one around the app).
- **Permissions:** roles live in `domain/users.ts` (`ROLE_INFO`). The UI hides what a user can't do (`store.can`, `RequirePermission`, `ConfigLink`), but the repository check is the one that counts.
- **Look and feel:** colours, radii and shadows come from the tokens at the top of `styles.css` (no raw hex values in rules). Keep screens free of explanatory prose: a page has a title, its controls and short counts; put help in a `title` tooltip or the README instead.
- **Tests:** start a bug fix with a failing test. Build its scenario with `src/test/builders.ts` (`dimension`, `text`/`ref`/`list`/`children`, `record`, `dataset`; values are written by key); use `testFixture.ts` when you need the bigger realistic data. Never use the demo seed in unit tests, so the demo can change freely. `seed.test.ts` checks the demo's integrity; update it when the demo changes.

## Deliberate behaviour (don't "fix" it)

- **Inheritance:** a record's own value wins. When parents disagree it's a conflict and **no value is picked**. A conflict on a required attribute blocks saving that record; on an optional one it's only shown. Parents without a value are skipped. Keys, unique, Yes/No and list attributes can't inherit.
- **The demo has one deliberate conflict:** Entity `PC_CH_CORP_IP` currency (CHF vs USD). `seed.test.ts` expects exactly that error.
- **Circular references** are blocked unless the reference field has `allowCycles`. Saving a configuration is only blocked by record errors the change introduces, not by data that was already invalid.
- **Display templates** never render HTML, and field values are never parsed as markup. A Reference field is its target's display text, in output and in comparisons alike; to compare an attribute of the target, use a path (`SWITCH(Type.Code, …)`).
- **Deleting a referenced record** is refused, but only in the UI (`deleteRecordChecked`); the repository doesn't check it yet.
- **There is no login.** The header's user menu switches user (remembered in localStorage). Import and Reset demo replace data and configuration, not users.

## Working on Windows

- The shell can be Git Bash or PowerShell; use the syntax of the one you call.
- Run `npm test` / `npm run check` from PowerShell: under Git Bash, Vitest fails every file with "Cannot read properties of undefined (reading 'config')" (the code is fine).
- Vite watches files by polling (`vite.config.ts`) because the native watcher missed quick successive writes. If the browser shows an error that doesn't match the source, restart the dev server.

## Git

GitHub: `rodesdecarro/dimensio-master-data` (public), branch `main`. Commit or push only when asked; run `npm run check` first.
Each push to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`, built with `BASE_PATH=/dimensio-master-data/`). Routes and links must work under that base path: use react-router links, and `import.meta.env.BASE_URL` for plain URLs.
