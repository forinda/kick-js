import { snapshotTableName } from '../snapshot/name'
import type { Change, ChangeSet, CreateSchema } from './types'
import type { TableSnapshot } from '../snapshot/types'

/**
 * Reverse a forward ChangeSet so emitting it produces the SQL that undoes
 * the forward migration.
 *
 * The reverse of an *unambiguous* change is exact (rename → rename swapped,
 * add → drop, drop → add). The reverse of an *ambiguous* change (drop column,
 * drop table, type widen, NOT NULL gain without default) is a defensible
 * best-effort derived from the snapshot the forward change carried — the
 * runner refuses to apply a non-reviewed migration in non-dev so the operator
 * always sees the draft before it touches a DB.
 *
 * The order is reversed too: drop FK before drop index before drop table is
 * the safe sequence for tearing down what create-FK / create-index / create-
 * table built up.
 */
export function invertChanges(forward: ChangeSet): ChangeSet {
  const reversed: Change[] = []
  const reverted = new Set<string>()
  for (const change of forward) {
    // `createSchema` has no inverse by design. A schema can hold objects this
    // app never declared, so a generated DROP SCHEMA could destroy data the
    // diff never saw; the down migration leaves the (now empty) schema behind
    // for an operator to remove deliberately. See CreateSchema in ./types.
    if (change.kind === 'createSchema') continue
    // Roles are the server's, not this database's: a down migration leaves them.
    if (change.kind === 'createRole' || change.kind === 'alterRole') continue
    // Values added to one enum come out in one rename-recreate (#1222).
    if (change.kind === 'addEnumValue' && change.revert) {
      if (reverted.has(change.enum)) continue
      reverted.add(change.enum)
      const removed = forward.flatMap((c) =>
        c.kind === 'addEnumValue' && c.enum === change.enum ? [c.value] : [],
      )
      reversed.push({ kind: 'removeEnumValue', enum: change.enum, removed, ...change.revert })
      continue
    }
    reversed.push(invert(change))
  }
  const { ordered, cyclic } = childrenFirst(reversed.toReversed(), forward)

  // Prune redundant teardown: when the inverted set drops a table
  // outright, its dropForeignKey / dropIndex entries are no-ops — the
  // DROP TABLE removes both. On SQLite they're actively fatal: FK/index
  // drops compile to a table rebuild against the post-state snapshot,
  // which no longer contains the table when the inversion of a
  // createTable is in the same set (every first migration of an
  // FK-bearing schema hit `SqliteRebuildRequiredError`).
  // Qualified on both sides: `dropTable` carries a TableSnapshot (bare name +
  // schema) while `dropForeignKey`/`dropIndex` carry the qualified snapshot
  // key, so comparing raw `.name` would never match a schema-qualified table
  // and the prune below would silently stop firing for it.
  const droppedTables = new Set(
    ordered.filter((c) => c.kind === 'dropTable').map((c) => snapshotTableName(c.table)),
  )
  // A table the forward migration dropped comes back with CREATE TABLE, which
  // carries no foreign keys on Postgres and MySQL (the forward create adds
  // them as separate changes, after every table exists): add them back last.
  const recreatedKeys: Change[] = ordered.flatMap((c) =>
    c.kind === 'createTable'
      ? c.table.foreignKeys.map((fk): Change => ({
          kind: 'addForeignKey',
          table: snapshotTableName(c.table),
          fk,
        }))
      : [],
  )
  const kept = ordered.filter((c) => {
    if (
      c.kind === 'dropForeignKey' ||
      c.kind === 'dropIndex' ||
      c.kind === 'dropCheck' ||
      c.kind === 'dropPolicy' ||
      c.kind === 'setRowLevelSecurity'
    ) {
      if (c.kind === 'dropForeignKey' && cyclic.has(c.table) && cyclic.has(c.fk.refTable)) {
        return true // no drop order works for a cycle: its keys go first
      }
      return !droppedTables.has(c.table)
    }
    return true
  })
  return [...kept, ...recreatedKeys]
}

/**
 * Put the `dropTable` changes child before parent (#1209): Postgres and MySQL
 * won't drop a table another one still references. Creates run in name order,
 * so reversing them alone drops a parent first whenever it sorts after its
 * child. Tables left in a reference cycle keep their order and are returned in
 * `cyclic`, so the caller keeps the foreign-key drops that break the cycle.
 */
