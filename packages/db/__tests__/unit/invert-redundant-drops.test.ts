/**
 * Inverting a fresh-schema migration (createTable + addIndex +
 * addForeignKey) must NOT emit dropForeignKey / dropIndex for tables the
 * same inverted set drops outright — DROP TABLE removes both, and on
 * SQLite the FK/index drop compiles to a table rebuild against the
 * post-state snapshot, which no longer contains the table. This was the
 * `SqliteRebuildRequiredError: no resolved snapshot for table 'X'`
 * failure on every first `kick db generate` for an FK-bearing schema.
 */
import { describe, it, expect } from 'vitest'

import { invertChanges } from '../../src/diff/invert'
import type { ChangeSet } from '../../src/diff/types'
import type { ForeignKeySnapshot, TableSnapshot } from '../../src/snapshot/types'

function tableSnap(name: string): TableSnapshot {
  return { name, columns: {}, indexes: [], foreignKeys: [], checks: [] }
}

const FK: ForeignKeySnapshot = {
  name: 'tasks_projectId_fk',
  columns: ['projectId'],
  refTable: 'projects',
  refColumns: ['id'],
  onDelete: 'cascade',
  onUpdate: 'no_action',
}

describe('invertChanges — redundant teardown pruning', () => {
  it('drops FK/index inversions for tables the inverted set drops', () => {
    const forward: ChangeSet = [
      { kind: 'createTable', table: tableSnap('projects') },
      { kind: 'createTable', table: tableSnap('tasks') },
      {
        kind: 'addIndex',
        table: 'tasks',
        index: { name: 'tasks_done_idx', columns: ['done'], unique: false },
      },
      { kind: 'addForeignKey', table: 'tasks', fk: FK },
    ]

    const down = invertChanges(forward)
    expect(down.map((c) => c.kind)).toEqual(['dropTable', 'dropTable'])
  })

  it('keeps FK/index drops for tables that survive', () => {
    const forward: ChangeSet = [
      { kind: 'createTable', table: tableSnap('projects') },
      // tasks pre-exists — only its FK is added this migration.
      { kind: 'addForeignKey', table: 'tasks', fk: FK },
    ]

    const down = invertChanges(forward)
    expect(down.map((c) => c.kind)).toEqual(['dropForeignKey', 'dropTable'])
  })
})

describe('invertChanges — drop order (#1209)', () => {
  const fk = (name: string, refTable: string): ForeignKeySnapshot => ({
    name,
    columns: [`${refTable}_id`],
    refTable,
    refColumns: ['id'],
    onDelete: 'no_action',
    onUpdate: 'no_action',
  })
  const drops = (forward: ChangeSet) =>
    invertChanges(forward).flatMap((c) =>
      c.kind === 'dropTable'
        ? [c.table.name]
        : c.kind === 'dropForeignKey'
          ? [`fk:${c.fk.name}`]
          : [],
    )

  it('drops a child before a parent that sorts after it', () => {
    const forward: ChangeSet = [
      { kind: 'createTable', table: tableSnap('child') },
      { kind: 'createTable', table: tableSnap('parent') },
      { kind: 'addForeignKey', table: 'child', fk: fk('child_parent_fk', 'parent') },
    ]
    expect(drops(forward)).toEqual(['child', 'parent'])
  })

  it('reads references from the created table too', () => {
    const child = { ...tableSnap('child'), foreignKeys: [fk('child_parent_fk', 'parent')] }
    const forward: ChangeSet = [
      { kind: 'createTable', table: child },
      { kind: 'createTable', table: tableSnap('parent') },
    ]
    expect(drops(forward)).toEqual(['child', 'parent'])
  })

  it('keeps the foreign key drops of tables that reference each other', () => {
    const forward: ChangeSet = [
      { kind: 'createTable', table: tableSnap('a') },
      { kind: 'createTable', table: tableSnap('b') },
      { kind: 'addForeignKey', table: 'a', fk: fk('a_b_fk', 'b') },
      { kind: 'addForeignKey', table: 'b', fk: fk('b_a_fk', 'a') },
    ]
    const out = drops(forward)
    expect(out.filter((x) => x.startsWith('fk:')).toSorted()).toEqual(['fk:a_b_fk', 'fk:b_a_fk'])
    // Both tables still drop, and both keys go before either table.
    expect(out.filter((x) => !x.startsWith('fk:')).toSorted()).toEqual(['a', 'b'])
    expect(out.slice(0, 2).every((x) => x.startsWith('fk:'))).toBe(true)
  })
})
