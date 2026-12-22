import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  RECORD_TYPES,
  medicineInputSchema,
  recordInputSchema,
  settingsSchema,
} from '../shared/types'
import { DEFAULT_AI_MODEL, parseWithAI } from './ai'

type Env = { Bindings: { DB: D1Database; AI: Ai; AI_MODEL?: string; AI_REASONING_EFFORT?: string } }

const app = new Hono<Env>().basePath('/api')

const uid = () => crypto.randomUUID()

const userOf = (req: Request) =>
  req.headers.get('Cf-Access-Authenticated-User-Email') ?? null

type RecordRow = {
  id: string
  type: string
  occurred_at: number
  data: string
  note: string | null
  source_text: string | null
  created_by: string | null
  created_at: number
  updated_at: number
}

const toRecord = (r: RecordRow) => ({ ...r, data: JSON.parse(r.data) })

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: err.message || 'Internal Error' }, 500)
})

app.get('/me', (c) => c.json({ email: userOf(c.req.raw) }))

/* ---------------- records ---------------- */

app.get(
  '/records',
  zValidator(
    'query',
    z.object({
      from: z.coerce.number().int().optional(),
      to: z.coerce.number().int().optional(),
      type: z.enum(RECORD_TYPES).optional(),
      limit: z.coerce.number().int().min(1).max(2000).default(500),
    }),
  ),
  async (c) => {
    const { from, to, type, limit } = c.req.valid('query')
    const where = ['deleted_at IS NULL']
    const args: unknown[] = []
    if (from !== undefined) (where.push('occurred_at >= ?'), args.push(from))
    if (to !== undefined) (where.push('occurred_at < ?'), args.push(to))
    if (type) (where.push('type = ?'), args.push(type))
    args.push(limit)
    const { results } = await c.env.DB.prepare(
      `SELECT id, type, occurred_at, data, note, source_text, created_by, created_at, updated_at
       FROM records WHERE ${where.join(' AND ')}
       ORDER BY occurred_at DESC LIMIT ?`,
    )
      .bind(...args)
      .all<RecordRow>()
    return c.json(results.map(toRecord))
  },
)

app.get('/records/latest', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT r.id, r.type, r.occurred_at, r.data, r.note, r.source_text, r.created_by, r.created_at, r.updated_at
     FROM records r
     JOIN (SELECT type, MAX(occurred_at) m FROM records WHERE deleted_at IS NULL GROUP BY type) t
       ON r.type = t.type AND r.occurred_at = t.m
     WHERE r.deleted_at IS NULL`,
  ).all<RecordRow>()
  return c.json(results.map(toRecord))
})

app.post('/records', zValidator('json', recordInputSchema), async (c) => {
  const input = c.req.valid('json')
  const now = Date.now()
  const id = uid()
  await c.env.DB.prepare(
    `INSERT INTO records (id, type, occurred_at, data, note, source_text, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      input.type,
      input.occurred_at,
      JSON.stringify(input.data),
      input.note || null,
      input.source_text || null,
      userOf(c.req.raw),
      now,
      now,
    )
    .run()
  return c.json({ id }, 201)
})

