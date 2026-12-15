// Steal the Line API. Browsing is open; anything that writes needs a logged-in user.
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyCors from '@fastify/cors'
import { existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { db, hashPassword, checkPassword } from './db.js'

export const app = Fastify({ logger: process.env.NODE_ENV !== 'test' })

// Only needed when the web app is hosted on another domain: CORS_ORIGIN=https://my-frontend.app (comma-separated)
if (process.env.CORS_ORIGIN) app.register(fastifyCors, { origin: process.env.CORS_ORIGIN.split(','), methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] })

app.get('/health', async () => {
  return {
    status: 'ok',
  }
})

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode })
const sql = text => { const s = db.prepare(text); s.setAllowUnknownNamedParameters(true); return s }
const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e } }

const REACTIONS = ['laughed', 'blushed', 'think', 'meh', 'nope']
const visibility = { type: 'string', enum: ['private', 'public'] }

// Optional auth: "Authorization: Bearer <token>" sets req.user, otherwise null
app.decorateRequest('user', null)
app.addHook('onRequest', async req => {
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  if (token) req.user = sql('SELECT u.id, u.handle FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token) || null
})
const need = req => { if (!req.user) throw fail(401, 'Log in to do that'); return req.user }
const me = req => req.user?.id ?? 0

// One query shape for every line: author handle + the viewer's own reaction
const LINE = `SELECT l.*, u.handle AS author,
  (SELECT reaction FROM reactions r WHERE r.user_id = :me AND r.line_id = l.id) AS mine
  FROM lines l JOIN users u ON u.id = l.user_id`
const VISIBLE = "(l.visibility = 'public' OR l.user_id = :me)"
const shape = l => ({
  id: l.id, text: l.text, by: l.author, type: l.type, feel: JSON.parse(l.feel), who: JSON.parse(l.who),
  visibility: l.visibility, saves: l.saves, uses: l.uses, worked: l.worked, mine: l.mine,
  counts: Object.fromEntries(REACTIONS.filter(k => l[k]).map(k => [k, l[k]])),
})
const visibleLine = (id, viewer) => {
  const l = sql(`${LINE} WHERE l.id = :id AND ${VISIBLE}`).get({ id, me: viewer })
  if (!l) throw fail(404, 'Line not found')
  return l
}

// ponytail: one query per collection for its lines, fine until people have hundreds of boards
const collectionsWhere = (where, params) => sql(`SELECT c.*, u.handle AS author FROM collections c JOIN users u ON u.id = c.user_id WHERE ${where} ORDER BY c.id`)
  .all(params).map(c => {
    const lines = sql(`${LINE} JOIN collection_items ci ON ci.line_id = l.id WHERE ci.collection_id = :cid AND ${VISIBLE} ORDER BY ci.rowid DESC`)
      .all({ cid: c.id, me: params.me }).map(shape)
    return { id: c.id, name: c.name, visibility: c.visibility, by: c.author, items: lines.map(l => l.id), lines }
  })
const ownCollection = (id, user) => {
  const c = sql('SELECT * FROM collections WHERE id = ? AND user_id = ?').get(id, user.id)
  if (!c) throw fail(404, 'Collection not found')
  return c
}

/* Auth: handle + password, opaque session token */
const credentials = {
  body: {
    type: 'object', required: ['handle', 'password'],
    properties: { handle: { type: 'string', pattern: '^[A-Za-z0-9._-]{3,20}$' }, password: { type: 'string', minLength: 6, maxLength: 200 } },
  },
}
const startSession = user => {
  const token = randomBytes(32).toString('base64url')
  sql('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id)
  return { token, user: { handle: user.handle } }
}

app.post('/api/auth/signup', { schema: credentials }, async req => {
  const { handle, password } = req.body
  if (sql('SELECT 1 FROM users WHERE handle = ?').get(handle)) throw fail(409, 'That handle is taken')
  const { lastInsertRowid } = sql('INSERT INTO users (handle, pass) VALUES (?, ?)').run(handle, hashPassword(password))
  const id = Number(lastInsertRowid)
  sql("INSERT INTO collections (user_id, name) VALUES (?, 'Saved')").run(id)
  return startSession({ id, handle })
})

// ponytail: no login rate limit yet, add @fastify/rate-limit before going public
app.post('/api/auth/login', { schema: credentials }, async req => {
  const user = sql('SELECT * FROM users WHERE handle = ?').get(req.body.handle)
  if (!user || !checkPassword(req.body.password, user.pass)) throw fail(401, 'Wrong handle or password')
  return startSession(user)
})

app.post('/api/auth/logout', async req => {
  sql('DELETE FROM sessions WHERE token = ?').run(req.headers.authorization?.replace(/^Bearer /, '') || '')
  return { ok: true }
})

app.get('/api/me', async req => ({ user: req.user && { handle: req.user.handle } }))

/* Lines */
app.get('/api/lines/random', async req => {
  const { feel = null, who = null, type = null } = req.query
  const exclude = JSON.stringify(String(req.query.exclude || '').split(',').map(Number).filter(Boolean))
  const pick = ex => sql(`${LINE} WHERE l.visibility = 'public'
    AND (:feel IS NULL OR EXISTS (SELECT 1 FROM json_each(l.feel) WHERE value = :feel))
    AND (:who IS NULL OR EXISTS (SELECT 1 FROM json_each(l.who) WHERE value = :who))
    AND (:type IS NULL OR l.type = :type)
    AND l.id NOT IN (SELECT value FROM json_each(:ex))
    ORDER BY random() LIMIT 1`).get({ feel, who, type, ex, me: me(req) })
  const line = pick(exclude) || pick('[]') // everything seen: start over
  return { line: line ? shape(line) : null }
})

app.get('/api/lines', async req => {
  const { q = '', feel = null } = req.query
  return sql(`${LINE} WHERE l.visibility = 'public' AND l.text LIKE :q
    AND (:feel IS NULL OR EXISTS (SELECT 1 FROM json_each(l.feel) WHERE value = :feel))
    ORDER BY l.uses DESC LIMIT 50`).all({ q: `%${q}%`, feel, me: me(req) }).map(shape)
})

app.post('/api/lines', {
  schema: { body: { type: 'object', required: ['text'], properties: { text: { type: 'string', minLength: 1, maxLength: 280 }, type: { type: ['string', 'null'] }, visibility } } },
}, async req => {
  const user = need(req)
  const { text, type = null, visibility = 'private' } = req.body
  const { lastInsertRowid } = sql('INSERT INTO lines (user_id, text, type, visibility) VALUES (?, ?, ?, ?)').run(user.id, text.trim(), type, visibility)
  return shape(visibleLine(Number(lastInsertRowid), user.id))
})

app.get('/api/lines/:id', async req => shape(visibleLine(Number(req.params.id), me(req))))

// Owner edits any of text / type / visibility
app.patch('/api/lines/:id', {
  schema: { body: { type: 'object', minProperties: 1, properties: { text: { type: 'string', minLength: 1, maxLength: 280 }, type: { type: ['string', 'null'] }, visibility } } },
}, async req => {
  const user = need(req)
  const patch = Object.fromEntries(['text', 'type', 'visibility'].filter(k => k in req.body).map(k => [k, k === 'text' ? req.body.text.trim() : req.body[k]]))
  const sets = Object.keys(patch).map(k => `${k} = :${k}`).join(', ')
  const { changes } = sql(`UPDATE lines SET ${sets} WHERE id = :id AND user_id = :uid`).run({ ...patch, id: req.params.id, uid: user.id })
  if (!changes) throw fail(404, 'Line not found')
  return shape(visibleLine(Number(req.params.id), user.id))
})

app.delete('/api/lines/:id', async req => {
  const { changes } = sql('DELETE FROM lines WHERE id = ? AND user_id = ?').run(req.params.id, need(req).id)
  if (!changes) throw fail(404, 'Line not found')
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

/* Profiles: anyone's public stuff, or everything when it is you */
app.get('/api/users/:handle', async req => {
  const user = sql('SELECT id, handle FROM users WHERE handle = ?').get(req.params.handle)
  if (!user) throw fail(404, 'No one by that handle')
  const p = { uid: user.id, me: me(req) }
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

/* Collections */
app.get('/api/collections', async req => collectionsWhere('c.user_id = :me', { me: need(req).id }))

app.get('/api/collections/:id', async req => {
  const [c] = collectionsWhere("c.id = :id AND (c.visibility = 'public' OR c.user_id = :me)", { id: req.params.id, me: me(req) })
  if (!c) throw fail(404, 'Collection not found')
  return c
})

const collectionBody = { type: 'object', properties: { name: { type: 'string', minLength: 1, maxLength: 60 }, visibility } }

app.post('/api/collections', { schema: { body: { ...collectionBody, required: ['name'] } } }, async req => {
  const user = need(req)
  const { lastInsertRowid } = sql('INSERT INTO collections (user_id, name, visibility) VALUES (?, ?, ?)')
    .run(user.id, req.body.name.trim(), req.body.visibility || 'private')
  return collectionsWhere('c.id = :id', { id: lastInsertRowid, me: user.id })[0]
})

app.patch('/api/collections/:id', { schema: { body: collectionBody } }, async req => {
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

// Serve the built web app (web/dist) from the same origin; any non-API path falls back to index.html
const dist = new URL('../web/dist/', import.meta.url).pathname
if (existsSync(dist)) {
  app.register(fastifyStatic, { root: dist })
  app.setNotFoundHandler((req, reply) => req.url.startsWith('/api')
    ? reply.code(404).send({ message: 'Not found' })
    : reply.sendFile('index.html'))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT) || 3000
  await app.listen({
    port,
    host: '0.0.0.0',
  })
}
