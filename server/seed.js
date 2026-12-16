// Local test data: npm run seed
// Adds users (password "password" for all), public lines with tags, and reactions/saves between users.
// Counters on lines are recomputed from the real reactions/saves so everything stays consistent.
// Safe to re-run: it stops if the seed users already exist.
import { db, sql, tx } from './db.js'
import { hashPassword } from './lib/auth.js'

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database')

const users = ['maya_k', 'dev.writes', 'riya', 'tomasz', 'jules', 'nora.b', 'ines.v', 'kofi', 'leo.m', 'sana']

// [author, text, type, feel[], who[]]
const lines = [
  ['maya_k', 'If you could only eat at one restaurant for the rest of your life, where are we going?', 'Question', ['Laugh', 'Break the ice'], ['Date', 'Friends']],
  ['maya_k', 'What’s the most useless talent you have?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Group', 'Strangers']],
  ['maya_k', 'You’re the reason I check my phone with a smile.', 'Compliment', ['Blush', 'Feel special'], ['Crush']],
  ['maya_k', 'What’s a smell that instantly takes you back to childhood?', 'Question', ['Open up', 'Think'], ['Friends', 'Date']],
  ['maya_k', 'Pineapple on pizza: dealbreaker or green flag?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Date', 'Coworkers']],
  ['maya_k', 'Mom, what did you want to be when you were my age?', 'Question', ['Open up', 'Feel special'], ['Family']],
  ['dev.writes', 'You have the kind of laugh that makes strangers turn around and smile.', 'Compliment', ['Blush', 'Feel special'], ['Crush', 'Date']],
  ['dev.writes', 'Your taste in music is honestly a personality I’d like to borrow.', 'Compliment', ['Blush', 'Feel special'], ['Friends', 'Crush']],
  ['dev.writes', 'What’s something you’re proud of that nobody ever asks about?', 'Question', ['Open up', 'Feel special'], ['Friends', 'Date']],
  ['dev.writes', 'I’d say you’re a 10, but I’m bad at math and you seem like more.', 'Joke', ['Laugh', 'Blush'], ['Crush']],
  ['dev.writes', 'Your ideas in meetings are the only reason I stay awake.', 'Compliment', ['Laugh', 'Feel special'], ['Coworkers']],
  ['dev.writes', 'Tell me about a time you were completely, embarrassingly wrong.', 'Question', ['Laugh', 'Open up'], ['Friends', 'Group']],
  ['riya', 'Grandpa, what’s something you did at my age that you never told Mom about?', 'Question', ['Open up', 'Laugh'], ['Elders', 'Family']],
  ['riya', 'Nani, how did you know Nana was the one?', 'Question', ['Open up', 'Feel special'], ['Elders', 'Family']],
  ['riya', 'What’s the best advice you ignored?', 'Question', ['Think', 'Laugh'], ['Elders', 'Friends']],
  ['riya', 'Dad, which of your old songs should I actually listen to?', 'Question', ['Feel special', 'Open up'], ['Family', 'Elders']],
  ['riya', 'You make home feel like a place, not just a building.', 'Compliment', ['Feel special'], ['Family']],
  ['riya', 'What did people worry about when you were young that turned out fine?', 'Question', ['Think', 'Open up'], ['Elders']],
  ['tomasz', 'What’s a hill you would genuinely die on?', 'Question', ['Think', 'Laugh'], ['Friends', 'Group', 'Coworkers']],
  ['tomasz', 'Is a hot dog a sandwich? Defend your answer.', 'Icebreaker', ['Laugh', 'Think', 'Break the ice'], ['Group', 'Coworkers']],
  ['tomasz', 'If our team was a band, what genre would we be?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Coworkers', 'Group']],
  ['tomasz', 'What’s a skill you think everyone should learn before 30?', 'Question', ['Think'], ['Friends', 'Strangers']],
  ['tomasz', 'Which conspiracy theory would you secretly love to be true?', 'Question', ['Laugh', 'Think'], ['Friends', 'Group']],
  ['tomasz', 'That’s not a bug, that’s a surprise feature.', 'Comeback', ['Laugh'], ['Coworkers']],
  ['jules', 'I’d say you’re out of my league, but I don’t really follow sports.', 'Joke', ['Laugh', 'Blush'], ['Crush']],
  ['jules', 'Are you a parking ticket? Because you’ve got fine written all over you.', 'Joke', ['Laugh', 'Blush'], ['Crush', 'Date']],
  ['jules', 'I’m not saying I’m Batman, but have you ever seen us in the same room?', 'Joke', ['Laugh', 'Break the ice'], ['Group', 'Strangers']],
  ['jules', 'I was going to tell you a joke about time travel, but you didn’t like it.', 'Joke', ['Laugh'], ['Friends', 'Coworkers']],
  ['jules', 'My plants and I agree: you light up the room.', 'Compliment', ['Blush', 'Laugh'], ['Crush', 'Friends']],
  ['jules', 'Sure, I’ll add it to my list of things to worry about. It’s right under “alphabetize spices”.', 'Comeback', ['Laugh'], ['Friends', 'Coworkers']],
  ['nora.b', 'What’s something you changed your mind about in the last year?', 'Question', ['Think', 'Open up'], ['Date', 'Friends', 'Strangers']],
  ['nora.b', 'What does a perfect ordinary day look like for you?', 'Question', ['Open up', 'Think'], ['Date', 'Friends']],
  ['nora.b', 'Which book changed how you see people?', 'Question', ['Think', 'Open up'], ['Date', 'Strangers']],
  ['nora.b', 'What’s a question you wish people asked you more?', 'Question', ['Open up', 'Feel special'], ['Date', 'Friends']],
  ['nora.b', 'If you could master one thing overnight, what would it be?', 'Question', ['Think', 'Break the ice'], ['Strangers', 'Group']],
  ['nora.b', 'You listen like the conversation actually matters. It does.', 'Compliment', ['Feel special'], ['Friends', 'Date']],
  ['ines.v', 'I tried to write you a poem, but every line just ended with your name.', 'Poetry', ['Blush', 'Feel special'], ['Crush', 'Date']],
  ['ines.v', 'You are the quiet in my loud days, the sun in my 6 a.m.', 'Poetry', ['Blush', 'Feel special'], ['Crush']],
  ['ines.v', 'Roses are red, deadlines are near, thanks for the coffee, you’re the MVP here.', 'Poetry', ['Laugh', 'Feel special'], ['Coworkers']],
  ['ines.v', 'Some people are poems you only understand on the second read.', 'Poetry', ['Think', 'Feel special'], ['Friends', 'Date']],
  ['ines.v', 'Mom, you were my first home and you still are.', 'Poetry', ['Feel special', 'Open up'], ['Family']],
  ['ines.v', 'If smiles were stars, you’d be a whole night sky.', 'Poetry', ['Blush'], ['Crush']],
  ['kofi', 'That’s not a bad idea. It’s just early.', 'Comeback', ['Laugh'], ['Coworkers', 'Friends']],
  ['kofi', 'I’m not arguing, I’m just explaining why I’m right.', 'Comeback', ['Laugh'], ['Friends', 'Family']],
  ['kofi', 'Bold of you to assume I have my life together enough to be late on purpose.', 'Comeback', ['Laugh'], ['Friends']],
  ['kofi', 'Let’s circle back when the circle has a point.', 'Comeback', ['Laugh'], ['Coworkers']],
  ['kofi', 'Two truths and a lie, but the lie has to be about this meeting.', 'Icebreaker', ['Laugh', 'Break the ice'], ['Coworkers', 'Group']],
  ['kofi', 'What’s the worst job you ever had, and what did it teach you?', 'Question', ['Laugh', 'Open up'], ['Strangers', 'Coworkers']],
  ['leo.m', 'Okay, everyone gets one: worst haircut of your life. Go.', 'Icebreaker', ['Break the ice', 'Laugh'], ['Group', 'Friends', 'Coworkers']],
  ['leo.m', 'What’s the most spontaneous thing you’ve ever done?', 'Question', ['Laugh', 'Open up'], ['Date', 'Strangers']],
  ['leo.m', 'Rank your top three snacks. This is a test.', 'Icebreaker', ['Laugh', 'Break the ice'], ['Group', 'Date']],
  ['leo.m', 'If you had a warning label, what would it say?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Date', 'Friends']],
  ['leo.m', 'You’re the friend everyone calls when it matters. That says a lot.', 'Compliment', ['Feel special'], ['Friends']],
  ['leo.m', 'What would you do with a free Tuesday if nobody could ever find out?', 'Question', ['Think', 'Laugh'], ['Friends', 'Date']],
  ['sana', 'You’re the only notification I don’t swipe away.', 'Compliment', ['Blush'], ['Crush']],
  ['sana', 'Is it hot in here or is it just the way you explain spreadsheets?', 'Joke', ['Laugh', 'Blush'], ['Crush', 'Coworkers']],
  ['sana', 'What’s a small thing that makes your day noticeably better?', 'Question', ['Open up', 'Feel special'], ['Friends', 'Date', 'Strangers']],
  ['sana', 'Which fictional family would you want to spend a holiday with?', 'Question', ['Laugh', 'Break the ice'], ['Family', 'Group']],
  ['sana', 'You make hard things look easy, and I notice.', 'Compliment', ['Feel special', 'Blush'], ['Coworkers', 'Friends']],
  ['sana', 'What’s something you’re weirdly good at?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Strangers', 'Group']],
]

