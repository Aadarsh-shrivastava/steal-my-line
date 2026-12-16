import { useEffect, useRef, useState } from 'react'
import * as api from './api.js'

const Icon = {
  search: <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>,
  bookmark: <svg viewBox="0 0 24 24"><path d="M6 4h12v16l-6-4-6 4z" /></svg>,
  x: <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  heart: <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></svg>,
  sliders: <svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>,
  plus: <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>,
  smile: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" /></svg>,
  down: <svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5" /></svg>,
  back: <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>,
  edit: <svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" /></svg>,
  trash: <svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></svg>,
}
const Logo = () => (
  <svg className="mark" viewBox="0 0 24 24"><path d="M5 5h6v6c0 4-2 7-6 8v-3c2-1 3-3 3-5H5zM13 5h6v6c0 4-2 7-6 8v-3c2-1 3-3 3-5h-3z" /></svg>
)

const seenKey = 'stl-onboarded'
const onboarded = () => { try { return !!localStorage.getItem(seenKey) } catch { return true } }

export default function App() {
  const [screen, setScreen] = useState(onboarded() ? { name: 'home' } : { name: 'onboarding' })
  const [saving, setSaving] = useState(null) // line being filed into a collection
  const [cols, setCols] = useState([])
  const [user, setUser] = useState(null)
  const [toast, setToast] = useState(null)
  const askLogin = () => setScreen(s => s.name === 'auth' ? s : { name: 'auth', from: s })
  const refresh = () => api.collections().then(setCols)
  useEffect(() => { api.me().then(setUser).catch(e => setToast(e.message)) }, [])
  useEffect(() => { if (user) refresh() }, [user])

  // Any failed API call nobody caught ends up here, so errors are never silent
  useEffect(() => {
    const onError = e => {
      if (!(e.reason instanceof Error)) return
      e.preventDefault()
      if (e.reason.status === 401) { setUser(null); askLogin() }
      setToast(e.reason.message)
    }
    window.addEventListener('unhandledrejection', onError)
    return () => window.removeEventListener('unhandledrejection', onError)
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const go = (name, extra) => setScreen({ name, ...extra })
  const loggedIn = u => { setUser(u); setScreen(s => s.from || { name: 'home' }) }
  const openUser = by => by === user?.handle ? go('profile') : go('profile', { by, from: screen })
  const back = () => screen.from ? setScreen(screen.from) : go(screen.name === 'add' ? 'profile' : 'home')
  const logout = async () => { await api.logout(); setUser(null); setCols([]); go('home') }
  const openLine = l => go('line', { id: l.id, from: screen })
  const props = { go, back, cols, refresh, onSave: l => user ? setSaving(l) : askLogin(), openUser, openLine, user, askLogin, screen }
  const ownProfile = screen.name === 'profile' && !screen.by

  if (screen.name === 'onboarding') return <Onboarding done={() => { try { localStorage.setItem(seenKey, '1') } catch { /* ignore */ } go('home') }} />

  return (
    <div className="phone">
      <header>
        {screen.name === 'home'
          ? <button className="logo" onClick={() => go('home')}><Logo />STEAL THE LINE</button>
          : <button className="icon-btn" onClick={back} aria-label="Back">{Icon.back}</button>}
        <div className="head-actions">
          {!ownProfile && screen.name !== 'auth' && (user
            ? <button className="avatar" onClick={() => go('profile')} aria-label="Profile">{user.handle[0].toUpperCase()}</button>
            : <button className="login" onClick={askLogin}>Log in</button>)}
        </div>
      </header>
      <main>
        {screen.name === 'home' && <Home {...props} />}
        {screen.name === 'discover' && <Discover {...props} />}
        {screen.name === 'profile' && (screen.by || user) && <Profile key={screen.by || user.handle} {...props} by={screen.by} logout={logout} />}
        {screen.name === 'collection' && <Collection key={screen.id} {...props} id={screen.id} />}
        {screen.name === 'add' && <Add {...props} line={screen.line} />}
        {screen.name === 'line' && <Line key={screen.id} {...props} id={screen.id} />}
        {screen.name === 'auth' && <Auth done={loggedIn} />}
      </main>
      {toast && <div className="toast" role="alert" onClick={() => setToast(null)}>{toast}</div>}
      {saving && <SaveSheet line={saving} cols={cols} refresh={refresh} close={() => setSaving(null)} />}
    </div>
  )
}

function Onboarding({ done }) {
  return (
    <div className="phone onboarding">
      <Logo />
      <p className="eyebrow">Random pick</p>
      <h1>Steal one.</h1>
      <p className="sub">Things worth saying, from people who said them.</p>
      <ul className="tips">
        <li><span>{Icon.heart}</span>Swipe right to save</li>
        <li><span>{Icon.x}</span>Swipe left to skip</li>
        <li><span>{Icon.bookmark}</span>Tap the bookmark to file it in a collection</li>
      </ul>
      <button className="btn primary" onClick={done}>Start stealing</button>
    </div>
  )
}

/* Home: one card, swipe right = save to "Saved", left = skip */
const filterDefs = {
  feel: ['Make them', api.feelings],
  who: ['Talking to', api.audiences],
  type: ['Type', api.types],
}

function Home({ go, cols, refresh, onSave, openUser, openLine, user, askLogin }) {
  const [line, setLine] = useState(undefined) // undefined = loading, null = nothing matches
  const [failed, setFailed] = useState(null)
  const [reaction, setReaction] = useState(null)
  const [counts, setCounts] = useState({})
  const [reacting, setReacting] = useState(false)
  const [filters, setFilters] = useState({ feel: null, who: null, type: null })
  const [picking, setPicking] = useState(false)
  // Feed pages are queued here; the next page loads in the background before the queue runs dry
  const feed = useRef({ queue: [], cursor: null, end: false, loading: null })

  const fill = f => feed.current.loading ||= api.feed({ cursor: feed.current.cursor, ...f })
    .then(r => { feed.current.queue.push(...r.lines); feed.current.cursor = r.next; feed.current.end = !r.next })
    .finally(() => { feed.current.loading = null })

  const next = async (f = filters, reset = false) => {
    const q = feed.current
    try {
      if (reset) Object.assign(q, { queue: [], cursor: null, end: false })
      if (!q.queue.length && q.end) Object.assign(q, { cursor: null, end: false }) // reached the end: start a fresh session
      if (!q.queue.length) await fill(f)
      else if (q.queue.length < 5 && !q.end) fill(f).catch(() => {})
      setFailed(null)
    } catch (e) { setFailed(e.message); return }
    const l = q.queue.shift() || null
    setLine(l); setReacting(false)
    if (!l) return
    setReaction(l.mine); setCounts(l.counts)
    if (user) api.interact(l.id, 'impressed').catch(() => {}) // feed history; failures don't matter
  }
  useEffect(() => { next() }, [])
  const applyFilters = f => { setFilters(f); setPicking(false); next(f, true) }

  const swiped = async dir => {
    if (dir < 0 && user) api.interact(line.id, 'rejected').catch(() => {})
    if (dir > 0 && !user) askLogin()
    else if (dir > 0) {
      const box = cols.find(c => c.name === 'Saved') || cols[0] || await api.createCollection('Saved')
      await api.toggleInCollection(box.id, line.id, true)
      refresh()
    }
    next()
  }
  const pick = async r => {
    const v = r === reaction ? null : r
    setReaction(v); setReacting(false)
    setCounts((await api.react(line.id, v)).counts)
  }
  const mine = api.reactions.find(r => r.key === reaction)

  const active = Object.values(filters).filter(Boolean).length
  const dock = (
    <div className="filter-dock">
      <button className={`icon-btn dock-btn ${active ? 'on' : ''}`} onClick={() => setPicking(true)} aria-label="Filters">
        {Icon.sliders}{active > 0 && <span className="badge">{active}</span>}
      </button>
      <button className="icon-btn dock-btn" onClick={() => go('discover')} aria-label="Search">{Icon.search}</button>
    </div>
  )
  const sheet = picking && <FilterSheet value={filters} apply={applyFilters} close={() => setPicking(false)} />

  if (failed) return (
    <section className="home">
      <div className="home-body"><p className="empty">{failed}<br /><button className="link" onClick={() => next(filters, true)}>Try again</button></p></div>
      {dock}{sheet}
    </section>
  )
  if (line === undefined) return <section className="home"><div className="home-body" />{dock}{sheet}</section>
  if (!line) return (
    <section className="home">
      <div className="home-body"><p className="empty">{active ? <>Nothing for that combo yet.<br />Try loosening a filter.</> : <>No lines yet.<br />Add the first one from your profile.</>}</p></div>
      {dock}{sheet}
    </section>
  )
  const inAny = cols.some(c => c.items.includes(line.id))
  return (
    <section className="home">
      <div className="home-body">
      <SwipeCard key={line.id} onSwipe={swiped} onTap={() => openLine(line)}>
        <p className="quote">{line.text}</p>
        <button className="by" onClick={() => openUser(line.by)}>@{line.by}</button>
        <div className="counts">
          {api.reactions.filter(r => counts[r.key]).map(r =>
            <span key={r.key} className={reaction === r.key ? 'on' : ''} title={r.label}>{r.emoji} {counts[r.key]}</span>)}
        </div>
      </SwipeCard>

      <div className="card-actions">
        <button className={`action ${inAny ? 'on' : ''}`} onClick={() => onSave(line)}>{Icon.bookmark}{inAny ? 'Saved' : 'Save'}</button>
        <div className="react-wrap">
          {reacting && <>
            <div className="popover-scrim" onClick={() => setReacting(false)} />
            <div className="emoji-pop">
              {api.reactions.map(r => <button key={r.key} className={reaction === r.key ? 'on' : ''} onClick={() => pick(r.key)} aria-label={r.label} title={r.label}>{r.emoji}</button>)}
            </div>
          </>}
          <button className={`action ${mine ? 'on' : ''}`} onClick={() => user ? setReacting(!reacting) : askLogin()}>
            {mine ? <span className="emoji">{mine.emoji}</span> : Icon.smile}{mine ? mine.label : 'How did it go?'}
          </button>
        </div>
      </div>
      </div>
      {dock}{sheet}
    </section>
  )
}

function FilterSheet({ value, apply, close }) {
  const [draft, setDraft] = useState(value)
  const toggle = (key, o) => setDraft({ ...draft, [key]: draft[key] === o ? null : o })
  return (
    <div className="scrim" onClick={close}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="grip" />
        {Object.entries(filterDefs).map(([key, [label, options]]) => (
          <div key={key}>
            <h2>{label}</h2>
            <div className="chips">
              {options.map(o => <button key={o} className={`chip ${draft[key] === o ? 'on' : ''}`} onClick={() => toggle(key, o)}>{o}</button>)}
            </div>
          </div>
        ))}
        <div className="sheet-actions">
          <button className="btn" onClick={() => apply({ feel: null, who: null, type: null })}>Clear</button>
          <button className="btn primary" onClick={() => apply(draft)}>Show lines</button>
        </div>
      </div>
    </div>
  )
}

function SwipeCard({ children, onSwipe, onTap }) {
  const [dx, setDx] = useState(0)
  const [out, setOut] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef(null)

  const throwOut = dir => { setOut(dir); setTimeout(() => onSwipe(dir), 220) }

  const down = e => { if (e.target.closest('button')) return; start.current = e.clientX; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId) }
  const move = e => { if (start.current !== null) setDx(e.clientX - start.current) }
  const up = () => {
    if (start.current === null) return
    start.current = null
    setDragging(false)
    if (Math.abs(dx) > 90) throwOut(Math.sign(dx))
    else { if (Math.abs(dx) < 5) onTap(); setDx(0) }
  }

  const x = out ? out * 600 : dx
  return (
    <div
      className="card swipe"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      style={{ transform: `translateX(${x}px) rotate(${x / 24}deg)`, transition: dragging ? 'none' : 'transform .25s ease' }}
    >
      <span className="stamp save" style={{ opacity: Math.max(0, dx / 90) }}>Save</span>
      <span className="stamp skip" style={{ opacity: Math.max(0, -dx / 90) }}>Skip</span>
      {children}
    </div>
  )
}

function LineCard({ line, cols, onSave, onRemove, openUser, onOpen, onVisibility }) {
  const inAny = cols.some(c => c.items.includes(line.id))
  return (
    <div className="card tappable" onClick={e => !e.target.closest('button') && onOpen()}>
      <p className="quote">{line.text}</p>
      <div className="meta">
        <span><button className="by" onClick={() => openUser(line.by)}>@{line.by}</button>{line.uses > 0 && <> · <span className="worked">{line.worked}% landed</span></>}</span>
        {onVisibility && <VisibilityPill value={line.visibility} onClick={onVisibility} />}
        {onRemove
          ? <button className="pill" onClick={onRemove}>Remove</button>
          : <button className={`icon-btn ${inAny ? 'on' : ''}`} onClick={() => onSave(line)} aria-label="Add to collection">{Icon.bookmark}</button>}
      </div>
    </div>
  )
}

function Discover({ cols, onSave, openUser, openLine }) {
  const [q, setQ] = useState('')
  const [feel, setFeel] = useState(null)
  const [results, setResults] = useState([])
  useEffect(() => { api.searchLines({ q, feel }).then(setResults) }, [q, feel])

  return (
    <section>
      <input className="search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search “first date”, “grandma”…" />
      <div className="chips scroll">
        {api.feelings.map(f => <button key={f} className={`chip ${feel === f ? 'on' : ''}`} onClick={() => setFeel(feel === f ? null : f)}>{f}</button>)}
      </div>
      <h2>{feel ? `Makes them ${feel.toLowerCase()}` : 'Popular'}</h2>
      {results.map(l => <LineCard key={l.id} line={l} openUser={openUser} onOpen={() => openLine(l)} cols={cols} onSave={onSave} />)}
      {!results.length && <p className="empty">Nothing yet. Be the first to add one.</p>}
    </section>
  )
}

function Profile({ go, cols, onSave, refresh, openUser, openLine, user, screen, by, logout }) {
  const handle = by || user.handle
  const [p, setP] = useState(null)
  const load = () => api.profile(handle).then(setP)
  useEffect(() => { load() }, [handle])
  const [creating, setCreating] = useState(false)
  const flip = async l => { await api.updateLine(l.id, { visibility: l.visibility === 'public' ? 'private' : 'public' }); load() }
  if (!p) return null
  const { stats } = p
  const boards = by ? p.collections : cols

  return (
    <section>
      <div className="me">
        <div className="avatar big">{handle[0].toUpperCase()}</div>
        <p className="handle">@{handle}</p>
        {!by && <button className="link" onClick={logout}>Log out</button>}
        <div className="stats">
          <div><b>{stats.lines}</b>{stats.lines === 1 ? "line" : "lines"}</div>
          <div><b>{stats.saves}</b>saves</div>
          <div><b>{stats.reactions}</b>reactions</div>
        </div>
      </div>
      {stats.reactions > 0 && <GoodAt breakdown={stats.breakdown} total={stats.reactions} />}

      {(!by || boards.length > 0) && <>
        <div className="section-head"><h2>Collections</h2>{!by && <button className="link" onClick={() => setCreating(true)}>+ New</button>}</div>
        <div className="boards">
          {boards.map(c => (
            <button key={c.id} className="board" onClick={() => go('collection', { id: c.id, from: screen })}>
              <p className="board-peek">{c.lines[0]?.text || 'Empty'}</p>
              <div><b>{c.name}</b><span>{c.lines.length} {c.lines.length === 1 ? "line" : "lines"}{c.visibility === 'private' && ' · only you'}</span></div>
            </button>
          ))}
        </div>
      </>}

      <h2>{by ? 'Lines' : 'Yours'}</h2>
      {p.lines.map(l => <LineCard key={l.id} line={l} openUser={openUser} onOpen={() => openLine(l)} cols={cols} onSave={onSave} onVisibility={!by ? () => flip(l) : null} />)}
      {!p.lines.length && <p className="empty">Nothing written yet.</p>}
      {!by && <button className="fab" onClick={() => go('add')} aria-label="Add a line">{Icon.plus}</button>}
      {creating && <NewCollectionSheet close={() => setCreating(false)} created={() => { setCreating(false); refresh() }} />}
    </section>
  )
}

function VisibilityPill({ value, onClick }) {
  return <button className={`pill vis ${value}`} onClick={onClick}>{value === 'public' ? 'Everyone' : 'Only you'}</button>
}

const goodAt = { laughed: 'making people laugh', blushed: 'making people blush', think: 'making people think' }

/* What this person's lines tend to get: top positive reaction + split bar */
function GoodAt({ breakdown, total }) {
  const list = api.reactions.filter(r => breakdown[r.key]).map(r => ({ ...r, pct: Math.round(breakdown[r.key] / total * 100) }))
  const top = list.filter(r => goodAt[r.key]).sort((a, b) => b.pct - a.pct)[0]
  return (
    <div className="card good-at">
      {top && <p>Good at <b>{goodAt[top.key]}</b> {top.emoji}</p>}
      <div className="bar">{list.map(r => <span key={r.key} className={`seg-${r.key}`} style={{ flex: r.pct }} />)}</div>
      <div className="legend">{list.map(r => <span key={r.key}><i className={`seg-${r.key}`} />{r.emoji} {r.pct}%</span>)}</div>
    </div>
  )
}

function Collection({ id, cols, refresh, openUser, onSave, user, openLine }) {
  const [c, setC] = useState(null)
  const load = () => api.collection(id).then(setC).catch(() => setC(false))
  useEffect(() => { load() }, [id])
  if (c === false) return <p className="empty">This collection is private or gone.</p>
  if (!c) return null
  const own = c.by === user?.handle
  const change = async fn => { await fn; load(); refresh() }
  return (
    <section>
      <h1>{c.name}</h1>
      <p className="sub">
        {c.lines.length} {c.lines.length === 1 ? "line" : "lines"}{!own && <> · by <button className="by" onClick={() => openUser(c.by)}>@{c.by}</button></>}
      </p>
      {own && <div className="center"><VisibilityPill value={c.visibility} onClick={() => change(api.updateCollection(c.id, { visibility: c.visibility === 'public' ? 'private' : 'public' }))} /></div>}
      {c.lines.map(l => <LineCard key={l.id} line={l} openUser={openUser} onOpen={() => openLine(l)} cols={cols} onSave={onSave}
        onRemove={own ? () => change(api.toggleInCollection(c.id, l.id, false)) : null} />)}
      {!c.lines.length && <p className="empty">Swipe right on a line or tap the bookmark to add it here.</p>}
    </section>
  )
}

function Add({ go, back, line }) {
  const [text, setText] = useState(line?.text || '')
  const [type, setType] = useState(line?.type || null)
  const [visibility, setVisibility] = useState(line?.visibility || 'private')
  const submit = async () => {
    if (!text.trim()) return
    if (line) { await api.updateLine(line.id, { text: text.trim(), type, visibility }); back() }
    else { await api.createLine({ text: text.trim(), type, visibility }); go('profile') }
  }
  return (
    <section>
      <h1>{line ? 'Edit line' : 'Said something good?'}</h1>
      {!line && <p className="sub">Write it down before you forget.</p>}
      <textarea autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="What did you say?" maxLength={280} />
      <h2>It's a…</h2>
      <div className="chips">
        {api.types.map(t => <button key={t} className={`chip ${type === t ? 'on' : ''}`} onClick={() => setType(type === t ? null : t)}>{t}</button>)}
      </div>
      <div className="row">
        <div className="toggle">
          {[['private', 'Just me'], ['public', 'Everyone']].map(([v, label]) =>
            <button key={v} className={visibility === v ? 'on' : ''} onClick={() => setVisibility(v)}>{label}</button>)}
        </div>
        <button className="btn primary" onClick={submit} disabled={!text.trim()}>{line ? 'Save' : 'Keep it'}</button>
      </div>
    </section>
  )
}

/* Full page for one line: reactions, author, and edit/delete for the owner */
function Line({ id, go, back, screen, cols, user, askLogin, onSave, openUser }) {
  const [l, setL] = useState(null)
  useEffect(() => { api.line(id).then(setL).catch(() => setL(false)) }, [id])
  if (l === false) return <p className="empty">This line is private or gone.</p>
  if (!l) return null
  const own = l.by === user?.handle
  const inAny = cols.some(c => c.items.includes(l.id))
  const pick = async r => { if (!user) return askLogin(); setL(await api.react(l.id, l.mine === r ? null : r)) }
  const remove = async () => { if (confirm('Delete this line? This cannot be undone.')) { await api.deleteLine(l.id); back() } }
  return (
    <section>
      <div className="card line-full">
        {l.type && <p className="eyebrow">{l.type}</p>}
        <p className="quote">{l.text}</p>
        <button className="author" onClick={() => openUser(l.by)}><span className="avatar">{l.by[0].toUpperCase()}</span>@{l.by}</button>
        {own && <p className="hint">{l.visibility === 'public' ? 'Everyone can see this' : 'Only you can see this'}</p>}
      </div>
      <h2>How did it go?</h2>
      <div className="react-row">
        {api.reactions.map(r => (
          <button key={r.key} className={l.mine === r.key ? 'on' : ''} onClick={() => pick(r.key)} aria-label={r.label} aria-pressed={l.mine === r.key} title={r.label}>
            <span>{r.emoji}</span>{l.counts[r.key] || 0}
          </button>
        ))}
      </div>
      <div className="card-actions">
        <button className={`action ${inAny ? 'on' : ''}`} onClick={() => onSave(l)}>{Icon.bookmark}{inAny ? 'Saved' : 'Save'}</button>
        {own && <button className="action" onClick={() => go('add', { line: l, from: screen })}>{Icon.edit}Edit</button>}
        {own && <button className="action danger" onClick={remove}>{Icon.trash}Delete</button>}
      </div>
    </section>
  )
}

/* Log in / sign up page. Shown when someone tries to save, react or write */
const handleRule = /^[A-Za-z0-9._-]{3,20}$/

function Auth({ done }) {
  const [mode, setMode] = useState('login')
  const [handle, setHandle] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({}) // { handle, password, form }
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'

  const validate = h => {
    const e = {}
    if (!h) e.handle = 'Enter your handle.'
    else if (!handleRule.test(h)) e.handle = 'Handles are 3–20 characters: letters, numbers, dots, dashes or underscores. No spaces.'
    if (!password) e.password = 'Enter your password.'
    else if (signup && password.length < 6) e.password = 'Use at least 6 characters.'
    return e
  }
  const submit = async ev => {
    ev.preventDefault()
    const h = handle.trim().replace(/^@/, '')
    const e = validate(h)
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try { done(await api.login(mode, h, password)) }
    catch (x) { setErrors(x.field ? { [x.field]: x.message } : { form: x.message }); setBusy(false) }
  }
  const edit = (set, key) => e => { set(e.target.value); setErrors(errs => ({ ...errs, [key]: null, form: null })) }
  const switchMode = () => { setMode(signup ? 'login' : 'signup'); setErrors({}) }

  return (
    <section className="auth-page">
      <Logo />
      <h1>{signup ? 'Join Steal the Line' : 'Welcome back'}</h1>
      <p className="sub">{signup ? 'Browsing stays free. An account lets you save, react and write your own lines.' : 'Log in to save lines, react and write your own.'}</p>

      <form onSubmit={submit} noValidate>
        {errors.form && <p className="banner" role="alert">{errors.form}</p>}

        <div className="field">
          <label htmlFor="handle">Handle</label>
          <div className={`input ${errors.handle ? 'bad' : ''}`}>
            <i>@</i>
            <input id="handle" value={handle} onChange={edit(setHandle, 'handle')} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              aria-invalid={!!errors.handle} aria-describedby="handle-msg" autoFocus />
          </div>
          {errors.handle
            ? <small id="handle-msg" className="msg bad">{errors.handle}</small>
            : signup && <small id="handle-msg" className="msg">3–20 letters, numbers, dots, dashes or underscores.</small>}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <div className={`input ${errors.password ? 'bad' : ''}`}>
            <input id="password" type={show ? 'text' : 'password'} value={password} onChange={edit(setPassword, 'password')}
              autoComplete={signup ? 'new-password' : 'current-password'} aria-invalid={!!errors.password} aria-describedby="password-msg" />
            <button type="button" className="peek" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </div>
          {errors.password
            ? <small id="password-msg" className="msg bad">{errors.password}</small>
            : signup && <small id="password-msg" className="msg">At least 6 characters.</small>}
        </div>

        <button className="btn primary full" disabled={busy}>
          {busy ? (signup ? 'Creating your account…' : 'Logging in…') : (signup ? 'Create account' : 'Log in')}
        </button>
      </form>

      <p className="switch">
        {signup ? 'Already have an account?' : 'New here?'} <button className="link" onClick={switchMode}>{signup ? 'Log in' : 'Create an account'}</button>
      </p>
    </section>
  )
}

function NewCollectionSheet({ close, created }) {
  const [name, setName] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    if (!name.trim()) return setErr('Give it a name.')
    setBusy(true)
    try { await api.createCollection(name.trim(), visibility); created() }
    catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <div className="scrim" onClick={close}>
      <form className="sheet" onClick={e => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="grip" />
        <h2>New collection</h2>
        <div className={`input ${err ? 'bad' : ''}`}>
          <input value={name} onChange={e => { setName(e.target.value); setErr(null) }} placeholder="e.g. First dates, Work icebreakers" maxLength={60} autoFocus aria-label="Collection name" />
        </div>
        {err && <small className="msg bad" role="alert">{err}</small>}
        <div className="row sheet-row-toggle">
          <span className="hint">Who can see it</span>
          <div className="toggle">
            {[['private', 'Just me'], ['public', 'Everyone']].map(([v, label]) =>
              <button type="button" key={v} className={visibility === v ? 'on' : ''} onClick={() => setVisibility(v)}>{label}</button>)}
          </div>
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </div>
  )
}

/* Pinterest-style "save to board" sheet */
function SaveSheet({ line, cols, refresh, close }) {
  const [name, setName] = useState('')
  const toggle = async c => { await api.toggleInCollection(c.id, line.id, !c.items.includes(line.id)); refresh() }
  const create = async e => {
    e.preventDefault()
    if (!name.trim()) return
    const c = await api.createCollection(name.trim())
    await api.toggleInCollection(c.id, line.id, true)
    setName(''); refresh()
  }
  return (
    <div className="scrim" onClick={close}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="grip" />
        <h2>Save to collection</h2>
        {cols.map(c => (
          <button key={c.id} className={`sheet-row ${c.items.includes(line.id) ? 'on' : ''}`} onClick={() => toggle(c)} aria-pressed={c.items.includes(line.id)}>
            <span>{c.name}</span>
            {Icon.bookmark}
          </button>
        ))}
        <form onSubmit={create} className="sheet-new">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="New collection" />
          <button className="btn" disabled={!name.trim()}>Create</button>
        </form>
        <button className="btn primary full" onClick={close}>Done</button>
      </div>
    </div>
  )
}
