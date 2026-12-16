// Search, create/edit/delete lines, reactions. The home feed lives in routes/feed.js.
import { sql, tx } from '../db.js'
import { fail } from '../lib/errors.js'
import { need, viewer } from '../lib/auth.js'
import { REACTIONS, LINE, VISIBLE, shape, visibleLine, visibility } from '../lib/lines.js'

const text = { type: 'string', minLength: 1, maxLength: 280 }
const type = { type: ['string', 'null'] }

export default async function lineRoutes(app) {
  app.get('/api/lines', async req => {
    const { q = '', feel = null } = req.query
    return sql(`${LINE} WHERE l.visibility = 'public' AND l.text LIKE :q
      AND (:feel IS NULL OR EXISTS (SELECT 1 FROM json_each(l.feel) WHERE value = :feel))
      ORDER BY l.uses DESC LIMIT 50`).all({ q: `%${q}%`, feel, me: viewer(req) }).map(shape)
  })

  app.post('/api/lines', {
    schema: { body: { type: 'object', required: ['text'], properties: { text, type, visibility } } },
  }, async req => {
    const user = need(req)
    const { type = null, visibility = 'private' } = req.body
    const { lastInsertRowid } = sql('INSERT INTO lines (user_id, text, type, visibility) VALUES (?, ?, ?, ?)').run(user.id, req.body.text.trim(), type, visibility)
    return shape(visibleLine(Number(lastInsertRowid), user.id))
  })

  app.get('/api/lines/:id', async req => shape(visibleLine(Number(req.params.id), viewer(req))))

  // Owner edits any of text / type / visibility
  app.patch('/api/lines/:id', {
    schema: { body: { type: 'object', minProperties: 1, properties: { text, type, visibility } } },
  }, async req => {
    const user = need(req)
    const patch = Object.fromEntries(['text', 'type', 'visibility'].filter(k => k in req.body).map(k => [k, k === 'text' ? req.body.text.trim() : req.body[k]]))
    const sets = Object.keys(patch).map(k => `${k} = :${k}`).join(', ')
    const { changes } = sql(`UPDATE lines SET ${sets} WHERE id = :id AND user_id = :uid`).run({ ...patch, id: req.params.id, uid: user.id })
    if (!changes) throw fail(404, "That line doesn't exist or isn't yours.")
    return shape(visibleLine(Number(req.params.id), user.id))
  })

  app.delete('/api/lines/:id', async req => {
    const { changes } = sql('DELETE FROM lines WHERE id = ? AND user_id = ?').run(req.params.id, need(req).id)
    if (!changes) throw fail(404, "That line doesn't exist or isn't yours.")
    return { ok: true }
  })

  // One reaction per user per line; counters on the line stay in sync
  app.put('/api/lines/:id/reaction', {
    schema: { body: { type: 'object', required: ['reaction'], properties: { reaction: { enum: [...REACTIONS, null] } } } },
  }, async req => {
    const user = need(req)
    const id = Number(req.params.id)
    visibleLine(id, user.id)
    return tx(() => {
      const prev = sql('SELECT reaction FROM reactions WHERE user_id = ? AND line_id = ?').get(user.id, id)?.reaction
      if (prev) sql(`UPDATE lines SET ${prev} = max(0, ${prev} - 1) WHERE id = ?`).run(id)
      const next = req.body.reaction
      if (next) {
        sql('INSERT INTO reactions (user_id, line_id, reaction) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET reaction = excluded.reaction').run(user.id, id, next)
        sql(`UPDATE lines SET ${next} = ${next} + 1 WHERE id = ?`).run(id)
      } else sql('DELETE FROM reactions WHERE user_id = ? AND line_id = ?').run(user.id, id)
      return shape(visibleLine(id, user.id))
    })
  })
}
