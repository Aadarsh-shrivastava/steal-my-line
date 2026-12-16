// The official @stealtheline account and its starter lines. Runs on every server start (index.js):
// - creates the account if missing
// - adds any line below it doesn't have yet (matched by text), so adding lines here + redeploying publishes them
// - the password comes from OFFICIAL_PASSWORD (never committed); without it the account exists but can't log in
// Run by hand: node official.js
import { sql, tx } from './db.js'
import { hashPassword } from './lib/auth.js'

export const OFFICIAL = 'stealtheline'

// [text, type, feel[], who[]]
const lines = [
  // Break the ice
  ['Okay, everyone gets one: worst haircut of your life. Go.', 'Icebreaker', ['Break the ice', 'Laugh'], ['Group', 'Friends', 'Coworkers']],
  ['What’s the most useless talent you have?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Group', 'Strangers']],
  ['If you had a warning label, what would it say?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Date', 'Friends']],
  ['Pineapple on pizza: dealbreaker or green flag?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Date', 'Coworkers']],
  ['Two truths and a lie, but the lie has to be about this week.', 'Icebreaker', ['Laugh', 'Break the ice'], ['Coworkers', 'Group']],
  ['Rank your top three snacks. This is a test.', 'Icebreaker', ['Laugh', 'Break the ice'], ['Group', 'Date']],
  ['Is a hot dog a sandwich? Defend your answer.', 'Icebreaker', ['Laugh', 'Think', 'Break the ice'], ['Group', 'Coworkers']],
  ['If this group were a band, what genre would we be?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Group', 'Coworkers', 'Friends']],
  ['What’s something you’re weirdly good at?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Strangers', 'Group']],
  ['What’s the last thing you got unreasonably excited about?', 'Icebreaker', ['Laugh', 'Break the ice'], ['Strangers', 'Date', 'Coworkers']],

  // Make them think / open up
  ['What’s a hill you would genuinely die on?', 'Question', ['Think', 'Laugh'], ['Friends', 'Group', 'Coworkers']],
  ['What’s something you changed your mind about in the last year?', 'Question', ['Think', 'Open up'], ['Date', 'Friends', 'Strangers']],
  ['What does a perfect ordinary day look like for you?', 'Question', ['Open up', 'Think'], ['Date', 'Friends']],
  ['Which book or film changed how you see people?', 'Question', ['Think', 'Open up'], ['Date', 'Strangers']],
  ['What’s a question you wish people asked you more?', 'Question', ['Open up', 'Feel special'], ['Date', 'Friends']],
  ['If you could master one thing overnight, what would it be?', 'Question', ['Think', 'Break the ice'], ['Strangers', 'Group']],
  ['What’s something you’re proud of that nobody ever asks about?', 'Question', ['Open up', 'Feel special'], ['Friends', 'Date']],
  ['What’s a small thing that makes your day noticeably better?', 'Question', ['Open up', 'Feel special'], ['Friends', 'Date', 'Strangers']],
  ['What would you do with a free Tuesday if nobody could ever find out?', 'Question', ['Think', 'Laugh'], ['Friends', 'Date']],
  ['What’s the best advice you ignored?', 'Question', ['Think', 'Laugh'], ['Elders', 'Friends']],
  ['What’s a smell that instantly takes you back to childhood?', 'Question', ['Open up', 'Think'], ['Friends', 'Date']],
  ['What’s the most spontaneous thing you’ve ever done?', 'Question', ['Laugh', 'Open up'], ['Date', 'Strangers']],
  ['What’s the worst job you ever had, and what did it teach you?', 'Question', ['Laugh', 'Open up'], ['Strangers', 'Coworkers']],

  // Family and elders
  ['Grandpa, what’s something you did at my age that you never told Mom about?', 'Question', ['Open up', 'Laugh'], ['Elders', 'Family']],
  ['Nani, how did you know Nana was the one?', 'Question', ['Open up', 'Feel special'], ['Elders', 'Family']],
  ['Mom, what did you want to be when you were my age?', 'Question', ['Open up', 'Feel special'], ['Family']],
  ['Dad, which of your old songs should I actually listen to?', 'Question', ['Feel special', 'Open up'], ['Family', 'Elders']],
  ['What did people worry about when you were young that turned out fine?', 'Question', ['Think', 'Open up'], ['Elders']],
  ['Which fictional family would you want to spend a holiday with?', 'Question', ['Laugh', 'Break the ice'], ['Family', 'Group']],

  // Compliments
  ['You have the kind of laugh that makes strangers turn around and smile.', 'Compliment', ['Blush', 'Feel special'], ['Crush', 'Date']],
  ['You listen like the conversation actually matters. It does.', 'Compliment', ['Feel special'], ['Friends', 'Date']],
  ['You’re the friend everyone calls when it matters. That says a lot.', 'Compliment', ['Feel special'], ['Friends']],
  ['You make hard things look easy, and I notice.', 'Compliment', ['Feel special', 'Blush'], ['Coworkers', 'Friends']],
  ['You make home feel like a place, not just a building.', 'Compliment', ['Feel special'], ['Family']],
  ['Your taste in music is honestly a personality I’d like to borrow.', 'Compliment', ['Blush', 'Feel special'], ['Friends', 'Crush']],
  ['You’re the only notification I don’t swipe away.', 'Compliment', ['Blush'], ['Crush']],

  // Jokes and flirting
  ['I’d say you’re out of my league, but I don’t really follow sports.', 'Joke', ['Laugh', 'Blush'], ['Crush']],
  ['I’m not saying I’m Batman, but have you ever seen us in the same room?', 'Joke', ['Laugh', 'Break the ice'], ['Group', 'Strangers']],
  ['I was going to tell you a joke about time travel, but you didn’t like it.', 'Joke', ['Laugh'], ['Friends', 'Coworkers']],
  ['Is it hot in here or is it just the way you explain spreadsheets?', 'Joke', ['Laugh', 'Blush'], ['Crush', 'Coworkers']],

  // Poetry
  ['I tried to write you a poem, but every line just ended with your name.', 'Poetry', ['Blush', 'Feel special'], ['Crush', 'Date']],
  ['You are the quiet in my loud days, the sun in my 6 a.m.', 'Poetry', ['Blush', 'Feel special'], ['Crush']],
  ['Some people are poems you only understand on the second read.', 'Poetry', ['Think', 'Feel special'], ['Friends', 'Date']],
  ['Mom, you were my first home and you still are.', 'Poetry', ['Feel special', 'Open up'], ['Family']],

  // Comebacks
  ['That’s not a bad idea. It’s just early.', 'Comeback', ['Laugh'], ['Coworkers', 'Friends']],
  ['I’m not arguing, I’m just explaining why I’m right.', 'Comeback', ['Laugh'], ['Friends', 'Family']],
  ['Let’s circle back when the circle has a point.', 'Comeback', ['Laugh'], ['Coworkers']],
  ['Bold of you to assume I have my life together enough to be late on purpose.', 'Comeback', ['Laugh'], ['Friends']],
]

