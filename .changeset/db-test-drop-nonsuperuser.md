---
'@forinda/kickjs-db': patch
---

`createPgTestDb`'s `drop()` no longer fails with `permission denied to terminate process` (`42501`) when the role isn't a superuser and autovacuum is working in the test database: it retries the drop without `FORCE`, which cancels autovacuum itself. Template clean-up does the same.
