---
'@forinda/kickjs-testing': patch
---

The MySQL test service's URL ends in `?allowPublicKeyRetrieval=true`. mysql2 3.27 stopped fetching the server's RSA key over plain TCP by default, and a fresh `mysql:8.4` container's `caching_sha2_password` root login needs it, so every connection to the service failed.
