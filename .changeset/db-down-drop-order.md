---
'@forinda/kickjs-db': patch
---

A generated `down.sql` drops child tables before their parents, so rolling back a migration that created related tables no longer fails with "cannot drop table … because other objects depend on it" when the parent's name sorts after the child's. For tables that reference each other in a cycle, the foreign-key drops are kept ahead of the table drops.
