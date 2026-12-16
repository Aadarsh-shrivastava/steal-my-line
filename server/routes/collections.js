// Collections (boards) and the lines filed in them.
import { sql, tx } from '../db.js'
import { fail } from '../lib/errors.js'
import { need, viewer } from '../lib/auth.js'
import { visibleLine, visibility } from '../lib/lines.js'
import { collectionsWhere, ownCollection } from '../lib/collections.js'

const body = { type: 'object', properties: { name: { type: 'string', minLength: 1, maxLength: 60 }, visibility } }

export default async function collectionRoutes(app) {
  app.get('/api/collections', async req => collectionsWhere('c.user_id = :me', { me: need(req).id }))

  app.get('/api/collections/:id', async req => {
    const [c] = collectionsWhere("c.id = :id AND (c.visibility = 'public' OR c.user_id = :me)", { id: req.params.id, me: viewer(req) })
    if (!c) throw fail(404, "That collection doesn't exist or is private.")
    return c
  })

  app.post('/api/collections', { schema: { body: { ...body, required: ['name'] } } }, async req => {
    const user = need(req)
    const { lastInsertRowid } = sql('INSERT INTO collections (user_id, name, visibility) VALUES (?, ?, ?)')
      .run(user.id, req.body.name.trim(), req.body.visibility || 'private')
    return collectionsWhere('c.id = :id', { id: lastInsertRowid, me: user.id })[0]
  })

  app.patch('/api/collections/:id', { schema: { body } }, async req => {
    const user = need(req)
    const c = ownCollection(req.params.id, user)
    sql('UPDATE collections SET name = ?, visibility = ? WHERE id = ?').run(req.body.name?.trim() || c.name, req.body.visibility || c.visibility, c.id)
    return collectionsWhere('c.id = :id', { id: c.id, me: user.id })[0]
  })

  // Saves count only when someone else files your line
  app.put('/api/collections/:id/items/:lineId', async req => {
    const user = need(req)
    const c = ownCollection(req.params.id, user)
    const line = visibleLine(Number(req.params.lineId), user.id)
    tx(() => {
      const { changes } = sql('INSERT OR IGNORE INTO collection_items (collection_id, line_id) VALUES (?, ?)').run(c.id, line.id)
      if (changes) sql('UPDATE lines SET saves = saves + 1 WHERE id = ? AND user_id != ?').run(line.id, user.id)
    })
    return { ok: true }
  })

  app.delete('/api/collections/:id/items/:lineId', async req => {
    const user = need(req)
    const c = ownCollection(req.params.id, user)
    tx(() => {
      const { changes } = sql('DELETE FROM collection_items WHERE collection_id = ? AND line_id = ?').run(c.id, req.params.lineId)
      if (changes) sql('UPDATE lines SET saves = max(0, saves - 1) WHERE id = ? AND user_id != ?').run(req.params.lineId, user.id)
    })
    return { ok: true }
  })
}
