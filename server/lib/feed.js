// Personalized feed: interest + popular + discovery candidates, ranked once per session, served in pages.
//
// Signals (all from SQLite, the only source of truth):
//   liked    = a positive reaction (laughed / blushed / think)        -> reactions
//   saved    = the line is in one of the user's collections           -> collection_items
//   rejected = swiped left, kept 45 days                              -> user_interactions
//   impressed= the card was shown, hidden for a few days, kept 45 days -> user_interactions
import { randomBytes } from 'node:crypto'
import { sql } from '../db.js'

export const FEED = {
  mix: { interest: 0.6, popular: 0.25, discovery: 0.15 },
  poolSize: 200,                // candidates ranked per session
  pageSize: 20,
  topTags: 5,                   // strongest interests used for the interest source
  tagWeights: { like: 1, save: 3, reject: -2 },
  rank: { interest: 1, popular: 1, recency: 0.3, random: 0.3 },
  gravity: 1.5,                 // popularity decay with age, Hacker News style
  popularWindowDays: 90,        // popular source only looks at recent lines
  impressionCooldownDays: 3,    // seen cards come back after this
  retentionDays: 45,            // user_interactions rows older than this are deleted
  sessionTtlMs: 30 * 60 * 1000,
  maxSessions: 2000,
}

const POSITIVE = "('laughed', 'blushed', 'think')"

// Engagement with time decay: newer lines with the same engagement rank higher
const HOT = `max(0, l.laughed + l.blushed + l.think + 3 * l.saves - l.nope)
  / pow((julianday('now') - julianday(l.created_at)) * 24 + 2, :gravity)`

const FILTERS = `(:feel IS NULL OR EXISTS (SELECT 1 FROM json_each(l.feel) WHERE value = :feel))
  AND (:who IS NULL OR EXISTS (SELECT 1 FROM json_each(l.who) WHERE value = :who))
  AND (:type IS NULL OR l.type = :type)`

// Public, not yours, not already liked/reacted, saved, rejected, or recently seen
const ELIGIBLE = `l.visibility = 'public' AND l.user_id != :u AND ${FILTERS}
  AND NOT EXISTS (SELECT 1 FROM reactions r WHERE r.user_id = :u AND r.line_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM collection_items ci JOIN collections c ON c.id = ci.collection_id WHERE c.user_id = :u AND ci.line_id = l.id)
  AND NOT EXISTS (SELECT 1 FROM user_interactions i WHERE i.user_id = :u AND i.line_id = l.id
    AND (i.action = 'rejected' OR i.created_at > datetime('now', :cooldown)))`

const COLUMNS = `l.id, l.type, l.feel, l.who, l.created_at, ${HOT} AS hot`

// { tag: score } from likes * 1 + saves * 3 - rejections * 2
export function interestScores(userId) {
  const w = FEED.tagWeights
  const rows = sql(`WITH events AS (
      SELECT line_id, :like AS w FROM reactions WHERE user_id = :u AND reaction IN ${POSITIVE}
      UNION ALL SELECT ci.line_id, :save FROM collection_items ci JOIN collections c ON c.id = ci.collection_id WHERE c.user_id = :u
      UNION ALL SELECT line_id, :reject FROM user_interactions WHERE user_id = :u AND action = 'rejected'
    )
    SELECT t.tag, sum(e.w) AS score FROM events e JOIN line_tags t ON t.line_id = e.line_id GROUP BY t.tag`)
    .all({ u: userId, like: w.like, save: w.save, reject: w.reject })
  return Object.fromEntries(rows.map(r => [r.tag, r.score]))
}

const tagsOf = l => [
  l.type && `type:${l.type}`,
  ...JSON.parse(l.feel).map(f => `feel:${f}`),
  ...JSON.parse(l.who).map(w => `who:${w}`),
].filter(Boolean)

// Same seed + id -> same number, so a session's order is stable but sessions differ
function seeded(seed, id) {
  let h = Math.imul(seed ^ id, 2654435761)
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
}

