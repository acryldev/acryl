# @acryldev/kv-db

The [`kv` port](../kv/README.md) over the [`db` port](../db/README.md), one Cordis plugin: the documents are rows of a `kv` table
(`key TEXT PRIMARY KEY, value TEXT NOT NULL`) in the app's own SQL database, so an app that grows from a JSON file into SQL keeps its data
(`copyKv` imports the file). The plugin injects `db`, stays PENDING until a `db` provider is active, and provides `kv`.

```yaml
- id: acryl-db-sqlite
  name: '@acryldev/db-sqlite'
  config: { path: data/app.sqlite }
- id: acryl-kv-db
  name: '@acryldev/kv-db'
  config: { table: kv }   # optional
```

Plain code uses `kvOnDb(db, { table? })` from `@acryldev/kv-db/open` on the `db` that `openDb` returned. It owns no connection.

- The table is created on first use (`CREATE TABLE IF NOT EXISTS`), so it needs no migration.
- `update` reads and writes in one `db.transaction`. On Postgres (and PGlite) it locks the key's row with `SELECT ... FOR UPDATE`, so two connections updating one key at once both land; SQLite's single-writer transaction needs no row lock.
- `list` selects with `substr(key, 1, n) = ?`, not `LIKE`, so `%`, `_` and letter case need no escaping, and sorts by code point.
