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
  data/          repository interface + localStorage implementation + seed data
  state/         React store wrapping the repository
  features/
    config/      dimension and attribute editor, with a live form preview
    maintenance/ record grid, generated record form, field inputs per data type
    users/       user maintenance (admins)
```

Data is stored in the browser's localStorage (key `dimensio.v1`). Use **Export/Import JSON** to back it up or move it to another browser, and **Reset demo** to restore the seed.

An attribute can **inherit** down a hierarchy ("Inherit from" in Configuration): only overrides are stored, and the effective value is computed in [src/domain/inheritance.ts](src/domain/inheritance.ts). When parents disagree, no value is picked and the record shows a conflict. A backend must apply the same rules.

**Users and roles** ([src/domain/users.ts](src/domain/users.ts)): Viewer (read-only, Maintenance and Hierarchy), Editor (also edits records and sees the Log) and Admin (also Configuration, import / reset and the Users screen). There is no login yet: the user menu in the header switches user. The repository checks permissions on every change, as a backend must.

To move to a real database, implement `MasterDataRepository` ([src/data/repository.ts](src/data/repository.ts)), for example as an HTTP client for a backend API. Then swap it in [src/main.tsx](src/main.tsx).
