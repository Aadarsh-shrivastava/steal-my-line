// Shared collection queries.
import { sql } from '../db.js'
import { fail } from './errors.js'
import { LINE, VISIBLE, shape } from './lines.js'

// ponytail: one query per collection for its lines, fine until people have hundreds of boards
export const collectionsWhere = (where, params) => sql(`SELECT c.*, u.handle AS author FROM collections c JOIN users u ON u.id = c.user_id WHERE ${where} ORDER BY c.id`)
  .all(params).map(c => {
    const lines = sql(`${LINE} JOIN collection_items ci ON ci.line_id = l.id WHERE ci.collection_id = :cid AND ${VISIBLE} ORDER BY ci.rowid DESC`)
      .all({ cid: c.id, me: params.me }).map(shape)
    return { id: c.id, name: c.name, visibility: c.visibility, by: c.author, items: lines.map(l => l.id), lines }
  })

export function ownCollection(id, user) {
  const c = sql('SELECT * FROM collections WHERE id = ? AND user_id = ?').get(id, user.id)
  if (!c) throw fail(404, "That collection doesn't exist or isn't yours.")
  return c
}
