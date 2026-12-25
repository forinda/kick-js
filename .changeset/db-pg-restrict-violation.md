---
'@forinda/kickjs-db': patch
---

On PostgreSQL 18, deleting a row that an `ON DELETE RESTRICT` foreign key protects (SQLSTATE `23001`, `restrict_violation`) now throws `ForeignKeyViolationError`, the same error as `NO ACTION` keys (`23503`).
