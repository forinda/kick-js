---
'@forinda/kickjs-db': patch
---

Result decoding walks a field as related rows only in a `db.query` result, and only for its `with` keys, at any depth (#1197). Any other query, whether the query builder or raw SQL, decodes a column named like a relation as that column. A walked key holding a scalar still goes to its column decoder. A selected relation wins over a same-named column's decoder, so `with: { pets: true }` still decodes its rows when another table has a `pets` json column.
