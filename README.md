# Dimensio

A metadata-driven app for maintaining master data. Dimensions (such as Entity or Entity Category) are defined in **Configuration**. Their records are then edited in **Maintenance**, using forms and grids that are generated from that configuration.

## Run

```
npm install
npm run dev      # http://localhost:5173
npm test         # domain unit tests
npm run check    # type check + lint + format check + unit tests + build: run before committing
npm run e2e      # browser tests (Playwright, uses the installed Chrome)
npm run build
```

On Windows, `server.bat start|stop|restart|status` controls the dev server
(double-click it to toggle: starts it if stopped, stops it if running).

## Demo

The demo data (the fictional *Altora* group) is loaded on first start. Every visitor gets their own copy in their browser:
changes stay on that machine, and **Reset demo** restores the original. There is no login: the user menu in the header
switches between users and roles.

Each push to `main` is published to GitHub Pages by [.github/workflows/deploy.yml](.github/workflows/deploy.yml)
(one-time setup: Settings → Pages → Source: "GitHub Actions").

## Structure

```
src/
  domain/        pure logic (no UI): types, validation, templates, integrity rules
  data/          repository interface, the storage options (localStorage, IndexedDB) + seed data
  state/         React store wrapping the repository
  features/
    config/      dimension and attribute editor, with a live form preview
    maintenance/ record grid, generated record form, field inputs per data type
    users/       user maintenance (admins)
```

Data is stored in the browser. Where, is set in [.env](.env) with `VITE_STORAGE` (restart the dev server after a change; use `.env.local` to change it on your machine only):

| `VITE_STORAGE` | Room | Log |
|---|---|---|
| `indexedDB` (default) | hundreds of MB: real-sized data | everything |
| `localStorage` | ~5 M characters in all: the demo, or one real dimension of ~5,000 records | newest 5,000 entries |

Each option keeps its own data, so after switching, use **Export JSON** / **Import JSON** to take your data along. They also back it up or move it to another browser; **Reset demo** restores the seed.

An attribute can **inherit** down a hierarchy ("Inherit from" in Configuration): only overrides are stored, and the effective value is computed in [src/domain/inheritance.ts](src/domain/inheritance.ts). When parents disagree, no value is picked and the record shows a conflict. A backend must apply the same rules.

**Users and roles** ([src/domain/users.ts](src/domain/users.ts)): Viewer (read-only, Maintenance and Hierarchy), Editor (also edits records and sees the Log) and Admin (also Configuration, import / reset and the Users screen). There is no login yet: the user menu in the header switches user. The repository checks permissions on every change, as a backend must.

Storage options are registered in [src/data/backends.ts](src/data/backends.ts). Another place in the browser only needs a `StorageBackend` (read data, users and log; commit a change atomically): `StoredRepository` applies the rules on top. For a real database, implement `MasterDataRepository` ([src/data/repository.ts](src/data/repository.ts)) as an HTTP client for a backend API, register it there, and have the server apply the same rules (reusing `src/domain`).
