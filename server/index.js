// Entry point: node index.js
import { app } from './app.js'
import { seedOfficial, OFFICIAL } from './official.js'

const { added, canLogIn } = seedOfficial()
app.log.info(`@${OFFICIAL}: ${added} new lines${canLogIn ? '' : ' (OFFICIAL_PASSWORD not set, account cannot log in)'}`)

await app.listen({ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' })
