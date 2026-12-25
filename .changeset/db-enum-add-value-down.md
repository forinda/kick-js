---
'@forinda/kickjs-db': patch
---

The `down.sql` of a migration that adds a Postgres enum value now removes it again, rather than adding it a second time (#1222). The type is recreated without the value, with the same rename-recreate used for a value removal; the rollback fails while a row still holds the value.

That rename-recreate now drops whatever blocks the type swap and adds it back after: the checks on the affected tables, the foreign keys between enum columns, and, in a down, the policies on those tables. Before, a check comparing the column with a literal failed with `operator does not exist`. A check comes back as the new schema declares it, and a check the new schema drops stays dropped. Array columns of the enum are swapped as arrays. A value removal now swaps the enum's columns as they were before the migration. Before, it named columns added or renamed in the same migration and missed dropped ones. It also quotes a plain string default when restoring it, so `.default('active')` no longer becomes `SET DEFAULT active::"status"`. The removed-value-as-default guard now catches those defaults too.
