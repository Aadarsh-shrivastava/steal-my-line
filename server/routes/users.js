// Profiles: anyone's public stuff, or everything when it is you.
import { sql } from '../db.js'
import { fail } from '../lib/errors.js'
import { viewer } from '../lib/auth.js'
import { REACTIONS, LINE, VISIBLE, shape } from '../lib/lines.js'
import { collectionsWhere } from '../lib/collections.js'

export default async function userRoutes(app) {
  app.get('/api/users/:handle', async req => {
    const user = sql('SELECT id, handle FROM users WHERE handle = ?').get(req.params.handle)
    if (!user) throw fail(404, `No one goes by @${req.params.handle}.`)
    const p = { uid: user.id, me: viewer(req) }
    const s = sql(`SELECT count(*) AS lines, sum(saves) AS saves, ${REACTIONS.map(k => `sum(${k}) AS ${k}`).join(', ')}
      FROM lines l WHERE l.user_id = :uid AND ${VISIBLE}`).get(p)
    const breakdown = Object.fromEntries(REACTIONS.filter(k => s[k]).map(k => [k, s[k]]))
    return {
      user: { handle: user.handle },
      stats: { lines: s.lines, saves: s.saves || 0, reactions: Object.values(breakdown).reduce((a, b) => a + b, 0), breakdown },
      lines: sql(`${LINE} WHERE l.user_id = :uid AND ${VISIBLE} ORDER BY l.id DESC`).all(p).map(shape),
      collections: collectionsWhere("c.user_id = :uid AND (c.visibility = 'public' OR c.user_id = :me)", p),
    }
  })
}
