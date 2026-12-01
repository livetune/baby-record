import { z } from 'zod'
import { recordInputSchema, type RecordInput } from '../shared/types'

export const DEFAULT_AI_MODEL = '@cf/openai/gpt-oss-120b'

/** 只对已知支持的模型传推理强度，其他模型不传，避免参数不兼容报错 */
const defaultReasoningEffort = (model: string): string | undefined => {
  if (model.includes('gpt-oss')) return 'low'
  if (model.includes('deepseek')) return 'none'
  return undefined
}

/** 家庭用户都在国内，时间统一按北京时间理解 */
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000

const pad = (n: number) => String(n).padStart(2, '0')

const fmtBeijing = (ts: number) => {
  const d = new Date(ts + TZ_OFFSET_MS)
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getUTCDay()]
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}（周${week}）`
}

const parseBeijing = (s: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s.trim())
  if (!m) return null
  const [, y, mo, d, h, mi] = m.map(Number)
  const ts = Date.UTC(y, mo - 1, d, h, mi) - TZ_OFFSET_MS
  return isNaN(ts) ? null : ts
}

const nullable = <T extends z.ZodTypeAny>(t: T) => t.nullish().transform((v) => v ?? undefined)

/** 模型输出的原始结构（扁平、宽松），再转换为严格的 RecordInput */
const aiRecordSchema = z.object({
  type: z.enum(['feed', 'diaper', 'medicine', 'sleep']),
  time: z.string(),
  end_time: nullable(z.string()),
  status: nullable(z.enum(['asleep', 'awake'])),
  amount_ml: nullable(z.coerce.number()),
  kind: nullable(z.enum(['pee', 'poop'])),
  color: nullable(z.enum(['golden', 'yellow', 'yellowgreen', 'green', 'other'])),
  texture: nullable(z.enum(['watery', 'paste', 'formed', 'hard'])),
  size: nullable(z.enum(['small', 'medium', 'large'])),
  name: nullable(z.string()),
  dose: nullable(z.coerce.number()),
  unit: nullable(z.string()),
  note: nullable(z.string()),
})

const aiOutputSchema = z.object({
  records: z.array(z.unknown()).default([]),
  question: nullable(z.string()),
})

const JSON_SCHEMA = {
  type: 'object',
  properties: {
    records: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['feed', 'diaper', 'medicine', 'sleep'] },
          time: { type: 'string', description: 'YYYY-MM-DD HH:mm，北京时间' },
          end_time: { type: ['string', 'null'], description: '睡眠结束时间，格式同 time' },
          status: { type: ['string', 'null'], enum: ['asleep', 'awake', null], description: '睡眠状态：asleep=入睡/睡着，awake=醒来/睡醒' },
          amount_ml: { type: ['integer', 'null'] },
          kind: { type: ['string', 'null'], enum: ['pee', 'poop', null] },
          color: { type: ['string', 'null'], enum: ['golden', 'yellow', 'yellowgreen', 'green', 'other', null] },
          texture: { type: ['string', 'null'], enum: ['watery', 'paste', 'formed', 'hard', null] },
          size: { type: ['string', 'null'], enum: ['small', 'medium', 'large', null] },
          name: { type: ['string', 'null'] },
          dose: { type: ['number', 'null'] },
          unit: { type: ['string', 'null'] },
          note: { type: ['string', 'null'] },
        },
        required: ['type', 'time'],
      },
    },
    question: { type: ['string', 'null'] },
  },
  required: ['records', 'question'],
}

const buildSystemPrompt = (medicines: string[]) => `你是一个婴儿护理记录助手。把家长说的话解析成结构化记录，只输出 JSON，不要任何解释。

