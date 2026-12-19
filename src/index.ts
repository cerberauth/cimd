import { Hono } from 'hono'
import type { Env } from './types'
import { serveClientDocument } from './routes/serve'
import { createClient } from './routes/create'
import { updateClient } from './routes/update'
import { deleteClient } from './routes/delete'
import { getClient } from './routes/get'
import { validateClientDocument } from './routes/validate'
import { apiAuth } from './middleware/apiAuth'
import { rateLimit } from './middleware/rateLimit'
import { jsonError } from './lib/responses'
import { homePage } from './views/home'
import { validatorPage } from './views/validator'
import { listTemplates } from './routes/templates'

const app = new Hono<{ Bindings: Env }>()

app.get('/', (c) => c.html(homePage(c.env.CIMD_SERVICE_ORIGIN)))
app.get('/validate', (c) => c.html(validatorPage(c.env.CIMD_SERVICE_ORIGIN)))
app.get('/t', listTemplates)
app.get('/t/', listTemplates)

// Public, unauthenticated: powers the /validate playground page above.
app.post('/validate', rateLimit('VALIDATE_RATE_LIMITER'), validateClientDocument)

// Document-serving path: kept trivial and cacheable, separate from /api/*.
app.get('/c/:id', rateLimit('SERVE_RATE_LIMITER'), serveClientDocument)

// All provisioning endpoints require a JWT verified against the configured JWKS.
app.use('/api/*', rateLimit('API_RATE_LIMITER'), apiAuth())

app.post('/api/clients', createClient)
app.get('/api/clients/:id', getClient)
app.put('/api/clients/:id', updateClient)
app.delete('/api/clients/:id', deleteClient)

app.notFound(() => jsonError(404, 'not found'))

app.onError((err, c) => {
  console.error({
    event: 'unhandled_error',
    method: c.req.method,
    path: c.req.path,
    error: err.message,
    stack: err.stack,
  })
  return jsonError(500, 'internal server error')
})

export default app
