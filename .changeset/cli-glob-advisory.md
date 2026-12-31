---
'@forinda/kickjs-cli': patch
---

Takes the patched `glob` (`^15.0.20`): versions from 9.2.0 to 15.0.13 could bypass `childrenIgnored()` for literal path prefixes ([GHSA-w4g8-mp59-hhc3](https://github.com/advisories/GHSA-w4g8-mp59-hhc3)). The CLI uses it to collect assets and to type them, and it was the only `pnpm audit` finding in a dependency the CLI actually ships.
