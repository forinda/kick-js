---
'@forinda/kickjs-db': patch
---

MySQL and MariaDB fixes:

- `boolean()` now reads back as `true` / `false`, both from `selectFrom` and in `db.query` nested rows. It used to come back as `1` / `0` while typed `boolean` (#1194). Results are matched to columns by name, so a name that another table uses for a non-boolean column, or that is also a relation, keeps its stored `1` / `0`. So does any other value selected under a boolean column's name, such as `count(*) as active`.
- A nullable `timestamp()` / `timestamptz()` is now emitted as `TIMESTAMP NULL`. On servers with `explicit_defaults_for_timestamp=OFF`, MariaDB 10.6's default, a bare `TIMESTAMP` was created `NOT NULL DEFAULT '0000-00-00 00:00:00'` (#1192).

Tables already created that way keep the zero-date column. To repair one, run `ALTER TABLE … MODIFY COLUMN … TIMESTAMP NULL` in a migration.
