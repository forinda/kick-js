/**
 * MariaDB compiler for `db.query`. Kysely's MySQL helpers wrap the related rows in a derived table
 * (`from (select …) as agg`) and `cast(… as json)`; MariaDB has no `CAST AS JSON` and doesn't let a
 * derived table reference the outer row (#1193). These helpers aggregate in the correlated subquery
 * itself — `json_arrayagg(json_object(…) order by … limit …)`, which MariaDB 10.5+ supports and MySQL
 * doesn't (its `JSON_ARRAYAGG` takes no `ORDER BY`), so MySQL keeps Kysely's shape.
 */

import {
  AliasNode,
  ColumnNode,
  IdentifierNode,
  ReferenceNode,
  SelectionNode,
  sql,
  type CompiledQuery,
  type Expression,
  type Kysely,
  type OperationNode,
  type RawBuilder,
  type SelectQueryNode,
} from 'kysely'
import {
  runCompile,
  type CompileMode,
  type CompileOptions,
  type JsonHelpers,
} from './compile-shared'
import type { ResolvedRelations } from './relations'
import type { TableSnapshot } from '../snapshot/types'

const node = (n: OperationNode) => ({ toOperationNode: () => n }) as unknown as Expression<unknown>

/** `'name', expr, …` for `json_object`, from the subquery's explicit selections. */
function objectArgs(query: SelectQueryNode): Expression<unknown>[] {
  return (query.selections ?? []).flatMap(({ selection: s }) => {
    if (ReferenceNode.is(s) && ColumnNode.is(s.column))
      return [sql.lit(s.column.column.name), node(s)]
    if (ColumnNode.is(s)) return [sql.lit(s.column.name), node(s)]
    if (AliasNode.is(s) && IdentifierNode.is(s.alias)) return [sql.lit(s.alias.name), node(s.node)]
    throw new Error(
      'kickjs-db: MariaDB relational queries need explicit selections, not selectAll()',
    )
  })
}

/** The subquery with `value` as its only selection. */
function selecting(
  query: SelectQueryNode,
  value: Expression<unknown>,
  keep: boolean,
): OperationNode {
  return {
    ...query,
    selections: [
      SelectionNode.create(AliasNode.create(value.toOperationNode(), IdentifierNode.create('j'))),
    ],
    ...(keep ? {} : { orderBy: undefined, limit: undefined, offset: undefined }),
  } as SelectQueryNode
}

function jsonArrayFrom(expr: Expression<unknown>): RawBuilder<unknown> {
  const query = expr.toOperationNode() as SelectQueryNode
  const tail = [query.orderBy, query.limit, query.offset].filter(Boolean).map((n) => node(n!))
  const agg = sql`coalesce(json_arrayagg(json_object(${sql.join(objectArgs(query))}) ${sql.join(tail, sql` `)}), json_array())`
  return sql`${node(selecting(query, agg, false))}`
}

function jsonObjectFrom(expr: Expression<unknown>): RawBuilder<unknown> {
  const query = expr.toOperationNode() as SelectQueryNode
  return sql`${node(selecting(query, sql`json_object(${sql.join(objectArgs(query))})`, true))}`
}

const MARIADB_HELPERS: JsonHelpers = {
  jsonArrayFrom: jsonArrayFrom as unknown as JsonHelpers['jsonArrayFrom'],
  jsonObjectFrom: jsonObjectFrom as unknown as JsonHelpers['jsonObjectFrom'],
  dialect: 'mysql',
}

export function compileMariadb<DB>(
  db: Kysely<DB>,
  table: string,
  options: CompileOptions,
  relations: ResolvedRelations,
  tables: Record<string, TableSnapshot>,
  mode: CompileMode = 'many',
): CompiledQuery {
  return runCompile(db, table, options, relations, tables, mode, MARIADB_HELPERS)
}
