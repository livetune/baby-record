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
  sleep: { label: '睡眠', icon: '😴', color: '#9b8afb' },
}

export const RECORD_ORDER: RecordType[] = ['feed', 'diaper', 'medicine', 'sleep']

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

/** 分钟 → "X小时Y分" / "X分钟" */
export const fmtDuration = (min: number) => {
  min = Math.round(min)
  if (min < 60) return `${min}分钟`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h}小时${m}分` : `${h}小时`
}

/** 分钟 → 紧凑小时数值（如 "12.5" / "8"），用于首页/汇总显示 */
export const fmtSleepHours = (min: number) => {
  const h = Math.round(min) / 60
  const rounded = Math.round(h * 10) / 10
  return rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)
}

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
    case 'sleep': {
      if (r.data.kind === 'awake') return `醒来 ${fmtTime(r.occurred_at)}`
      if (!r.data.end_at) return `入睡 ${fmtTime(r.occurred_at)}`
      const min = Math.max(0, Math.round((r.data.end_at - r.occurred_at) / 60000))
      return `${fmtTime(r.occurred_at)} - ${fmtTime(r.data.end_at)}（${fmtDuration(min)}）`
    }
  }
}

/** 复制单条记录为一行文本：时间 事件 备注 */
export const toCopyLine = (r: BabyRecord): string => {
  const time = fmtTime(r.occurred_at)
  const label = TYPE_META[r.type].label
  const note = r.note ? ` ${r.note.replace(/\s+/g, ' ').trim()}` : ''
  switch (r.type) {
    case 'feed':
      return `${time} ${label} ${r.data.amount_ml}ml${note}`
    case 'diaper': {
      const d = r.data as DiaperData
      const parts: string[] = [DIAPER_KIND[d.kind]]
      if (d.kind !== 'pee') {
        if (d.color) parts.push(DIAPER_COLOR[d.color])
        if (d.texture) parts.push(DIAPER_TEXTURE[d.texture])
        if (d.size) parts.push(`量${DIAPER_SIZE[d.size]}`)
      }
      return `${time} ${label} ${parts.join(' ')}${note}`
    }
    case 'medicine': {
      const dose = r.data.dose ? `${r.data.dose}${r.data.unit || ''}` : ''
      return `${time} ${label} ${[r.data.name, dose].filter(Boolean).join(' ')}${note}`
    }
    case 'sleep': {
      if (r.data.kind === 'awake') return `${time} ${label} 醒来${note}`
      if (!r.data.end_at) return `${time} ${label} 入睡${note}`
      const min = Math.max(0, Math.round((r.data.end_at - r.occurred_at) / 60000))
      return `${time} ${label} 至${fmtTime(r.data.end_at)}（${fmtDuration(min)}）${note}`
    }
  }
}

export type DaySummary = { feedMl: number; feedCount: number; pee: number; poop: number; medicine: number; sleepMin: number }

export const summarize = (records: BabyRecord[]): DaySummary => {
  const s: DaySummary = { feedMl: 0, feedCount: 0, pee: 0, poop: 0, medicine: 0, sleepMin: 0 }
  for (const r of records) {
    if (r.type === 'feed') {
      s.feedMl += r.data.amount_ml
      s.feedCount++
    } else if (r.type === 'diaper') {
      if (r.data.kind === 'pee') s.pee++
      else s.poop++
    } else if (r.type === 'medicine') {
      s.medicine++
    }
    // sleep 不在此处累加，由 sleepMinutesByDay 统一配对统计
  }
  return s
}

/**
 * 睡眠时长统计：把「只入睡」与「只醒来」配对成时段，
 * 按醒来/结束时间归属到天。返回 Map<当天0点时间戳, 睡眠分钟数>。
 */
export const sleepMinutesByDay = (records: BabyRecord[]): Map<number, number> => {
  const map = new Map<number, number>()
  const sleeps = records.filter((r) => r.type === 'sleep').sort((a, b) => a.occurred_at - b.occurred_at)
  const pending: number[] = [] // 待配对的入睡时间戳（最近的在后）
  const add = (start: number, end: number) => {
    const min = Math.max(0, Math.round((end - start) / 60000))
    if (min <= 0) return
    const day = startOfDay(end)
    map.set(day, (map.get(day) ?? 0) + min)
  }
  for (const r of sleeps) {
    if (r.data.kind === 'awake') {
      const start = pending.pop()
      if (start != null) add(start, r.occurred_at)
    } else if (r.data.end_at) {
      add(r.occurred_at, r.data.end_at)
    } else {
      pending.push(r.occurred_at)
    }
  }
  return map
}

/** 记录的展示归属时间：睡眠按醒来/结束时间归属（与统计一致），其余按 occurred_at */
export const anchorTime = (r: BabyRecord): number => {
  if (r.type === 'sleep') {
    if (r.data.kind === 'awake') return r.occurred_at
    if (r.data.end_at) return r.data.end_at
  }
  return r.occurred_at
}

/** 睡眠「醒来」记录（表示上一段睡眠在此刻结束） */
const isAwakeRecord = (r: BabyRecord): boolean => r.type === 'sleep' && r.data.kind === 'awake'

/** 同时间戳时：醒来优先排在前面，其余保持原顺序 */
const sameTimeOrder = (a: BabyRecord, b: BabyRecord): number => {
  const pa = isAwakeRecord(a) ? 0 : 1
  const pb = isAwakeRecord(b) ? 0 : 1
  return pa - pb
}

/** 按时间升序（旧 → 新），同时间戳醒来在前 */
export const sortRecordsAsc = (list: BabyRecord[]): BabyRecord[] =>
  list.slice().sort((a, b) => a.occurred_at - b.occurred_at || sameTimeOrder(a, b))

/** 按时间降序（新 → 旧），同时间戳醒来在前 */
export const sortRecordsDesc = (list: BabyRecord[]): BabyRecord[] =>
  list.slice().sort((a, b) => b.occurred_at - a.occurred_at || sameTimeOrder(a, b))