app.post(
  '/records/batch',
  zValidator(
    'json',
    z.object({ records: z.array(recordInputSchema).min(1).max(100), batch_id: z.string().max(64).optional() }),
  ),
  async (c) => {
    const { records, batch_id } = c.req.valid('json')
    const now = Date.now()
    const user = userOf(c.req.raw)
    // 幂等：同一 batch_id 只落库一次（记录与标记在同一批事务内，原子生效）
    if (batch_id) {
      const dup = await c.env.DB.prepare(`SELECT batch_id FROM record_batches WHERE batch_id = ?`).bind(batch_id).first()
      if (dup) return c.json({ count: 0, duplicate: true })
    }
    const stmts = records.map((input) =>
      c.env.DB.prepare(
        `INSERT INTO records (id, type, occurred_at, data, note, source_text, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        uid(),
        input.type,
        input.occurred_at,
        JSON.stringify(input.data),
        input.note || null,
        input.source_text || null,
        user,
        now,
        now,
      ),
    )
    if (batch_id) {
      stmts.push(c.env.DB.prepare(`INSERT INTO record_batches (batch_id, created_at) VALUES (?, ?)`).bind(batch_id, now))
    }
    await c.env.DB.batch(stmts)
    return c.json({ count: records.length }, 201)
  },
)

app.put('/records/:id', zValidator('json', recordInputSchema), async (c) => {
  const input = c.req.valid('json')
  const res = await c.env.DB.prepare(
    `UPDATE records SET type = ?, occurred_at = ?, data = ?, note = ?, updated_at = ?
     WHERE id = ? AND deleted_at IS NULL`,
  )
    .bind(input.type, input.occurred_at, JSON.stringify(input.data), input.note || null, Date.now(), c.req.param('id'))
    .run()
  if (!res.meta.changes) return c.json({ error: 'Not Found' }, 404)
  return c.json({ ok: true })
})

app.delete('/records/:id', async (c) => {
  await c.env.DB.prepare(`UPDATE records SET deleted_at = ? WHERE id = ?`)
    .bind(Date.now(), c.req.param('id'))
    .run()
  return c.json({ ok: true })
})

app.post('/records/:id/restore', async (c) => {
  await c.env.DB.prepare(`UPDATE records SET deleted_at = NULL WHERE id = ?`)
    .bind(c.req.param('id'))
    .run()
  return c.json({ ok: true })
})

/* ---------------- medicines ---------------- */

app.get('/medicines', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM medicines ORDER BY created_at ASC`,
  ).all()
  return c.json(results)
})

app.post('/medicines', zValidator('json', medicineInputSchema), async (c) => {
  const m = c.req.valid('json')
  const id = uid()
  await c.env.DB.prepare(
    `INSERT INTO medicines (id, name, default_dose, unit, created_at) VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(id, m.name, m.default_dose ?? null, m.unit || null, Date.now())
    .run()
  return c.json({ id }, 201)
})

app.put('/medicines/:id', zValidator('json', medicineInputSchema), async (c) => {
  const m = c.req.valid('json')
  await c.env.DB.prepare(
    `UPDATE medicines SET name = ?, default_dose = ?, unit = ? WHERE id = ?`,
  )
    .bind(m.name, m.default_dose ?? null, m.unit || null, c.req.param('id'))
    .run()
  return c.json({ ok: true })
})

app.delete('/medicines/:id', async (c) => {
  await c.env.DB.prepare(`DELETE FROM medicines WHERE id = ?`).bind(c.req.param('id')).run()
  return c.json({ ok: true })
})

/* ---------------- ai ---------------- */

app.post(
  '/ai/parse',
  zValidator('json', z.object({ text: z.string().trim().min(1).max(300) })),
  async (c) => {
    if (!c.env.AI) return c.json({ error: '未配置 Workers AI 绑定' }, 500)
    const { text } = c.req.valid('json')
    const { results } = await c.env.DB.prepare(`SELECT name FROM medicines ORDER BY created_at ASC`).all<{
      name: string
    }>()
    const out = await parseWithAI({
      ai: c.env.AI,
      model: c.env.AI_MODEL || DEFAULT_AI_MODEL,
      reasoningEffort: c.env.AI_REASONING_EFFORT,
      text,
      medicines: results.map((r) => r.name),
    })
    return c.json(out)
  },
)

/* ---------------- settings ---------------- */

app.get('/settings', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT key, value FROM settings`).all<{
    key: string
    value: string
  }>()
  return c.json(Object.fromEntries(results.map((r) => [r.key, r.value])))
})

app.put('/settings', zValidator('json', settingsSchema), async (c) => {
  const s = c.req.valid('json')
  const stmts = Object.entries(s)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) =>
      c.env.DB.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      ).bind(k, String(v)),
    )
  if (stmts.length) await c.env.DB.batch(stmts)
  return c.json({ ok: true })
})

export default app