function childrenFirst(
  ordered: Change[],
  forward: ChangeSet,
): { ordered: Change[]; cyclic: Set<string> } {
  const refs = new Map<string, Set<string>>()
  const ref = (table: string, target: string) => {
    if (table !== target) refs.set(table, (refs.get(table) ?? new Set()).add(target))
  }
  for (const c of forward) {
    if (c.kind === 'createTable') {
      for (const fk of c.table.foreignKeys) ref(snapshotTableName(c.table), fk.refTable)
    } else if (c.kind === 'addForeignKey') ref(c.table, c.fk.refTable)
  }
  const drops = ordered.filter((c) => c.kind === 'dropTable')
  const name = (c: Change) => snapshotTableName((c as { table: TableSnapshot }).table)
  const byName = new Map(drops.map((c) => [name(c), c]))
  // Kahn: a table can go once no remaining dropped table references it.
  const referencedBy = new Map<string, number>()
  for (const [t] of byName) {
    for (const target of refs.get(t) ?? []) {
      if (byName.has(target)) referencedBy.set(target, (referencedBy.get(target) ?? 0) + 1)
    }
  }
  const ready = [...byName.keys()].filter((t) => !referencedBy.get(t))
  const sorted: Change[] = []
  for (let i = 0; i < ready.length; i++) {
    const t = ready[i]!
    sorted.push(byName.get(t)!)
    byName.delete(t)
    for (const target of refs.get(t) ?? []) {
      if (!byName.has(target)) continue
      const n = referencedBy.get(target)! - 1
      referencedBy.set(target, n)
      if (n === 0) ready.push(target)
    }
  }
  // What's left sits in or behind a reference cycle: keep its order.
  const cyclic = new Set(byName.keys())
  sorted.push(...byName.values())
  let next = 0
  return { ordered: ordered.map((c) => (c.kind === 'dropTable' ? sorted[next++]! : c)), cyclic }
}

// `CreateSchema` is filtered out above rather than inverted, so excluding it
// here keeps the switch exhaustive without a dead default branch.
function invert(
  change: Exclude<Change, CreateSchema | { kind: 'createRole' } | { kind: 'alterRole' }>,
): Change {
  switch (change.kind) {
    case 'createTable':
      return { kind: 'dropTable', table: change.table }
    case 'dropTable':
      return { kind: 'createTable', table: change.table }
    case 'renameTable':
      return { kind: 'renameTable', from: change.to, to: change.from }
    case 'addColumn':
      return { kind: 'dropColumn', table: change.table, column: change.column }
    case 'dropColumn':
      return { kind: 'addColumn', table: change.table, column: change.column }
    case 'renameColumn':
      return {
        kind: 'renameColumn',
        table: change.table,
        from: change.to,
        to: change.from,
      }
    case 'alterColumn':
      return {
        kind: 'alterColumn',
        table: change.table,
        column: change.column,
        before: change.after,
        after: change.before,
      }
    case 'addIndex':
      return { kind: 'dropIndex', table: change.table, index: change.index }
    case 'dropIndex':
      return { kind: 'addIndex', table: change.table, index: change.index }
    case 'addForeignKey':
      return { kind: 'dropForeignKey', table: change.table, fk: change.fk }
    case 'dropForeignKey':
      return { kind: 'addForeignKey', table: change.table, fk: change.fk }
    case 'createEnum':
      return { kind: 'dropEnum', enum: change.enum }
    case 'dropEnum':
      return { kind: 'createEnum', enum: change.enum }
    case 'addEnumValue':
      // Only a change built without `revert` (by hand, not by the diff)
      // lands here: it has nothing to recreate the type from, so the down
      // keeps the forward statement as a draft to rewrite.
      return change
    case 'alterPrimaryKey':
      return {
        kind: 'alterPrimaryKey',
        table: change.table,
        before: change.after,
        after: change.before,
      }
    case 'addCheck':
      return { kind: 'dropCheck', table: change.table, check: change.check }
    case 'dropCheck':
      return { kind: 'addCheck', table: change.table, check: change.check }
    case 'createPolicy':
      return { kind: 'dropPolicy', table: change.table, policy: change.policy }
    case 'dropPolicy':
      return { kind: 'createPolicy', table: change.table, policy: change.policy }
    case 'setRowLevelSecurity':
      return { ...change, from: change.to, to: change.from }
    case 'createView':
      return { kind: 'dropView', view: change.view }
    case 'dropView':
      return { kind: 'createView', view: change.view }
    case 'setTableComment':
      return { ...change, from: change.to, to: change.from }
    case 'setColumnComment':
      return {
        ...change,
        column: { ...change.column, comment: change.from ?? undefined },
        from: change.to,
        to: change.from,
      }
    case 'removeEnumValue':
      // The forward direction of a value removal is itself an
      // advisory + manual operation; the reverse is symmetric. Carry
      // the change verbatim so the down draft surfaces the same
      // SQL-comment guidance, with `removed` listing the values that
      // would need to be re-added.
      return change
  }
}

/**
 * Returns the change kinds that produce ambiguous reverses — drop column,
 * drop table, type widen — so the generator can flag the down.sql as a draft
 * even if every individual statement is technically valid SQL.
 */
const AMBIGUOUS_REVERSE_KINDS = new Set<Change['kind']>([
  'dropTable',
  'dropColumn',
  'alterColumn',
  // PG has no DROP VALUE: the down recreates the type, and fails while
  // a row holds the added value.
  'addEnumValue',
  // Removed values can't auto-reverse for the symmetric reason: the
  // value(s) that disappeared from the schema may have been held by
  // existing rows whose state is already gone. Down draft preserves
  // the advisory comment.
  'removeEnumValue',
])

/**
 * True when the change set holds a change whose reverse can't be generated
 * faithfully (a dropped table or column, an altered column, an enum value
 * added or removed), so its `down.sql` is only a draft.
 */
export function hasAmbiguousReverse(forward: ChangeSet): boolean {
  return forward.some((c) => AMBIGUOUS_REVERSE_KINDS.has(c.kind))
}
