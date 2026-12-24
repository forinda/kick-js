---
'@forinda/kickjs-db': patch
---

Migrations work on MariaDB (#1205):

- Introspection no longer selects `information_schema.STATISTICS.EXPRESSION`, which only MySQL 8.0.13+ has. It was failing with `Unknown column 'EXPRESSION'`.
- Integer display widths that MariaDB still reports (`int(10) unsigned`) are dropped when reading types back, as MySQL 8.0.19+ does, so they no longer read as drift. `tinyint(1)` (a boolean) is kept.

Expression indexes (`.on('lower(email)')`) remain MySQL 8.0.13+ only. MariaDB has none.
