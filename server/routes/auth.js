// Sign up, log in, log out, who am I. Handle + password with an opaque session token.
import { sql } from '../db.js'
import { fail } from '../lib/errors.js'
import { hashPassword, checkPassword, startSession, tokenOf } from '../lib/auth.js'

const credentials = {
  body: {
    type: 'object', required: ['handle', 'password'],
    properties: { handle: { type: 'string', pattern: '^[A-Za-z0-9._-]{3,20}$' }, password: { type: 'string', minLength: 6, maxLength: 200 } },
  },
}
// Slow down password guessing: per IP, only on these two routes
const limited = { rateLimit: { max: 10, timeWindow: '1 minute' } }

export default async function authRoutes(app) {
  app.post('/api/auth/signup', { schema: credentials, config: limited }, async req => {
    const { handle, password } = req.body
    if (sql('SELECT 1 FROM users WHERE handle = ?').get(handle)) throw fail(409, 'That handle is taken. Try another one.', 'handle')
    const { lastInsertRowid } = sql('INSERT INTO users (handle, pass) VALUES (?, ?)').run(handle, hashPassword(password))
    const id = Number(lastInsertRowid)
    sql("INSERT INTO collections (user_id, name) VALUES (?, 'Saved')").run(id)
    return startSession({ id, handle })
  })

  app.post('/api/auth/login', { schema: credentials, config: limited }, async req => {
    const user = sql('SELECT * FROM users WHERE handle = ?').get(req.body.handle)
    if (!user) throw fail(401, 'No account with that handle. Check the spelling or sign up.', 'handle')
    if (!checkPassword(req.body.password, user.pass)) throw fail(401, "That password doesn't match.", 'password')
    return startSession(user)
  })

  app.post('/api/auth/logout', async req => {
    sql('DELETE FROM sessions WHERE token = ?').run(tokenOf(req))
    return { ok: true }
  })

  app.get('/api/me', async req => ({ user: req.user && { handle: req.user.handle } }))
}
