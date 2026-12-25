---
'@forinda/kickjs-db': patch
---

The `down.sql` of a migration that adds a Postgres enum value now removes it again, rather than adding it a second time (#1222). The type is recreated without the value, with the same rename-recreate used for a value removal; the rollback fails while a row still holds the value.

That rename-recreate now drops the check constraints on the affected tables before the type swap and adds them back after it. Before, a check comparing the column with a literal failed with `operator does not exist`. It also quotes a plain string default when restoring it, so `.default('active')` no longer becomes `SET DEFAULT active::"status"`. The removed-value-as-default guard now catches those defaults too.
