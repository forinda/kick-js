---
'@forinda/kickjs-db': major
---

Unreviewed migrations are now refused in every environment, including `NODE_ENV=development`. The scaffolded `.env` sets `NODE_ENV=development`, so the old dev-only bypass skipped review against whatever database `DATABASE_URL` pointed at. To let unreviewed migrations apply while iterating locally, set `allowUnreviewedInDev: true` in the db config (or pass it to `migrateLatest()` / `kickDbAdapter`). It still applies only while `NODE_ENV=development`.
