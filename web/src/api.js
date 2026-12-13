// Local stand-in for the backend. Each function maps to one endpoint in BACKEND.md,
// so swapping to fetch() later only touches this file.
// ponytail: localStorage mock, replace with real API calls once server/ exists.

const ME = 'sam'
const KEY = 'stl-db'

const seed = {
  lines: [
    { id: 1, text: 'If you could only eat at one restaurant for the rest of your life, where are we going?', by: 'maya_k', type: 'Question', feel: ['Laugh', 'Break the ice'], uses: 41, worked: 82, visibility: 'public' },
    { id: 2, text: 'You have the kind of laugh that makes strangers turn around and smile.', by: 'dev.writes', type: 'Compliment', feel: ['Blush', 'Feel special'], uses: 27, worked: 89, visibility: 'public' },
    { id: 3, text: "Grandpa, what's something you did at my age that you never told Mom about?", by: 'riya', type: 'Question', feel: ['Open up', 'Laugh'], uses: 63, worked: 94, visibility: 'public' },
    { id: 4, text: "What's a hill you would genuinely die on?", by: 'tomasz', type: 'Question', feel: ['Think', 'Laugh'], uses: 58, worked: 76, visibility: 'public' },
    { id: 5, text: "I'd say you're out of my league, but I don't really follow sports.", by: 'jules', type: 'Joke', feel: ['Laugh', 'Blush'], uses: 19, worked: 63, visibility: 'public' },
    { id: 6, text: "What's something you changed your mind about in the last year?", by: 'nora.b', type: 'Question', feel: ['Think', 'Open up'], uses: 34, worked: 88, visibility: 'public' },
    { id: 7, text: 'Okay, everyone gets one: worst haircut of your life. Go.', by: ME, type: 'Icebreaker', feel: ['Break the ice', 'Laugh'], uses: 22, worked: 91, visibility: 'public' },
    { id: 8, text: "That's not a bad idea. It's just early.", by: 'kofi', type: 'Comeback', feel: ['Laugh'], uses: 12, worked: 71, visibility: 'public' },
  ],
  collections: [
    { id: 1, name: 'Saved', items: [3] },
    { id: 2, name: 'First date', items: [1, 2] },
  ],
  reactions: {}, // lineId -> reaction (one per user per line)
}

let db
try { db = JSON.parse(localStorage.getItem(KEY)) } catch { /* private mode etc. */ }
db ||= structuredClone(seed)
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* ignore */ } }
const nextId = list => Math.max(0, ...list.map(x => x.id)) + 1
const visible = l => l.visibility === 'public' || l.by === ME

export const me = ME
export const feelings = ['Laugh', 'Blush', 'Think', 'Feel special', 'Open up', 'Break the ice']
export const types = ['Question', 'Joke', 'Compliment', 'Comeback', 'Icebreaker']
export const reactions = ['Laughed', 'Blushed', 'Real talk', 'Meh', "Didn't work"]

// GET /lines/random?exclude=1,2
export async function randomLine(exclude = []) {
  let pool = db.lines.filter(l => l.visibility === 'public' && !exclude.includes(l.id))
  if (!pool.length) pool = db.lines.filter(l => l.visibility === 'public')
  return pool[Math.floor(Math.random() * pool.length)]
}

// GET /lines?q=&feel=
export async function searchLines({ q = '', feel } = {}) {
  q = q.toLowerCase()
  return db.lines.filter(l => l.visibility === 'public' && (!feel || l.feel.includes(feel)) && l.text.toLowerCase().includes(q))
}

// GET /users/me/lines
export async function myLines() {
  return db.lines.filter(l => l.by === ME)
}

// POST /lines
export async function createLine({ text, type, visibility }) {
  const line = { id: nextId(db.lines), text, by: ME, type, feel: [], uses: 0, worked: 0, visibility }
  db.lines.push(line); persist()
  return line
}

// GET /collections (mine)
export async function collections() {
  return db.collections.map(c => ({ ...c, lines: c.items.map(id => db.lines.find(l => l.id === id)).filter(l => l && visible(l)) }))
}

// POST /collections
export async function createCollection(name) {
  const c = { id: nextId(db.collections), name, items: [] }
  db.collections.push(c); persist()
  return c
}

// PUT|DELETE /collections/:id/items/:lineId
export async function toggleInCollection(colId, lineId, on) {
  const c = db.collections.find(c => c.id === colId)
  c.items = c.items.filter(id => id !== lineId)
  if (on) c.items.unshift(lineId)
  persist()
}

// PUT /lines/:id/reaction
export async function react(lineId, reaction) {
  if (reaction) db.reactions[lineId] = reaction
  else delete db.reactions[lineId]
  persist()
}
export const myReaction = lineId => db.reactions[lineId] || null
