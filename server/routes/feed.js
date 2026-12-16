// Home feed (personalized when logged in) and feed history (impressions, rejections).
import { sql } from '../db.js'
import { need, viewer } from '../lib/auth.js'
import { LINE, VISIBLE, shape, visibleLine } from '../lib/lines.js'
import { FEED, openSession, readSession } from '../lib/feed.js'

export default async function feedRoutes(app) {
  // GET /api/feed?feel=&who=&type=            -> first page of a new feed session
  // GET /api/feed?cursor=abc.20&feel=&...     -> next page; an expired cursor quietly starts a new session
  app.get('/api/feed', async req => {
    const { cursor, feel, who, type } = req.query
    const limit = Math.min(Number(req.query.limit) || FEED.pageSize, 50)
    const me = viewer(req)
    const page = (cursor && readSession(cursor, me, limit)) || readSession(openSession(me, { feel, who, type }), me, limit)
    const rows = sql(`${LINE} WHERE l.id IN (SELECT value FROM json_each(:ids)) AND ${VISIBLE}`).all({ ids: JSON.stringify(page.ids), me })
    const byId = new Map(rows.map(r => [r.id, r])) // keep ranked order; skip lines deleted or hidden since
    return { lines: page.ids.filter(id => byId.has(id)).map(id => shape(byId.get(id))), next: page.next }
  })

  // Feed history: "impressed" when a card is shown, "rejected" on swipe left. Repeats just refresh the timestamp.
  app.post('/api/interactions', {
    schema: { body: { type: 'object', required: ['lineId', 'action'], properties: { lineId: { type: 'integer' }, action: { enum: ['impressed', 'rejected'] } } } },
  }, async req => {
    const user = need(req)
    visibleLine(req.body.lineId, user.id)
    sql(`INSERT INTO user_interactions (user_id, line_id, action) VALUES (?, ?, ?)
      ON CONFLICT (user_id, line_id, action) DO UPDATE SET created_at = CURRENT_TIMESTAMP`).run(user.id, req.body.lineId, req.body.action)
    return { ok: true }
  })
}
