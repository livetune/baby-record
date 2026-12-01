import { useEffect, useMemo, useState } from 'react'
import type { BabyRecord } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import { DAY, anchorTime, sleepMinutesByDay, startOfDay, summarize, type DaySummary } from '../utils'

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

export default function Stats() {
  const { version, toast } = useApp()
  const [days, setDays] = useState(7)
  const [records, setRecords] = useState<BabyRecord[]>([])

  useEffect(() => {
    const to = startOfDay(Date.now()) + DAY
    api
      .listRecords({ from: to - (days + 1) * DAY, to }) // 多拉前一天，用于跨天睡眠配对
      .then(setRecords)
      .catch((e) => toast(e.message))
  }, [version, days, toast])

  const data = useMemo(() => {
    const today = startOfDay(Date.now())
    const sleepMap = sleepMinutesByDay(records)
    const buckets = new Map<number, BabyRecord[]>()
    for (let i = days - 1; i >= 0; i--) buckets.set(today - i * DAY, [])
    for (const r of records) buckets.get(startOfDay(anchorTime(r)))?.push(r)
    return [...buckets.entries()].map(([day, list]) => {
      const s = summarize(list)
      s.sleepMin = sleepMap.get(day) ?? 0
      return { day, s }
    })
  }, [records, days])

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
      {METRICS.map((m) => (
        <BarChart key={m.key} data={data} metric={m} />
      ))}
    </div>
  )
}
