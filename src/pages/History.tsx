import { useEffect, useMemo, useState } from 'react'
import type { BabyRecord, RecordType } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import RecordList from '../components/RecordList'
import { useRecordEditor } from '../components/useRecordEditor'
import { DAY, RECORD_ORDER, TYPE_META, anchorTime, fmtDateLabel, fmtSleepHours, sleepMinutesByDay, startOfDay, summarize } from '../utils'

const RANGE_DAYS = 7

export default function History() {
  const { version, toast } = useApp()
  const editor = useRecordEditor()
  const [type, setType] = useState<RecordType | undefined>()
  const [days, setDays] = useState(RANGE_DAYS)
  const [records, setRecords] = useState<BabyRecord[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    const to = startOfDay(Date.now()) + DAY
    api
      .listRecords({ from: to - (days + 1) * DAY, to, type }) // 多拉前一天，用于跨天睡眠配对
      .then(setRecords)
      .catch((e) => toast(e.message))
      .finally(() => setLoading(false))
  }, [version, type, days, toast])

  const sleepMap = useMemo(() => sleepMinutesByDay(records), [records])

  const groups = useMemo(() => {
    const from = startOfDay(Date.now()) + DAY - days * DAY // 展示范围起点，多拉的一天仅用于配对
    const map = new Map<number, BabyRecord[]>()
    for (const r of records) {
      const t = anchorTime(r)
      if (t < from) continue
      const d = startOfDay(t)
      if (!map.has(d)) map.set(d, [])
      map.get(d)!.push(r)
    }
    return [...map.entries()]
  }, [records, days])

  return (
    <div>
      <div className="page-title">历史记录</div>
      <div className="filter">
        <button className={`chip${!type ? ' active' : ''}`} onClick={() => setType(undefined)}>
          全部
        </button>
        {RECORD_ORDER.map((t) => (
          <button key={t} className={`chip${type === t ? ' active' : ''}`} onClick={() => setType(t)}>
            {TYPE_META[t].icon} {TYPE_META[t].label}
          </button>
        ))}
      </div>

      {loading && !records.length ? (
        <div className="empty">加载中…</div>
      ) : !groups.length ? (
        <div className="empty">最近 {days} 天没有记录</div>
      ) : (
        groups.map(([day, list]) => {
          const s = summarize(list)
          const sleepMin = sleepMap.get(day) ?? 0
          return (
            <section className="card" key={day}>
              <div className="card-title">
                <span>{fmtDateLabel(day)}</span>
                <span className="card-sub">
                  🍼{s.feedMl}ml/{s.feedCount}次 · 💧{s.pee} · 💩{s.poop}
                  {s.medicine ? ` · 💊${s.medicine}` : ''}
                  {sleepMin ? ` · 😴${fmtSleepHours(sleepMin)}h` : ''}
                </span>
              </div>
              <RecordList records={list} onSelect={editor.edit} />
            </section>
          )
        })
      )}

      {!loading && (
        <button className="btn-more" onClick={() => setDays((d) => d + RANGE_DAYS)}>
          加载更早的记录
        </button>
      )}

      {editor.element}
    </div>
  )
}