export function seedOfficial() {
  const password = process.env.OFFICIAL_PASSWORD
  return tx(() => {
    let user = sql('SELECT id FROM users WHERE handle = ?').get(OFFICIAL)
    if (!user) {
      const id = Number(sql('INSERT INTO users (handle, pass) VALUES (?, ?)').run(OFFICIAL, password ? hashPassword(password) : null).lastInsertRowid)
      sql("INSERT INTO collections (user_id, name) VALUES (?, 'Saved')").run(id)
      user = { id }
    } else if (password) {
      sql('UPDATE users SET pass = ? WHERE id = ?').run(hashPassword(password), user.id) // env is the source of truth: rotate by changing it
    }
    const has = sql('SELECT 1 FROM lines WHERE user_id = ? AND text = ?')
    const add = sql(`INSERT INTO lines (user_id, text, type, feel, who, visibility) VALUES (?, ?, ?, ?, ?, 'public')`)
    let added = 0
    for (const [text, type, feel, who] of lines) {
      if (has.get(user.id, text)) continue
      add.run(user.id, text, type, JSON.stringify(feel), JSON.stringify(who))
      added++
    }
    return { added, canLogIn: !!password }
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = seedOfficial()
  console.log(`@${OFFICIAL}: ${r.added} new lines.${r.canLogIn ? '' : ' OFFICIAL_PASSWORD is not set, so the account cannot log in.'}`)
}
