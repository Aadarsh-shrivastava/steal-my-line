// Shared line queries: one SELECT shape, one visibility rule, one JSON shape.
import { sql } from '../db.js'
import { fail } from './errors.js'

export const REACTIONS = ['laughed', 'blushed', 'think', 'meh', 'nope']
export const visibility = { type: 'string', enum: ['private', 'public'] }

// Author handle + the viewer's own reaction; pass { me } with every query
export const LINE = `SELECT l.*, u.handle AS author,
  (SELECT reaction FROM reactions r WHERE r.user_id = :me AND r.line_id = l.id) AS mine
  FROM lines l JOIN users u ON u.id = l.user_id`
export const VISIBLE = "(l.visibility = 'public' OR l.user_id = :me)"

export const shape = l => ({
  id: l.id, text: l.text, by: l.author, type: l.type, feel: JSON.parse(l.feel), who: JSON.parse(l.who),
  visibility: l.visibility, saves: l.saves, uses: l.uses, worked: l.worked, mine: l.mine,
  counts: Object.fromEntries(REACTIONS.filter(k => l[k]).map(k => [k, l[k]])),
})

export function visibleLine(id, me) {
  const l = sql(`${LINE} WHERE l.id = :id AND ${VISIBLE}`).get({ id, me })
  if (!l) throw fail(404, "That line doesn't exist or is private.")
  return l
}
