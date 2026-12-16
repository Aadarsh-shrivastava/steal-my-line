// Feed checks against a throwaway in-memory DB: node test-feed.js
process.env.DB_FILE = ':memory:'
process.env.NODE_ENV = 'test'
const assert = (await import('node:assert/strict')).default
const { app } = await import('./app.js')
const { db } = await import('./db.js')
const { FEED, cleanupInteractions } = await import('./lib/feed.js')

const call = async (method, url, body, token) => {
  const r = await app.inject({ method, url, payload: body, headers: token ? { authorization: `Bearer ${token}` } : {} })
  return { status: r.statusCode, body: r.json() }
}
const signup = async handle => (await call('POST', '/api/auth/signup', { handle, password: 'secret1' })).body.token
const feedIds = async (token, qs = '') => {
  const ids = []
  let next = null
  do {
    const r = (await call('GET', `/api/feed?${next ? `cursor=${next}&` : ''}${qs}`, null, token)).body
    ids.push(...r.lines.map(l => l.id)); next = r.next
  } while (next)
  return ids
}
const ago = (id, days) => db.prepare(`UPDATE user_interactions SET created_at = datetime('now', '-${days} days') WHERE id = ?`).run(id)

// 60 public lines by an author, half "Laugh" jokes, half "Think" questions
const author = await signup('author')
const authorId = db.prepare("SELECT id FROM users WHERE handle = 'author'").get().id
const add = db.prepare(`INSERT INTO lines (user_id, text, type, feel, who, visibility, laughed, created_at)
  VALUES (?, ?, ?, ?, '["Friends"]', 'public', ?, datetime('now', ?))`)
for (let i = 0; i < 60; i++) {
  const laugh = i % 2 === 0
  add.run(authorId, `line ${i}`, laugh ? 'Joke' : 'Question', JSON.stringify([laugh ? 'Laugh' : 'Think']), i % 7, `-${i} hours`)
}
const laughIds = db.prepare(`SELECT id FROM lines WHERE type = 'Joke'`).all().map(r => r.id)
const thinkIds = db.prepare(`SELECT id FROM lines WHERE type = 'Question'`).all().map(r => r.id)

const me = await signup('viewer')
const [saved] = (await call('GET', '/api/collections', null, me)).body

// Pagination: pages of 20, no overlaps, everything eligible appears once
const all = await feedIds(me)
assert.equal(all.length, 60)
assert.equal(new Set(all).size, 60)
const first = (await call('GET', '/api/feed', null, me)).body
assert.equal(first.lines.length, FEED.pageSize)
assert.match(first.next, /\.20$/)
const second = (await call('GET', `/api/feed?cursor=${first.next}`, null, me)).body
assert.ok(!second.lines.some(l => first.lines.find(f => f.id === l.id)), 'pages never overlap')
assert.equal((await call('GET', '/api/feed?cursor=bogus.20', null, me)).body.lines.length, 20, 'unknown cursor starts fresh')

// Exclusions: saved, reacted, rejected and recently seen lines leave the feed
await call('PUT', `/api/collections/${saved.id}/items/${laughIds[0]}`, null, me)
await call('PUT', `/api/collections/${saved.id}/items/${laughIds[1]}`, null, me)
await call('PUT', `/api/lines/${laughIds[2]}/reaction`, { reaction: 'laughed' }, me)
await call('POST', '/api/interactions', { lineId: thinkIds[0], action: 'rejected' }, me)
await call('POST', '/api/interactions', { lineId: thinkIds[1], action: 'impressed' }, me)
let ids = await feedIds(me)
for (const gone of [laughIds[0], laughIds[1], laughIds[2], thinkIds[0], thinkIds[1]]) assert.ok(!ids.includes(gone), `line ${gone} excluded`)
assert.equal(ids.length, 55)

// Interests: saves + a like on "Laugh" lines, a rejection on "Think" -> jokes lead the feed
const top = (await call('GET', '/api/feed', null, me)).body.lines
assert.equal(top[0].type, 'Joke')
assert.ok(top.slice(0, 10).filter(l => l.type === 'Joke').length >= 6, 'about 60% interest picks up front')

// Duplicate interactions refresh one row instead of piling up
await call('POST', '/api/interactions', { lineId: thinkIds[1], action: 'impressed' }, me)
assert.equal(db.prepare('SELECT count(*) AS n FROM user_interactions WHERE line_id = ?').get(thinkIds[1]).n, 1)

// Impressions cool down: after 3 days the line can come back
const imp = db.prepare("SELECT id FROM user_interactions WHERE action = 'impressed'").get().id
ago(imp, FEED.impressionCooldownDays + 1)
assert.ok((await feedIds(me)).includes(thinkIds[1]))

// Expiry: only feed history older than 45 days is deleted; saves and likes stay
const rej = db.prepare("SELECT id FROM user_interactions WHERE action = 'rejected'").get().id
ago(rej, FEED.retentionDays + 1)
assert.equal(cleanupInteractions(), 1)
assert.equal(db.prepare('SELECT count(*) AS n FROM user_interactions').get().n, 1)
assert.equal(db.prepare('SELECT count(*) AS n FROM collection_items WHERE collection_id = ?').get(saved.id).n, 2)
assert.equal(db.prepare('SELECT count(*) AS n FROM reactions').get().n, 1)

// Filters, anonymous viewers, and your own lines
assert.ok((await feedIds(me, 'type=Question')).every(id => thinkIds.includes(id)))
assert.equal((await feedIds(null)).length, 60, 'logged out: everything public, nothing personal')
assert.equal((await feedIds(author)).length, 0, 'never your own lines')

// Seen everything: impressions are ignored rather than showing an empty feed
for (const id of await feedIds(me)) await call('POST', '/api/interactions', { lineId: id, action: 'impressed' }, me)
assert.ok((await feedIds(me)).length > 0)

// History needs a login
assert.equal((await call('POST', '/api/interactions', { lineId: laughIds[5], action: 'impressed' })).status, 401)

console.log('ok')
