import { useEffect, useMemo, useState } from 'react'
import type { BabyRecord } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import {
  DAY,
  DIAPER_COLOR,
  DIAPER_COLOR_HEX,
  DIAPER_TEXTURE,
  anchorTime,
  avgFeedInterval,
  diaperDistribution,
  fmtDuration,
  sleepDayNightSplit,
  sleepMinutesByDay,
  startOfDay,
  summarize,
  type DaySummary,
} from '../utils'

const RANGES = [7, 14, 30]

type Metric = { key: keyof DaySummary; label: string; unit: string; color: string; scale?: number }

const METRICS: Metric[] = [
  { key: 'feedMl', label: '每日奶量', unit: 'ml', color: '#ff8fab' },
  { key: 'feedCount', label: '喂奶次数', unit: '次', color: '#ffb3c6' },
  { key: 'pee', label: '小便次数', unit: '次', color: '#5aa9e6' },
  { key: 'poop', label: '大便次数', unit: '次', color: '#f4a259' },
  { key: 'sleepMin', label: '睡眠时长', unit: '小时', color: '#9b8afb', scale: 60 },
]

function BarChart({ data, metric }: { data: { day: number; s: DaySummary }[]; metric: Metric }) {
  const scale = metric.scale ?? 1
  const values = data.map((d) => d.s[metric.key] / scale)
  const max = Math.max(1, ...values)
  const active = values.filter((v) => v > 0)
  const avg = active.length ? active.reduce((a, b) => a + b, 0) / active.length : 0
  const showEvery = data.length > 14 ? 5 : data.length > 7 ? 2 : 1
  return (
    <section className="card">
      <div className="card-title">
        <span>{metric.label}</span>
        <span className="card-sub">
          日均 {avg.toFixed(metric.scale ? 1 : metric.key === 'feedMl' ? 0 : 1)} {metric.unit}
        </span>
      </div>
      <div className="bars">
        {data.map((d, i) => {
          const v = d.s[metric.key] / scale
          const date = new Date(d.day)
          return (
            <div className="bar-col" key={d.day}>
              <span className="bar-value">{v ? (metric.scale ? v.toFixed(1) : Math.round(v)) : ''}</span>
              <div className="bar" style={{ height: `${(v / max) * 100}%`, background: metric.color }} />
              <span className="bar-label">
                {(data.length - 1 - i) % showEvery === 0 ? `${date.getMonth() + 1}/${date.getDate()}` : ''}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

type Bucket = { day: number; s: DaySummary }

/** 环比卡片：当前周期 vs 上一周期的日均涨跌 */
function TrendCard({ cur, prev }: { cur: Bucket[]; prev: Bucket[] }) {
  const avgOf = (arr: Bucket[], key: keyof DaySummary, scale = 1) => {
    const vals = arr.map((d) => d.s[key] / scale).filter((v) => v > 0)
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
  }
  const items = [
    { key: 'feedMl' as const, label: '日均奶量', unit: 'ml', dec: 0 },
    { key: 'feedCount' as const, label: '日均喂奶', unit: '次', dec: 1 },
    { key: 'sleepMin' as const, label: '日均睡眠', unit: 'h', dec: 1, scale: 60 },
  ]
  return (
    <section className="card">
      <div className="card-title">
        <span>环比（较上一周期）</span>
        <span className="card-sub">近 {cur.length} 天</span>
      </div>
      <div className="trend-grid">
        {items.map((it) => {
          const c = avgOf(cur, it.key, it.scale ?? 1)
          const p = avgOf(prev, it.key, it.scale ?? 1)
          const delta = c - p
          const pct = p > 0 ? (delta / p) * 100 : null
          return (
            <div className="trend-cell" key={it.key}>
              <div className="trend-label">{it.label}</div>
              <div className="trend-val">
                {c.toFixed(it.dec)}
                <span className="trend-unit">{it.unit}</span>
              </div>
              <div className={`trend-delta${pct === null ? '' : delta > 0 ? ' up' : delta < 0 ? ' down' : ''}`}>
                {pct === null ? '—' : `${delta > 0 ? '↑' : delta < 0 ? '↓' : '→'} ${Math.abs(pct).toFixed(0)}%`}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 平均喂奶间隔卡片 */
function FeedIntervalCard({ minutes, feeds }: { minutes: number | null; feeds: number }) {
  return (
    <section className="card">
      <div className="card-title">
        <span>平均喂奶间隔</span>
        <span className="card-sub">共 {feeds} 次喂奶</span>
      </div>
      {minutes === null ? (
        <div className="empty" style={{ padding: '12px 0' }}>
          数据不足，至少需要两次喂奶记录
        </div>
      ) : (
        <div className="stat-big">{fmtDuration(minutes)}</div>
      )}
    </section>
  )
}

/** 睡眠昼夜分布卡片 */
function SleepSplitCard({ day, night }: { day: number; night: number }) {
  const total = day + night
  const dayPct = total ? Math.round((day / total) * 100) : 0
  const nightPct = total ? 100 - dayPct : 0
  return (
    <section className="card">
      <div className="card-title">
        <span>睡眠昼夜分布</span>
      </div>
      {total ? (
        <>
          <div className="split-bar">
            <span className="split-day" style={{ width: `${dayPct}%` }} />
            <span className="split-night" style={{ width: `${nightPct}%` }} />
          </div>
          <div className="split-legend">
            <span>
              ☀️ 日间 {fmtDuration(day)}（{dayPct}%）
            </span>
            <span>
              🌙 夜间 {fmtDuration(night)}（{nightPct}%）
            </span>
          </div>
        </>
      ) : (
        <div className="empty" style={{ padding: '12px 0' }}>
          暂无睡眠记录
        </div>
      )}
    </section>
  )
}

/** 大便颜色/性状分布卡片 */
function DiaperDistCard({ colors, textures }: { colors: Record<string, number>; textures: Record<string, number> }) {
  const render = (map: Record<string, number>, labels: Record<string, string>, hex?: Partial<Record<string, string>>) => {
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1])
    if (!entries.length) return <div className="dist-empty">暂无数据</div>
    const max = entries[0][1]
    return entries.map(([k, n]) => (
      <div className="dist-row" key={k}>
        <span className="dist-label">
          {hex?.[k] && <i className="dot" style={{ background: hex[k] }} />}
          {labels[k] ?? k}
        </span>
        <span className="dist-bar">
          <i style={{ width: `${(n / max) * 100}%` }} />
        </span>
        <span className="dist-count">{n}</span>
      </div>
    ))
  }
  return (
    <section className="card">
      <div className="card-title">
        <span>大便分布</span>
      </div>
      <div className="dist-section">
        <div className="dist-sub">颜色</div>
        {render(colors, { ...DIAPER_COLOR }, { ...DIAPER_COLOR_HEX })}
      </div>
      <div className="dist-section">
        <div className="dist-sub">性状</div>
        {render(textures, { ...DIAPER_TEXTURE })}
      </div>
    </section>
  )
}

export default function Stats() {
  const { version, toast } = useApp()
  const [days, setDays] = useState(7)
  const [records, setRecords] = useState<BabyRecord[]>([])

  const today = startOfDay(Date.now())

  useEffect(() => {
    const to = startOfDay(Date.now()) + DAY
    // 多拉一个周期 + 一天：用于环比与跨天睡眠配对
    api
      .listRecords({ from: to - (2 * days + 1) * DAY, to })
      .then(setRecords)
      .catch((e) => toast(e.message))
  }, [version, days, toast])

  const { cur, prev } = useMemo(() => {
    const sleepMap = sleepMinutesByDay(records)
    const makeBuckets = (offset: number): Bucket[] => {
      const buckets = new Map<number, BabyRecord[]>()
      for (let i = days - 1; i >= 0; i--) buckets.set(today - (offset + i) * DAY, [])
      for (const r of records) buckets.get(startOfDay(anchorTime(r)))?.push(r)
      return [...buckets.entries()].map(([day, list]) => {
        const s = summarize(list)
        s.sleepMin = sleepMap.get(day) ?? 0
        return { day, s }
      })
    }
    return { cur: makeBuckets(0), prev: makeBuckets(days) }
  }, [records, days, today])

  const rangeFrom = today - (days - 1) * DAY
  const rangeTo = today + DAY
  const feedInterval = useMemo(() => avgFeedInterval(records, rangeFrom, rangeTo), [records, rangeFrom, rangeTo])
  const feedCount = useMemo(() => cur.reduce((a, d) => a + d.s.feedCount, 0), [cur])
  const sleepSplit = useMemo(() => sleepDayNightSplit(records), [records])
  const diaper = useMemo(() => diaperDistribution(records), [records])

  return (
    <div>
      <div className="page-title">统计</div>
      <div className="filter">
        {RANGES.map((r) => (
          <button key={r} className={`chip${days === r ? ' active' : ''}`} onClick={() => setDays(r)}>
            近{r}天
          </button>
        ))}
      </div>
      <TrendCard cur={cur} prev={prev} />
      <FeedIntervalCard minutes={feedInterval} feeds={feedCount} />

      {METRICS.map((m) => (
        <BarChart key={m.key} data={cur} metric={m} />
      ))}

      <SleepSplitCard day={sleepSplit.day} night={sleepSplit.night} />
      <DiaperDistCard colors={diaper.colors} textures={diaper.textures} />
    </div>
  )
}
