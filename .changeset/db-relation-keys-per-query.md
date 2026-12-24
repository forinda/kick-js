---
'@forinda/kickjs-db': patch
---

Result decoding walks a field as related rows only where the query selected it as one: the `with` keys of `db.query`, at any depth (#1197). A column that shares a relation's name, read by `selectFrom` or on another table, is no longer parsed and decoded as that relation's rows. A selected relation now also wins over a same-named column's decoder, so `with: { pets: true }` still decodes its rows when another table has a `pets` json column.
