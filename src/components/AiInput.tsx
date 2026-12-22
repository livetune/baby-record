import { useRef, useState } from 'react'
import type { RecordInput } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import { TYPE_META, describe, fmtDateLabel, fmtTime, startOfDay } from '../utils'
import RecordForm from './RecordForm'
import Sheet from './Sheet'

const EXAMPLES = ['刚喝了120奶', '9点多拉了黄绿色的，有点稀', '吃了D3和AD']

type Draft = RecordInput & { key: number }

const fmtWhen = (ts: number) =>
  startOfDay(ts) === startOfDay(Date.now()) ? fmtTime(ts) : `${fmtDateLabel(ts).split(' · ').pop()} ${fmtTime(ts)}`

export default function AiInput() {
  const { toast, refresh } = useApp()
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [question, setQuestion] = useState<string | null>(null)
  const [editing, setEditing] = useState<Draft | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const batchIdRef = useRef<string>()

  const parse = async (input = text) => {
    const t = input.trim()
    if (!t || loading) return
    setLoading(true)
    setQuestion(null)
    try {
      const res = await api.aiParse(t)
      const now = Date.now()
      setDrafts((prev) => [...prev, ...res.records.map((r, i) => ({ ...r, key: now + i }))])
      setQuestion(res.question)
      if (res.records.length) {
        setText('')
        // 等草稿渲染出来后滚动到预览区，方便用户核对
        window.setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50)
      }
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const removeDraft = (key: number) => setDrafts((d) => d.filter((x) => x.key !== key))

  /** 预览卡片上快速前后调整时间（分钟） */
  const nudgeTime = (key: number, deltaMin: number) => {
    setDrafts((ds) =>
      ds.map((x) => {
        if (x.key !== key) return x
        const occurred_at = Math.min(Date.now(), x.occurred_at + deltaMin * 60_000)
        return { ...x, occurred_at }
      }),
    )
  }

  const saveAll = async () => {
    if (!drafts.length || saving) return
    setSaving(true)
    try {
      const inputs = drafts.map((d) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { key, ...input } = d
        return input as RecordInput
      })
      // 复用同一个幂等键：失败重试不会重复入库，成功后清空
      if (!batchIdRef.current) batchIdRef.current = crypto.randomUUID()
      await api.createRecordsBatch(inputs, batchIdRef.current)
      batchIdRef.current = undefined
      const count = drafts.length
      setDrafts([])
      setQuestion(null)
      refresh()
      toast(`已记录 ${count} 条`)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const summary = (['feed', 'diaper', 'medicine', 'sleep'] as const)
    .map((t) => {
      const n = drafts.filter((d) => d.type === t).length
      return n ? `${TYPE_META[t].label}${n}` : ''
    })
    .filter(Boolean)
    .join(' · ')

  return (
    <section className="card ai">
      <div className="ai-input">
        <textarea
          className="input textarea"
          rows={2}
          value={text}
          maxLength={300}
          placeholder="说一句话来记录，比如：刚喝了120奶"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              parse()
            }
          }}
        />
        <button className="btn-ai" disabled={!text.trim() || loading} onClick={() => parse()}>
          {loading ? '识别中…' : '识别'}
        </button>
      </div>

      {!drafts.length && !question && !text && (
        <div className="chips ai-examples">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="chip" onClick={() => setText(ex)}>
              {ex}
            </button>
          ))}
        </div>
      )}

      {question && <div className="ai-question">🤔 {question}</div>}

      {drafts.length > 0 && (
        <>
          <div className="ai-summary">
            识别到 <b>{drafts.length}</b> 条{summary ? `：${summary}` : ''}
          </div>
          <ul className="ai-drafts" ref={listRef}>
            {drafts.map((d) => {
              const meta = TYPE_META[d.type]
              return (
                <li key={d.key} className="ai-draft">
                  <button className="ai-draft-main" onClick={() => setEditing(d)}>
                    <span className="timeline-icon" style={{ background: `${meta.color}22` }}>
                      {meta.icon}
                    </span>
                    <span className="ai-draft-text">
                      <span>
                        <b style={{ color: meta.color }}>{meta.label}</b> {describe(d)}
                      </span>
                      <span className="ai-draft-sub">
                        {fmtWhen(d.occurred_at)}
                        {d.note ? ` · ${d.note}` : ''}
                      </span>
                      {d.source_text && <span className="ai-draft-source">原文：{d.source_text}</span>}
                    </span>
                  </button>
                  <div className="ai-draft-actions">
                    <button className="ai-nudge" aria-label="提前10分钟" onClick={() => nudgeTime(d.key, -10)}>
                      −10′
                    </button>
                    <button className="ai-nudge" aria-label="推后10分钟" onClick={() => nudgeTime(d.key, 10)}>
                      +10′
                    </button>
                    <button className="ai-draft-del" aria-label="移除" onClick={() => removeDraft(d.key)}>
                      ✕
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="form-actions">
            <button
              className="btn btn-danger"
              onClick={() => {
                setDrafts([])
                setQuestion(null)
              }}
            >
              清空
            </button>
            <button className="btn btn-primary" disabled={saving} onClick={saveAll}>
              {saving ? '保存中…' : `确认保存 ${drafts.length} 条`}
            </button>
          </div>
          <div className="ai-tip">点击卡片可以修改；AI 可能会识别错误，请核对后再保存</div>
        </>
      )}

      <Sheet open={!!editing} title={editing ? `修改${TYPE_META[editing.type].label}` : ''} onClose={() => setEditing(null)}>
        {editing && (
          <RecordForm
            key={editing.key}
            type={editing.type}
            draft={editing}
            onDraftChange={(r) => setDrafts((ds) => ds.map((x) => (x.key === editing.key ? { ...r, key: x.key } : x)))}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </section>
  )
}
