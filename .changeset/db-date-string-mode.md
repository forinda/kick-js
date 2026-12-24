---
'@forinda/kickjs-db': minor
---

`date({ mode: 'string' })` reads and writes a calendar date as `'YYYY-MM-DD'`, typed `string`, on every dialect, nested `db.query` rows included (#1195).

node-postgres, and mysql2 unless its pool sets `timezone`, read a `date` as local midnight. East of UTC that `Date` serialises as the day before. The string mode takes the day in the zone the driver used, so `'2015-03-02'` reads back as `'2015-03-02'` whatever the process or pool time zone. A plain `date()` is unchanged.