## 记录类型
1. feed 喂奶（只有配方奶）：必填 amount_ml（整数，毫升）。
2. diaper 大小便：必填 kind，pee=小便（尿、嘘嘘、尿尿、换了湿尿布），poop=大便（拉、便便、臭臭、粑粑）。
   - 同时有大便和小便时，拆成两条记录（一条 pee、一条 poop），时间相同。
   - 仅大便可填：
     - color：golden=金黄，yellow=黄，yellowgreen=黄绿，green=绿，other=其他颜色（如褐、黑、红、白，并把具体颜色写进 note）
     - texture：watery=稀/水样/蛋花样，paste=糊状/软，formed=成形/条状，hard=干/硬/颗粒
     - size：small=少/一点点，medium=中等/正常，large=多/很多
   - 没提到的可选字段填 null，不要猜。
3. medicine 吃药/补充剂：必填 name。常用药：${medicines.length ? medicines.join('、') : '（无）'}。
   - 说法能对应常用药时，name 用常用药的原名（如"维D""维生素D""d3"→D3，"维AD""伊可新"→AD）。
   - 提到剂量时填 dose（数字，中文数字要转换，如"一包"→1、"两滴"→2）和 unit（如 粒、滴、ml、包、片、mg）；没说剂量就填 null。
4. sleep 睡眠：status 区分事件，asleep=入睡/睡着，awake=醒来/睡醒。
   - 只说"醒了/睡醒了/宝宝醒了" → status=awake，time=醒来时间，end_time=null。
   - 只说"睡了/睡着了/宝宝睡了" → status=asleep，time=入睡时间，end_time=null。
   - 完整时段（给了起止或时长）：
     - "从X点睡到Y点""X点到Y点睡的" → status=asleep，time=X（入睡），end_time=Y（醒来）。
     - 只给时长没给起止（如"睡了1小时""午睡1小时"）：通常表示刚结束，status=asleep，end_time=当前时间，time=end_time-时长。
   - 跨天睡眠（如"昨晚10点睡到今天7点"）time 和 end_time 可以是不同日期，正常按各自日期时间填。

## 多条记录
- 一次说多个事件（用分号、逗号、句号、换行，或"然后/接着/又/还有/再"等词连接）时，拆成多条记录，每条各自独立理解时间。
- 同一条话里不同时间点做不同的事，分别输出对应时间。
- 已拆分的记录不要合并，也不要漏掉；只有确实无法确定必填信息时才跳过并在 question 追问。

## 时间 time
- 格式 "YYYY-MM-DD HH:mm"，北京时间。当前时间会在用户消息里给出。
- 没提时间或说"刚刚/刚才/现在" → 当前时间。
- "半小时前""1小时前""20分钟前"等 → 从当前时间往前推对应时长。
- 明确日期词：
  - "今天/今天早上/今晚" → 今天；"昨天""昨儿" → 昨天；"前天" → 前天；"大前天" → 大前天；"明天" → 明天。
  - "周X/星期X/礼拜X"（如"周一""星期天"）→ 本周（周一起算）对应的那一天；若该天晚于今天则取上周的同一天。
- 只说钟点（如"9点多""下午3点"）→ 默认取今天该时刻；如果该时刻晚于当前时间，取昨天。整点（"3点"）按 X:00，"X点多"按 X:15，"X点半"按 X:30，"X点一刻"按 X:15。
- 时间段（未给具体钟点时）：凌晨=0-5点，早上/早晨=6-8点，上午=9-11点，中午=12点，下午=13-17点，晚上=18-23点；取该时段中间值（如"早上"→7点，"下午"→15点，"晚上"→20点）。
- 未说上午/下午时，选最接近且不晚于当前时间的那个。

## 备注 note
- 与记录有关但不属于上述字段的信息（如"吐了一点""有奶瓣""喝得很急""医生让吃的"）写进对应记录的 note，保持简洁、用原话。
- 没有就填 null。

## 无法确定时
- 喂奶没说量、吃药没说是什么药等必填信息缺失 → 不要编造，该条不输出，并在 question 里用一句话追问（如"喝了多少毫升？""吃了什么药？"）。
- 与记录无关的话 → records 为空，question 回复"我只能帮你记录喂奶、大小便、吃药和睡眠哦"。
- 能解析的照常输出；没有需要追问的，question 填 null。

