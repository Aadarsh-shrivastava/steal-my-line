// Builds the Fastify app: plugins, auth, error format, routes, and the web app.
// Browsing is open; anything that writes needs a logged-in user.
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import fastifyCors from '@fastify/cors'
import fastifyRateLimit from '@fastify/rate-limit'
import { existsSync } from 'node:fs'
import { loadUser } from './lib/auth.js'
import { errorHandler } from './lib/errors.js'
import authRoutes from './routes/auth.js'
import lineRoutes from './routes/lines.js'
import userRoutes from './routes/users.js'
import collectionRoutes from './routes/collections.js'
import feedRoutes from './routes/feed.js'
import { cleanupInteractions } from './lib/feed.js'

export const app = Fastify({ logger: process.env.NODE_ENV !== 'test' })

// Only needed when the web app is hosted on another domain: CORS_ORIGIN=https://my-frontend.app (comma-separated)
if (process.env.CORS_ORIGIN) app.register(fastifyCors, { origin: process.env.CORS_ORIGIN.split(','), methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] })
app.register(fastifyRateLimit, { // routes opt in via config.rateLimit
  global: false,
  errorResponseBuilder: () => ({ statusCode: 429, code: 'rate_limited', message: 'Too many tries. Wait a minute and try again.' }),
})

app.decorateRequest('user', null)
app.addHook('onRequest', loadUser)
app.setErrorHandler(errorHandler)

app.get('/health', async () => ({ status: 'ok' }))
app.register(authRoutes)
app.register(lineRoutes)
app.register(userRoutes)
app.register(collectionRoutes)
app.register(feedRoutes)

// Expire old feed history on boot and every 6 hours, never on the request path
cleanupInteractions()
setInterval(cleanupInteractions, 6 * 60 * 60 * 1000).unref()

// Serve the built web app (web/dist) from the same origin; app routes fall back to index.html
const dist = new URL('../web/dist/', import.meta.url).pathname
const hasWeb = existsSync(dist)
if (hasWeb) app.register(fastifyStatic, { root: dist })
app.setNotFoundHandler((req, reply) => hasWeb && !req.url.startsWith('/api')
  ? reply.sendFile('index.html')
  : reply.code(404).send({ code: 'not_found', message: "That page or endpoint doesn't exist." }))
