// Smoke check against a throwaway in-memory DB: node test.js
process.env.DB_FILE = ':memory:'
process.env.NODE_ENV = 'test'
const assert = (await import('node:assert/strict')).default
const { app } = await import('./app.js')

const call = async (method, url, body, token) => {
  const r = await app.inject({ method, url, payload: body, headers: token ? { authorization: `Bearer ${token}` } : {} })
  return { status: r.statusCode, body: r.json() }
}

// Empty app still browses fine logged out
assert.deepEqual((await call('GET', '/api/feed')).body, { lines: [], next: null })

// Writes need a login
assert.equal((await call('POST', '/api/lines', { text: 'hi' })).status, 401)
const { body: { token: a } } = await call('POST', '/api/auth/signup', { handle: 'ann', password: 'secret1' })
const { body: { token: b } } = await call('POST', '/api/auth/signup', { handle: 'bo-b', password: 'secret1' })
assert.equal((await call('POST', '/api/auth/signup', { handle: 'ANN', password: 'secret1' })).status, 409)
assert.equal((await call('POST', '/api/auth/login', { handle: 'ann', password: 'wrong!!' })).status, 401)
assert.equal((await call('POST', '/api/auth/login', { handle: 'ann', password: 'secret1' })).status, 200)

// Private by default, visible to others once public
const line = (await call('POST', '/api/lines', { text: 'Worst haircut. Go.', type: 'Icebreaker' }, a)).body
assert.equal(line.visibility, 'private')
assert.equal((await call('GET', '/api/feed')).body.lines.length, 0)
await call('PATCH', `/api/lines/${line.id}`, { visibility: 'public' }, a)
assert.equal((await call('GET', '/api/feed?type=Icebreaker')).body.lines[0].by, 'ann')

// Someone else saving it bumps saves once; their Saved board starts private
const [saved] = (await call('GET', '/api/collections', null, b)).body
await call('PUT', `/api/collections/${saved.id}/items/${line.id}`, null, b)
await call('PUT', `/api/collections/${saved.id}/items/${line.id}`, null, b)
assert.equal((await call('GET', '/api/users/ann')).body.stats.saves, 1)
assert.equal((await call('GET', `/api/collections/${saved.id}`)).status, 404)
await call('PATCH', `/api/collections/${saved.id}`, { visibility: 'public' }, b)
assert.equal((await call('GET', `/api/collections/${saved.id}`)).body.lines.length, 1)
assert.equal((await call('PUT', `/api/collections/${saved.id}/items/${line.id}`, null, a)).status, 404, 'not your board')

// Reactions swap cleanly
await call('PUT', `/api/lines/${line.id}/reaction`, { reaction: 'laughed' }, b)
const r = (await call('PUT', `/api/lines/${line.id}/reaction`, { reaction: 'think' }, b)).body
assert.deepEqual(r.counts, { think: 1 })
assert.equal(r.mine, 'think')

// Owner can edit and delete; nobody else can
assert.equal((await call('PATCH', `/api/lines/${line.id}`, { text: 'nope' }, b)).status, 404)
const edited = (await call('PATCH', `/api/lines/${line.id}`, { text: ' Best haircut. Go. ', type: null }, a)).body
assert.equal(edited.text, 'Best haircut. Go.')
assert.equal(edited.type, null)
assert.equal((await call('GET', `/api/lines/${line.id}`)).body.text, 'Best haircut. Go.')
assert.equal((await call('DELETE', `/api/lines/${line.id}`, null, b)).status, 404)
assert.equal((await call('DELETE', `/api/lines/${line.id}`, null, a)).status, 200)
assert.equal((await call('GET', `/api/lines/${line.id}`)).status, 404)
assert.equal((await call('GET', `/api/collections/${saved.id}`)).body.lines.length, 0, 'gone from boards too')

// Errors are readable and point at the field
let e = (await call('POST', '/api/auth/signup', { handle: 'a b', password: 'secret1' })).body
assert.equal(e.field, 'handle'); assert.match(e.message, /3–20 characters/)
e = (await call('POST', '/api/auth/signup', { handle: 'abc' })).body
assert.equal(e.field, 'password'); assert.match(e.message, /fill in your password/)
e = (await call('POST', '/api/auth/login', { handle: 'nobody', password: 'secret1' })).body
assert.equal(e.field, 'handle')
assert.equal((await call('GET', '/api/nope')).body.code, 'not_found')

// Official account: created once with its lines, re-runs add nothing, password comes from env
process.env.OFFICIAL_PASSWORD = 'official-secret'
const { seedOfficial } = await import('./official.js')
const firstRun = seedOfficial()
assert.ok(firstRun.added >= 40)
assert.equal(seedOfficial().added, 0)
assert.equal((await call('POST', '/api/auth/login', { handle: 'stealtheline', password: 'official-secret' })).status, 200)
assert.equal((await call('POST', '/api/auth/signup', { handle: 'StealTheLine', password: 'secret1' })).status, 409)
assert.equal((await call('GET', '/api/users/stealtheline')).body.stats.lines, firstRun.added)


// Password guessing gets throttled
for (let i = 0; i < 10; i++) e = (await call('POST', '/api/auth/login', { handle: 'ann', password: 'guess' + i })).body
assert.equal(e.code, 'rate_limited')

console.log('ok')
