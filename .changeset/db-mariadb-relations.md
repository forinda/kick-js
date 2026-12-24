---
'@forinda/kickjs-db': patch
---

`db.query` relations work on MariaDB (#1193). Kysely's MySQL JSON helpers use `CAST(… AS JSON)` and a derived table that references the outer row, and MariaDB accepts neither. The client now runs `select version()` once, on the first relational query. On MariaDB it aggregates inside the correlated subquery instead, as `JSON_ARRAYAGG(JSON_OBJECT(…) ORDER BY … LIMIT …)`, so nested `orderBy`, `limit` and `offset` still apply. MySQL keeps the current SQL.
