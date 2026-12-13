import { useEffect, useRef, useState } from 'react'
import * as api from './api.js'

const Icon = {
  search: <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>,
  bookmark: <svg viewBox="0 0 24 24"><path d="M6 4h12v16l-6-4-6 4z" /></svg>,
  x: <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  heart: <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></svg>,
  back: <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>,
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
  const refresh = () => api.collections().then(setCols)
  useEffect(() => { refresh() }, [])

  const go = (name, extra) => setScreen({ name, ...extra })
  const props = { go, cols, refresh, onSave: setSaving }

  if (screen.name === 'onboarding') return <Onboarding done={() => { try { localStorage.setItem(seenKey, '1') } catch { /* ignore */ } go('home') }} />

  return (
    <div className="phone">
      <header>
        {screen.name === 'home'
          ? <button className="logo" onClick={() => go('home')}><Logo />STEAL THE LINE</button>
          : <button className="icon-btn" onClick={() => go(screen.name === 'collection' || screen.name === 'add' ? 'profile' : 'home')} aria-label="Back">{Icon.back}</button>}
        <div className="head-actions">
          <button className={`icon-btn ${screen.name === 'discover' ? 'on' : ''}`} onClick={() => go('discover')} aria-label="Search">{Icon.search}</button>
          <button className="avatar" onClick={() => go('profile')} aria-label="Profile">S</button>
        </div>
      </header>
      <main>
        {screen.name === 'home' && <Home {...props} />}
        {screen.name === 'discover' && <Discover {...props} />}
        {screen.name === 'profile' && <Profile {...props} />}
        {screen.name === 'collection' && <Collection {...props} id={screen.id} />}
        {screen.name === 'add' && <Add {...props} />}
      </main>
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
function Home({ cols, refresh, onSave }) {
  const [line, setLine] = useState(null)
  const [fling, setFling] = useState(0)
  const [reaction, setReaction] = useState(null)
  const seen = useRef([])

  const next = async () => {
    const l = await api.randomLine(seen.current)
    seen.current = seen.current.length >= 50 ? [l.id] : [...seen.current, l.id]
    setLine(l); setFling(0); setReaction(api.myReaction(l.id))
  }
  useEffect(() => { next() }, [])

  const swiped = async dir => {
    if (dir > 0) {
      const box = cols.find(c => c.name === 'Saved') || cols[0] || await api.createCollection('Saved')
      await api.toggleInCollection(box.id, line.id, true)
      refresh()
    }
    next()
  }
  const pick = r => { const v = r === reaction ? null : r; setReaction(v); api.react(line.id, v) }

  if (!line) return null
  const inAny = cols.some(c => c.items.includes(line.id))
  return (
    <section className="home">
      <SwipeCard key={line.id} fling={fling} onSwipe={swiped}>
        <p className="quote">{line.text}</p>
        <p className="by">@{line.by} · {line.uses} tried · <span className="worked">{line.worked}% landed</span></p>
      </SwipeCard>

      <div className="swipe-actions">
        <button className="round" onClick={() => setFling(-1)} aria-label="Skip">{Icon.x}</button>
        <button className={`round small ${inAny ? 'on' : ''}`} onClick={() => onSave(line)} aria-label="Add to collection">{Icon.bookmark}</button>
        <button className="round" onClick={() => setFling(1)} aria-label="Save">{Icon.heart}</button>
      </div>

      <p className="used-label">Used it?</p>
      <div className="chips mini">
        {api.reactions.map(r => <button key={r} className={`chip ${reaction === r ? 'on' : ''}`} onClick={() => pick(r)}>{r}</button>)}
      </div>
    </section>
  )
}

function SwipeCard({ children, onSwipe, fling }) {
  const [dx, setDx] = useState(0)
  const [out, setOut] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef(null)

  const throwOut = dir => { setOut(dir); setTimeout(() => onSwipe(dir), 220) }
  useEffect(() => { if (fling) throwOut(fling) }, [fling]) // eslint-disable-line react-hooks/exhaustive-deps

  const down = e => { start.current = e.clientX; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId) }
  const move = e => { if (start.current !== null) setDx(e.clientX - start.current) }
  const up = () => {
    start.current = null
    setDragging(false)
    if (Math.abs(dx) > 90) throwOut(Math.sign(dx))
    else setDx(0)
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

function LineCard({ line, cols, onSave, onRemove }) {
  const inAny = cols.some(c => c.items.includes(line.id))
  return (
    <div className="card">
      <p className="quote">{line.text}</p>
      <div className="meta">
        <span>@{line.by}{line.uses ? <> · <span className="worked">{line.worked}% landed</span></> : line.visibility === 'private' ? ' · only you' : ''}</span>
        {onRemove
          ? <button className="pill" onClick={onRemove}>Remove</button>
          : <button className={`icon-btn ${inAny ? 'on' : ''}`} onClick={() => onSave(line)} aria-label="Add to collection">{Icon.bookmark}</button>}
      </div>
    </div>
  )
}

function Discover({ cols, onSave }) {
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
      {results.map(l => <LineCard key={l.id} line={l} cols={cols} onSave={onSave} />)}
      {!results.length && <p className="empty">Nothing yet. Be the first to add one.</p>}
    </section>
  )
}

function Profile({ go, cols, onSave, refresh }) {
  const [mine, setMine] = useState([])
  useEffect(() => { api.myLines().then(setMine) }, [])
  const newCol = async () => {
    const name = prompt('Collection name')?.trim()
    if (name) { await api.createCollection(name); refresh() }
  }

  return (
    <section>
      <div className="me">
        <div className="avatar big">S</div>
        <h1>Sam</h1>
        <p className="handle">@{api.me}</p>
        <button className="btn primary" onClick={() => go('add')}>+ Add a line</button>
      </div>

      <div className="section-head"><h2>Collections</h2><button className="link" onClick={newCol}>+ New</button></div>
      <div className="boards">
        {cols.map(c => (
          <button key={c.id} className="board" onClick={() => go('collection', { id: c.id })}>
            <p className="board-peek">{c.lines[0]?.text || 'Empty'}</p>
            <div><b>{c.name}</b><span>{c.lines.length} {c.lines.length === 1 ? "line" : "lines"}</span></div>
          </button>
        ))}
      </div>

      <h2>Yours</h2>
      {mine.map(l => <LineCard key={l.id} line={l} cols={cols} onSave={onSave} />)}
      {!mine.length && <p className="empty">Nothing written yet.</p>}
    </section>
  )
}

function Collection({ id, cols, refresh }) {
  const c = cols.find(c => c.id === id)
  if (!c) return null
  return (
    <section>
      <h1>{c.name}</h1>
      <p className="sub">{c.lines.length} {c.lines.length === 1 ? "line" : "lines"}</p>
      {c.lines.map(l => <LineCard key={l.id} line={l} cols={cols} onRemove={async () => { await api.toggleInCollection(c.id, l.id, false); refresh() }} />)}
      {!c.lines.length && <p className="empty">Swipe right on a line or tap the bookmark to add it here.</p>}
    </section>
  )
}

function Add({ go }) {
  const [text, setText] = useState('')
  const [type, setType] = useState(null)
  const [visibility, setVisibility] = useState('private')
  const submit = async () => {
    if (!text.trim()) return
    await api.createLine({ text: text.trim(), type, visibility })
    go('profile')
  }
  return (
    <section>
      <h1>Said something good?</h1>
      <p className="sub">Write it down before you forget.</p>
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
        <button className="btn primary" onClick={submit} disabled={!text.trim()}>Keep it</button>
      </div>
    </section>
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
          <button key={c.id} className="sheet-row" onClick={() => toggle(c)}>
            <span>{c.name}</span>
            <span className={`check ${c.items.includes(line.id) ? 'on' : ''}`} />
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
