---
'@forinda/kickjs-db': patch
---

A column renamed in `select()` (`'issued_on as day'`, `'invoice.total as amount'`, or in `returning()`) now converts to its declared type like the column itself: a `date({ mode: 'string' })` stays a string, a `bigint({ mode: 'number' })` a number. An expression aliased to a column's name (`count(*) as total`) is no longer decoded with that column's codec.
