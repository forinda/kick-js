---
'@forinda/kickjs-cli': minor
---

typegen: key the flat route maps per mount scope, so a `prefix: false` mount no longer collides with a prefixed one

`KickRoutes.Api` keys leave the bootstrap `/api/v{n}` prefix out — it is not statically scannable — so a module mounted with `prefix: false` and an ordinary API module at the same path produced the same key. One of them was dropped from the map with a "duplicate route … resolve the conflict in the modules" warning naming a conflict that does not exist: the two can never collide at runtime.

Routes are now grouped by the base their mount declares, and each base gets its own map:

| Mount                                               | Runtime base | Map                         |
| --------------------------------------------------- | ------------ | --------------------------- |
| `{ path: '/tasks' }`                                | `/api/v1`    | `KickRoutes.Api`            |
| `{ path: '/tasks', version: false }`                | `/api`       | `KickRoutes.ApiUnversioned` |
| `{ path: '/tasks', prefix: false }`                 | `/v1`        | `KickRoutes.RootVersioned`  |
| `{ path: '/tasks', prefix: false, version: false }` | `/`          | `KickRoutes.Root`           |
| `{ path: '/tasks', version: 2 }`                    | `/api/v2`    | `KickRoutes.ApiV2`          |

A duplicate is reported within one base only, and names which base it collided under. `ctx.urlFor` covers every base; `kickRpc` covers `KickRoutes.Api` alone, since `createRpc` builds its URLs off one `baseUrl`.

**Breaking for one case:** a route mounted outside the API base used to appear in `KickRoutes.Api` (keyed as if it were under `baseUrl`, and typed as whichever route won the collision). Those keys move to the map for their base.
