---
'@forinda/kickjs-cli': patch
---

`kick env example` loads the app without its `.env` files (`KICKJS_ENV_FILE=off`), so app code that picks a section from an env value, such as S3 when `S3_BUCKET` is set, declares the same sections on a dev machine as in CI. A file written locally then passes `kick env example --check` in CI, and the reverse (#1187).