// Deterministic randomness so every run of the seed looks the same
let state = 42
const rand = () => ((state = Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32
const chance = p => rand() < p
const pickOne = list => list[Math.floor(rand() * list.length)]

if (sql('SELECT 1 FROM users WHERE handle = ?').get(users[0])) {
  console.log('Already seeded. Delete server/stl.db to start over.')
  process.exit(0)
}

tx(() => {
  const ids = {}
  for (const h of users) ids[h] = Number(sql('INSERT INTO users (handle, pass) VALUES (?, ?)').run(h, hashPassword('password')).lastInsertRowid)

  const lineIds = lines.map(([by, text, type, feel, who]) => Number(sql(`INSERT INTO lines (user_id, text, type, feel, who, visibility, uses, worked, created_at)
    VALUES (?, ?, ?, ?, ?, 'public', ?, ?, datetime('now', ?))`)
    .run(ids[by], text, type, JSON.stringify(feel), JSON.stringify(who), Math.floor(rand() * 60), 60 + Math.floor(rand() * 39), `-${Math.floor(rand() * 60 * 24)} hours`).lastInsertRowid))

  // Each user has a few tastes, reacts to ~35% of other people's lines and saves some of what they like
  const reactionFor = feel => feel.includes('Laugh') ? 'laughed' : feel.includes('Blush') ? 'blushed' : feel.includes('Think') ? 'think' : pickOne(['laughed', 'think', 'meh'])
  for (const h of users) {
    const likes = new Set([pickOne(['Laugh', 'Blush', 'Think', 'Open up']), pickOne(['Feel special', 'Break the ice', 'Laugh'])])
    const saved = Number(sql("INSERT INTO collections (user_id, name, visibility) VALUES (?, 'Saved', 'private')").run(ids[h]).lastInsertRowid)
    const fav = Number(sql('INSERT INTO collections (user_id, name, visibility) VALUES (?, ?, ?)').run(ids[h], pickOne(['First dates', 'Work icebreakers', 'Family dinners', 'Group chat gold']), 'public').lastInsertRowid)
    lines.forEach(([by, , , feel], i) => {
      if (by === h) return
      const fits = feel.some(f => likes.has(f))
      if (chance(fits ? 0.6 : 0.15)) sql('INSERT INTO reactions (user_id, line_id, reaction) VALUES (?, ?, ?)').run(ids[h], lineIds[i], fits ? reactionFor(feel) : pickOne(['meh', 'nope', 'think']))
      if (fits && chance(0.3)) sql('INSERT INTO collection_items (collection_id, line_id) VALUES (?, ?)').run(chance(0.5) ? saved : fav, lineIds[i])
    })
  }

  // Counters on lines come from the real rows
  db.exec(`UPDATE lines SET
    laughed = (SELECT count(*) FROM reactions r WHERE r.line_id = lines.id AND r.reaction = 'laughed'),
    blushed = (SELECT count(*) FROM reactions r WHERE r.line_id = lines.id AND r.reaction = 'blushed'),
    think = (SELECT count(*) FROM reactions r WHERE r.line_id = lines.id AND r.reaction = 'think'),
    meh = (SELECT count(*) FROM reactions r WHERE r.line_id = lines.id AND r.reaction = 'meh'),
    nope = (SELECT count(*) FROM reactions r WHERE r.line_id = lines.id AND r.reaction = 'nope'),
    saves = (SELECT count(*) FROM collection_items ci JOIN collections c ON c.id = ci.collection_id WHERE ci.line_id = lines.id AND c.user_id != lines.user_id)`)
})

const n = sql('SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM lines) AS lines, (SELECT count(*) FROM reactions) AS reactions, (SELECT count(*) FROM collection_items) AS saves').get()
console.log(`Seeded. Totals: ${n.users} users, ${n.lines} lines, ${n.reactions} reactions, ${n.saves} saves. Log in as any of: ${users.join(', ')} (password: password)`)
