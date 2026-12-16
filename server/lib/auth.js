// Passwords, sessions and the per-request user.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { sql } from '../db.js'
import { fail } from './errors.js'

export function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`
}

export function checkPassword(pw, stored) {
  if (!stored) return false
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(pw, salt, 32), Buffer.from(hash, 'hex'))
}

export const tokenOf = req => req.headers.authorization?.replace(/^Bearer /, '') || ''

export function startSession(user) {
  const token = randomBytes(32).toString('base64url')
  sql('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id)
  return { token, user: { handle: user.handle } }
}

// onRequest hook: "Authorization: Bearer <token>" sets req.user, otherwise it stays null
export async function loadUser(req) {
  const token = tokenOf(req)
  if (token) req.user = sql('SELECT u.id, u.handle FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token) || null
}

// The logged-in user, or a 401 the client turns into the login page
export const need = req => { if (!req.user) throw fail(401, 'Please log in to do that.'); return req.user }

// Viewer id for visibility checks; 0 matches nobody
export const viewer = req => req.user?.id ?? 0
