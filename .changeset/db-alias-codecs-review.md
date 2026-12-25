---
'@forinda/kickjs-db': patch
---

Aliased selections: a later column of the same name (`select(['issued_on as total', 'total'])`, or a later `selectAll()`) now decides how that key is read, as the driver does. An alias over a derived table's or CTE's output isn't decoded with the schema column of that name, while a reference naming a schema table (`invoice.total as amount`) still is, next to a derived source. `sql.ref('col').as('x')` decodes as `col`. Clones of one builder run at the same time no longer decode each other's keys: a key they read differently keeps the driver's value.
