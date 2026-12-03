import { useEffect, useState } from 'react'
import type { BabyRecord, RecordType } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import RecordList from '../components/RecordList'
import AiInput from '../components/AiInput'
import { useRecordEditor } from '../components/useRecordEditor'
import { DAY, RECORD_ORDER, TYPE_META, anchorTime, describe, fmtAge, fmtAgo, fmtSleepHours, sleepMinutesByDay, sortRecordsDesc, startOfDay, summarize } from '../utils'

export default function Home() {
  const { version, toast } = useApp()
  const editor = useRecordEditor()
  const [records, setRecords] = useState<BabyRecord[]>([])
  const [latest, setLatest] = useState<BabyRecord[]>([])
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [, tick] = useState(0)

  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    const from = startOfDay(Date.now()) - DAY // 多拉前一天，用于跨天睡眠配对
    Promise.all([api.listRecords({ from, to: from + 2 * DAY }), api.latest(), api.getSettings()])
      .then(([r, l, s]) => {
        setRecords(r)
        setLatest(l)
        setSettings(s)
      })
      .catch((e) => toast(e.message))
      .finally(() => setLoading(false))
  }, [version, toast])

  const today = startOfDay(Date.now())
  const todayList = sortRecordsDesc(records.filter((r) => anchorTime(r) >= today))
  const sum = summarize(todayList)
  sum.sleepMin = sleepMinutesByDay(records).get(today) ?? 0
  const latestOf = (t: RecordType) => latest.find((r) => r.type === t)
  const name = settings.baby_name || '宝宝'
  const age = fmtAge(settings.baby_birthday || '')

  return (
    <div>
      <header className="hero">
        <div className="hero-name">
          {name}
          {age && <span className="hero-age">{age}</span>}
        </div>
        <div className="hero-summary">
          <div>
            <b>{sum.feedMl}</b>
            <span>今日奶量 ml</span>
          </div>
          <div>
            <b>{sum.feedCount}</b>
            <span>喂奶次</span>
          </div>
          <div>
            <b>{sum.pee}</b>
            <span>小便</span>
          </div>
          <div>
            <b>{sum.poop}</b>
            <span>大便</span>
          </div>
          <div>
            <b>{sum.sleepMin ? fmtSleepHours(sum.sleepMin) : 0}</b>
            <span>睡眠 h</span>
          </div>
        </div>
      </header>

      <section className="quick">
        {RECORD_ORDER.map((t) => {
          const meta = TYPE_META[t]
          const last = latestOf(t)
          return (
            <button key={t} className="quick-btn" style={{ borderColor: meta.color }} onClick={() => editor.create(t)}>
              <span className="quick-icon">{meta.icon}</span>
              <span className="quick-label">{meta.label}</span>
              <span className="quick-last">{last ? fmtAgo(last.occurred_at) : '暂无记录'}</span>
              {last && <span className="quick-desc">{describe(last)}</span>}
            </button>
          )
        })}
      </section>

      <AiInput />

      <section className="card">
        <div className="card-title">今日记录</div>
        {loading ? (
          <div className="empty">加载中…</div>
        ) : todayList.length ? (
          <RecordList records={todayList} onSelect={editor.edit} />
        ) : (
          <div className="empty">今天还没有记录，点上方按钮开始吧</div>
        )}
      </section>

      {editor.element}
    </div>
  )
}
