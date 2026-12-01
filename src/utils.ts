import type { BabyRecord, DiaperData, RecordInput, RecordType } from '../shared/types'

export const DAY = 24 * 60 * 60 * 1000

const pad = (n: number) => String(n).padStart(2, '0')

export const startOfDay = (ts: number) => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export const toLocalInput = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const fromLocalInput = (s: string) => new Date(s).getTime()

export const toDateInput = (ts: number) => toLocalInput(ts).slice(0, 10)

export const fmtTime = (ts: number) => {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六']

export const fmtDateLabel = (ts: number) => {
  const today = startOfDay(Date.now())
  const day = startOfDay(ts)
  const d = new Date(ts)
  const base = `${d.getMonth() + 1}月${d.getDate()}日 周${WEEK[d.getDay()]}`
  if (day === today) return `今天 · ${base}`
  if (day === today - DAY) return `昨天 · ${base}`
  return base
}

export const fmtAgo = (ts: number, now = Date.now()) => {
  const mins = Math.max(0, Math.floor((now - ts) / 60000))
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins}分钟前`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h < 24) return m ? `${h}小时${m}分前` : `${h}小时前`
  return `${Math.floor(h / 24)}天前`
}

export const fmtAge = (birthday: string) => {
  if (!birthday) return ''
  const b = new Date(`${birthday}T00:00:00`)
  const now = new Date()
  if (isNaN(b.getTime()) || b > now) return ''
  let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth())
  if (now.getDate() < b.getDate()) months--
  const anchor = new Date(b)
  anchor.setMonth(b.getMonth() + months)
  const days = Math.floor((startOfDay(now.getTime()) - anchor.getTime()) / DAY)
  const totalDays = Math.floor((startOfDay(now.getTime()) - b.getTime()) / DAY) + 1
  if (months <= 0) return `第${totalDays}天`
  return days ? `${months}个月${days}天` : `${months}个月`
}

export const TYPE_META: Record<RecordType, { label: string; icon: string; color: string }> = {
  feed: { label: '喂奶', icon: '🍼', color: '#ff8fab' },
  diaper: { label: '大小便', icon: '💩', color: '#f4a259' },
  medicine: { label: '吃药', icon: '💊', color: '#5aa9e6' },
}

export const RECORD_ORDER: RecordType[] = ['feed', 'diaper', 'medicine']

export const DIAPER_KIND = { pee: '小便', poop: '大便' } as const
export const DIAPER_COLOR = {
  golden: '金黄',
  yellow: '黄',
  yellowgreen: '黄绿',
  green: '绿',
  other: '其他',
} as const
export const DIAPER_COLOR_HEX: Partial<Record<keyof typeof DIAPER_COLOR, string>> = {
  golden: '#f5b700',
  yellow: '#f7dc6f',
  yellowgreen: '#b5c938',
  green: '#4caf50',
}
export const DIAPER_TEXTURE = { watery: '稀水', paste: '糊状', formed: '成形', hard: '干硬' } as const
export const DIAPER_SIZE = { small: '少', medium: '中', large: '多' } as const

export const describe = (r: RecordInput): string => {
  switch (r.type) {
    case 'feed':
      return `${r.data.amount_ml} ml`
    case 'diaper': {
      const d = r.data as DiaperData
      const parts: string[] = [DIAPER_KIND[d.kind]]
      if (d.kind !== 'pee') {
        if (d.color) parts.push(DIAPER_COLOR[d.color])
        if (d.texture) parts.push(DIAPER_TEXTURE[d.texture])
        if (d.size) parts.push(`量${DIAPER_SIZE[d.size]}`)
      }
      return parts.join(' · ')
    }
    case 'medicine':
      return [r.data.name, r.data.dose ? `${r.data.dose}${r.data.unit || ''}` : ''].filter(Boolean).join(' ')
  }
}

export type DaySummary = { feedMl: number; feedCount: number; pee: number; poop: number; medicine: number }

export const summarize = (records: BabyRecord[]): DaySummary => {
  const s: DaySummary = { feedMl: 0, feedCount: 0, pee: 0, poop: 0, medicine: 0 }
  for (const r of records) {
    if (r.type === 'feed') {
      s.feedMl += r.data.amount_ml
      s.feedCount++
    } else if (r.type === 'diaper') {
      if (r.data.kind === 'pee') s.pee++
      else s.poop++
    } else s.medicine++
  }
  return s
}
