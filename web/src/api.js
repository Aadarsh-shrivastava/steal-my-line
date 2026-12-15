// Thin client for the Fastify API in server/. Browsing works logged out;
// writes send the session token and fail with 401 until the user logs in.

const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '') // no trailing slash, or paths become //api

const TOKEN = 'stl-token'
const getToken = () => { try { return localStorage.getItem(TOKEN) } catch { return null } }
const setToken = t => {
  try { if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN) } catch { /* private mode */ }
}

async function call(method, path, body) {
  const token = getToken()
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.message || 'Something went wrong'), { status: res.status })
  return data
}
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString()

export const feelings = ['Laugh', 'Blush', 'Think', 'Feel special', 'Open up', 'Break the ice']
export const types = ['Question', 'Compliment', 'Joke', 'Poetry', 'Comeback', 'Icebreaker']
export const audiences = ['Crush', 'Date', 'Friends', 'Family', 'Elders', 'Coworkers', 'Strangers', 'Group']
export const reactions = [
  { key: 'laughed', emoji: '😂', label: 'Laughed' },
  { key: 'blushed', emoji: '😳', label: 'Blushed' },
  { key: 'think', emoji: '🤔', label: 'Made them think' },
  { key: 'meh', emoji: '😐', label: 'Meh' },
  { key: 'nope', emoji: '🙅', label: "Didn't work" },
]

// Auth
export const me = () => getToken() ? call('GET', '/me').then(r => r.user) : Promise.resolve(null)
export async function login(mode, handle, password) {
  const r = await call('POST', `/auth/${mode}`, { handle, password })
  setToken(r.token)
  return r.user
}
export const logout = () => call('POST', '/auth/logout').finally(() => setToken(null))

// Lines
export const randomLine = (exclude = [], f = {}) => call('GET', `/lines/random?${qs({ exclude: exclude.join(','), ...f })}`).then(r => r.line)
export const searchLines = ({ q, feel } = {}) => call('GET', `/lines?${qs({ q, feel })}`)
export const createLine = line => call('POST', '/lines', line)
export const line = id => call('GET', `/lines/${id}`)
export const updateLine = (id, patch) => call('PATCH', `/lines/${id}`, patch) // { text?, type?, visibility? }
export const deleteLine = id => call('DELETE', `/lines/${id}`)
export const react = (lineId, reaction) => call('PUT', `/lines/${lineId}/reaction`, { reaction }) // -> updated line

// Profiles: { user, stats, lines, collections }
export const profile = handle => call('GET', `/users/${encodeURIComponent(handle)}`)

// Collections
export const collections = () => call('GET', '/collections')
export const collection = id => call('GET', `/collections/${id}`)
export const createCollection = (name, visibility = 'private') => call('POST', '/collections', { name, visibility })
export const updateCollection = (id, patch) => call('PATCH', `/collections/${id}`, patch)
export const toggleInCollection = (colId, lineId, on) => call(on ? 'PUT' : 'DELETE', `/collections/${colId}/items/${lineId}`)