## 输出格式
{"records":[{"type":"feed","time":"2026-01-01 08:30","end_time":null,"amount_ml":120,"kind":null,"color":null,"texture":null,"size":null,"name":null,"dose":null,"unit":null,"note":null}],"question":null}`

export type ParseResult = { records: RecordInput[]; question: string | null }

const extractJson = (text: string) => {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('模型未返回 JSON')
  return JSON.parse(cleaned.slice(start, end + 1))
}

const toRecordInput = (raw: unknown, now: number): RecordInput | null => {
  const r = aiRecordSchema.safeParse(raw)
  if (!r.success) return null
  const a = r.data
  let occurred_at = parseBeijing(a.time) ?? now
  if (occurred_at > now + 5 * 60 * 1000) occurred_at = now
  const note = a.note?.trim() || null
  let candidate: unknown
  if (a.type === 'feed') {
    candidate = { type: 'feed', occurred_at, note, data: { amount_ml: a.amount_ml ? Math.round(a.amount_ml) : 0 } }
  } else if (a.type === 'diaper') {
    const data =
      a.kind === 'poop'
        ? { kind: 'poop', color: a.color, texture: a.texture, size: a.size }
        : { kind: a.kind ?? 'pee' }
    candidate = { type: 'diaper', occurred_at, note, data }
  } else if (a.type === 'sleep') {
    if (a.status === 'awake') {
      candidate = { type: 'sleep', occurred_at, note, data: { kind: 'awake' } }
    } else {
      const end_at = parseBeijing(a.end_time ?? '') ?? undefined
      candidate = {
        type: 'sleep',
        occurred_at,
        note,
        data: end_at && end_at > occurred_at ? { kind: 'asleep', end_at } : { kind: 'asleep' },
      }
    }
  } else {
    const dose = a.dose && a.dose > 0 ? a.dose : undefined
    candidate = {
      type: 'medicine',
      occurred_at,
      note,
      data: { name: a.name?.trim() ?? '', dose, unit: dose ? a.unit?.trim() || undefined : undefined },
    }
  }
  const v = recordInputSchema.safeParse(candidate)
  return v.success ? v.data : null
}

export async function parseWithAI(opts: {
  ai: Ai
  model: string
  /** 推理强度：deepseek 等支持 none；gpt-oss 最低只支持 low */
  reasoningEffort?: string
  text: string
  medicines: string[]
  now?: number
}): Promise<ParseResult> {
  const now = opts.now ?? Date.now()
  const messages = [
    { role: 'system', content: buildSystemPrompt(opts.medicines) },
    { role: 'user', content: `当前时间：${fmtBeijing(now)}\n家长说：${opts.text}` },
  ]

  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const effort = opts.reasoningEffort || defaultReasoningEffort(opts.model)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const params: Record<string, any> = { messages, temperature: 0, max_tokens: 2000 }
      if (effort) params.reasoning_effort = effort
      // 第一次用结构化输出；部分模型不支持时，第二次退回纯提示词约束
      if (attempt === 0) {
        params.response_format = { type: 'json_schema', json_schema: { name: 'baby_records', schema: JSON_SCHEMA } }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await (opts.ai as any).run(opts.model, params)
      const content: unknown = res?.choices?.[0]?.message?.content ?? res?.response
      const json = typeof content === 'string' ? extractJson(content) : content
      const out = aiOutputSchema.parse(json)
      const records = out.records.map((r) => toRecordInput(r, now))
      const valid = records.filter((r): r is RecordInput => r !== null)
      const withSource = valid.map((r) => ({ ...r, source_text: opts.text }))
      const dropped = records.length - valid.length
      let question = out.question?.trim() || null
      if (dropped && !question) question = '有部分内容没识别清楚，可以换个说法再试试'
      if (!valid.length && !question) question = '没有识别到可记录的内容，可以换个说法再试试'
      return { records: withSource, question }
    } catch (e) {
      lastError = e
    }
  }
  throw new Error(`AI 解析失败：${(lastError as Error)?.message ?? '未知错误'}`)
}