function candidates(userId, filters, ignoreImpressions) {
  const scores = userId ? interestScores(userId) : {}
  const top = Object.entries(scores).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, FEED.topTags).map(([t]) => t)
  const p = {
    u: userId, gravity: FEED.gravity, tags: JSON.stringify(top),
    cooldown: ignoreImpressions ? '+1 day' : `-${FEED.impressionCooldownDays} days`,
    feel: filters.feel || null, who: filters.who || null, type: filters.type || null,
  }
  // Each source may fill the whole pool, so a thin source (no interests yet) never leaves the feed short;
  // the interleave below enforces the mix
  const n = FEED.poolSize
  const inTop = 'l.id IN (SELECT line_id FROM line_tags WHERE tag IN (SELECT value FROM json_each(:tags)))'

  const interest = top.length
    ? sql(`SELECT ${COLUMNS} FROM lines l WHERE ${ELIGIBLE} AND ${inTop} ORDER BY hot DESC LIMIT :n`).all({ ...p, n })
    : []
  const popular = sql(`SELECT ${COLUMNS} FROM lines l WHERE ${ELIGIBLE}
    AND l.created_at > datetime('now', :window) ORDER BY hot DESC LIMIT :n`)
    .all({ ...p, window: `-${FEED.popularWindowDays} days`, n })

  // Discovery: a random slice by id (no ORDER BY random() over the table), outside the top tags
  const { maxId } = sql('SELECT max(id) AS maxId FROM lines').get()
  const start = Math.floor(Math.random() * (maxId || 1))
  const slice = (cmp, limit) => sql(`SELECT ${COLUMNS} FROM lines l WHERE ${ELIGIBLE} AND NOT ${inTop} AND l.id ${cmp} :start ORDER BY l.id LIMIT :n`).all({ ...p, start, n: limit })
  let discovery = slice('>=', n)
  if (discovery.length < n) discovery = discovery.concat(slice('<', n - discovery.length))

  return { scores, sources: { interest, popular, discovery } }
}

// Rank each source, then interleave them so every page keeps roughly the configured mix
export function buildFeed(userId, filters = {}) {
  let c = candidates(userId, filters, false)
  if (!Object.values(c.sources).some(s => s.length)) c = candidates(userId, filters, true) // seen it all: let seen cards back

  const seed = randomBytes(4).readUInt32LE()
  const all = Object.values(c.sources).flat()
  const maxInterest = Math.max(1, ...all.map(l => tagsOf(l).reduce((s, t) => s + (c.scores[t] || 0), 0)))
  const maxHot = Math.max(1e-9, ...all.map(l => l.hot))
  const w = FEED.rank
  const score = l => {
    const interest = tagsOf(l).reduce((s, t) => s + (c.scores[t] || 0), 0) / maxInterest
    const ageDays = (Date.now() - Date.parse(l.created_at + 'Z')) / 864e5
    return w.interest * interest + w.popular * l.hot / maxHot + w.recency / (1 + ageDays / 7) + w.random * seeded(seed, l.id)
  }

  const seen = new Set()
  const queues = Object.fromEntries(Object.entries(c.sources).map(([k, rows]) => [k, rows
    .filter(l => !seen.has(l.id) && seen.add(l.id)) // first source wins on duplicates
    .map(l => ({ id: l.id, s: score(l) }))
    .sort((a, b) => b.s - a.s)]))

  const order = []
  const taken = { interest: 0, popular: 0, discovery: 0 }
  while (order.length < Math.min(seen.size, FEED.poolSize)) {
    // pick the source furthest behind its share; empty sources drop out
    const k = Object.keys(queues).filter(q => queues[q].length)
      .sort((a, b) => (FEED.mix[b] * (order.length + 1) - taken[b]) - (FEED.mix[a] * (order.length + 1) - taken[a]))[0]
    order.push(queues[k].shift().id)
    taken[k]++
  }
  return order
}

/* Sessions: the ranked id list lives in memory so pages are cheap and stable. Cursor = "<session>.<offset>" */
const sessions = new Map()

export function openSession(userId, filters) {
  const now = Date.now()
  for (const [k, s] of sessions) if (s.expires < now) sessions.delete(k)
  while (sessions.size >= FEED.maxSessions) sessions.delete(sessions.keys().next().value) // oldest first
  const id = randomBytes(9).toString('base64url')
  sessions.set(id, { userId, ids: buildFeed(userId, filters), expires: now + FEED.sessionTtlMs })
  return id
}

// Ids for one page, or null if the cursor is unknown, expired or someone else's
export function readSession(cursor, userId, limit) {
  const [id, off] = String(cursor).split('.')
  const s = sessions.get(id)
  if (!s || s.userId !== userId || s.expires < Date.now()) return null
  const offset = Number(off) || 0
  const ids = s.ids.slice(offset, offset + limit)
  return { ids, next: offset + limit < s.ids.length ? `${id}.${offset + limit}` : null }
}

// Drop feed history past retention. Likes and saves are not stored here, so they are never touched.
export function cleanupInteractions() {
  return sql("DELETE FROM user_interactions WHERE created_at < datetime('now', :age)").run({ age: `-${FEED.retentionDays} days` }).changes
}
