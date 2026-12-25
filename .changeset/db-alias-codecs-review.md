---
'@forinda/kickjs-db': patch
---

Aliased selections: a later column of the same name (`select(['issued_on as total', 'total'])`, or a later `selectAll()`) now decides how that key is read, as the driver does; an alias over a derived table's or CTE's output isn't decoded with the schema column of that name; `sql.ref('col').as('x')` decodes as `col`; and clones of one builder run at the same time no longer decode each other's keys — a key they read differently keeps the driver's value.
