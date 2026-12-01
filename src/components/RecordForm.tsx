import { useEffect, useState } from 'react'
import type { BabyRecord, DiaperData, Medicine, RecordInput, RecordType } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'
import {
  DIAPER_COLOR,
  DIAPER_COLOR_HEX,
  DIAPER_KIND,
  DIAPER_SIZE,
  DIAPER_TEXTURE,
  fromLocalInput,
  toLocalInput,
} from '../utils'
import Chips, { toOptions } from './Chips'

const QUICK_ML = [60, 90, 120, 150, 180]
const UNITS = ['ml', '滴', '粒', '包', '片', 'mg']
const LAST_FEED_KEY = 'last_feed_ml'

type Props = {
  type: RecordType
  record?: BabyRecord
  /** 草稿模式：用于修改 AI 识别结果，不直接保存到服务器 */
  draft?: RecordInput
  onDraftChange?: (r: RecordInput) => void
  onDone: () => void
}

export default function RecordForm({ type, record, draft, onDraftChange, onDone }: Props) {
  const { toast, refresh } = useApp()
  const editing = !!record
  const source = record ?? draft
  const init = source?.data as Record<string, unknown> | undefined

  const [time, setTime] = useState(toLocalInput(source?.occurred_at ?? Date.now()))
  const [note, setNote] = useState(source?.note ?? '')
  const [saving, setSaving] = useState(false)

  // feed
  const [ml, setMl] = useState<number>(
    (init?.amount_ml as number) ?? (Number(localStorage.getItem(LAST_FEED_KEY)) || 90),
  )
  // diaper
  const [kind, setKind] = useState<DiaperData['kind'] | undefined>((init?.kind as DiaperData['kind']) ?? 'pee')
  const [color, setColor] = useState(init?.color as DiaperData['color'])
  const [texture, setTexture] = useState(init?.texture as DiaperData['texture'])
  const [size, setSize] = useState(init?.size as DiaperData['size'])
  // medicine
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [medName, setMedName] = useState((init?.name as string) ?? '')
  const [dose, setDose] = useState(init?.dose !== undefined ? String(init.dose) : '')
  const [unit, setUnit] = useState((init?.unit as string) ?? 'ml')
  // sleep
  const [sleepKind, setSleepKind] = useState<'asleep' | 'awake'>((init?.kind as 'asleep' | 'awake') ?? 'asleep')
  const [endAt, setEndAt] = useState((init?.end_at as number) ? toLocalInput(init?.end_at as number) : '')

  useEffect(() => {
    if (type !== 'medicine') return
    api
      .listMedicines()
      .then((list) => {
        setMedicines(list)
        if (!editing && list.length === 1) pickMedicine(list[0])
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type])

  const pickMedicine = (m: Medicine) => {
    setMedName(m.name)
    setDose(m.default_dose != null ? String(m.default_dose) : '')
    if (m.unit) setUnit(m.unit)
  }

  const build = (): RecordInput | string => {
    const occurred_at = fromLocalInput(time)
    if (!occurred_at || isNaN(occurred_at)) return '请选择时间'
    if (occurred_at > Date.now() + 5 * 60 * 1000) return '时间不能晚于现在'
    const base = { occurred_at, note: note.trim() || null }
    if (type === 'feed') {
      if (!ml || ml < 1 || ml > 500) return '奶量需在 1-500 ml 之间'
      return { type, data: { amount_ml: Math.round(ml) }, ...base }
    }
    if (type === 'diaper') {
      if (!kind) return '请选择类型'
      const data: DiaperData = { kind }
      if (kind !== 'pee') Object.assign(data, { color, texture, size })
      return { type, data, ...base }
    }
    if (type === 'sleep') {
      if (sleepKind === 'awake') return { type, data: { kind: 'awake' }, ...base }
      let end_at: number | undefined
      if (endAt) {
        const v = fromLocalInput(endAt)
        if (!v || isNaN(v)) return '请选择正确的醒来时间'
        if (v <= occurred_at) return '醒来时间需晚于入睡时间'
        end_at = v
      }
      return { type, data: { kind: 'asleep', end_at }, ...base }
    }
    if (!medName.trim()) return '请填写药名'
    const d = dose ? Number(dose) : undefined
    if (d !== undefined && (isNaN(d) || d <= 0)) return '剂量格式不正确'
    return { type, data: { name: medName.trim(), dose: d, unit: d ? unit : undefined }, ...base }
  }

  const submit = async () => {
    const input = build()
    if (typeof input === 'string') return toast(input)
    if (onDraftChange) {
      onDraftChange(input)
      onDone()
      return
    }
    setSaving(true)
    try {
      if (editing) await api.updateRecord(record!.id, input)
      else await api.createRecord(input)
      if (input.type === 'feed') localStorage.setItem(LAST_FEED_KEY, String(input.data.amount_ml))
      toast(editing ? '已更新' : '已记录')
      refresh()
      onDone()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!record) return
    try {
      await api.deleteRecord(record.id)
      refresh()
      onDone()
      toast('已删除', {
        label: '撤销',
        onClick: async () => {
          await api.restoreRecord(record.id)
          refresh()
        },
      })
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <div className="form">
      {type === 'feed' && (
        <div className="field">
          <label>奶量</label>
          <div className="stepper">
            <button type="button" onClick={() => setMl((v) => Math.max(10, v - 10))}>
              −
            </button>
            <div className="stepper-value">
              <input
                type="number"
                inputMode="numeric"
                value={ml || ''}
                onChange={(e) => setMl(Number(e.target.value))}
              />
              <span>ml</span>
            </div>
            <button type="button" onClick={() => setMl((v) => Math.min(500, v + 10))}>
              +
            </button>
          </div>
          <div className="chips">
            {QUICK_ML.map((v) => (
              <button type="button" key={v} className={`chip${ml === v ? ' active' : ''}`} onClick={() => setMl(v)}>
                {v}
              </button>
            ))}
          </div>
        </div>
      )}

      {type === 'diaper' && (
        <>
          <div className="field">
            <label>类型</label>
            <Chips options={toOptions(DIAPER_KIND)} value={kind} onChange={setKind} />
          </div>
          {kind !== 'pee' && (
            <>
              <div className="field">
                <label>颜色</label>
                <Chips options={toOptions(DIAPER_COLOR, DIAPER_COLOR_HEX)} value={color} onChange={setColor} allowEmpty />
              </div>
              <div className="field">
                <label>性状</label>
                <Chips options={toOptions(DIAPER_TEXTURE)} value={texture} onChange={setTexture} allowEmpty />
              </div>
              <div className="field">
                <label>量</label>
                <Chips options={toOptions(DIAPER_SIZE)} value={size} onChange={setSize} allowEmpty />
              </div>
            </>
          )}
        </>
      )}

      {type === 'medicine' && (
        <>
          {medicines.length > 0 && (
            <div className="field">
              <label>常用药</label>
              <div className="chips">
                {medicines.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    className={`chip${medName === m.name ? ' active' : ''}`}
                    onClick={() => pickMedicine(m)}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="field">
            <label>药名</label>
            <input className="input" value={medName} maxLength={50} placeholder="如：维生素D" onChange={(e) => setMedName(e.target.value)} />
          </div>
          <div className="field">
            <label>剂量</label>
            <div className="row">
              <input
                className="input"
                type="number"
                inputMode="decimal"
                value={dose}
                placeholder="可选"
                onChange={(e) => setDose(e.target.value)}
              />
              <select className="input select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                {UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
        </>
      )}

      {type === 'sleep' && (
        <div className="field">
          <label>状态</label>
          <div className="chips">
            <button type="button" className={`chip${sleepKind === 'asleep' ? ' active' : ''}`} onClick={() => setSleepKind('asleep')}>
              入睡
            </button>
            <button type="button" className={`chip${sleepKind === 'awake' ? ' active' : ''}`} onClick={() => setSleepKind('awake')}>
              醒来
            </button>
          </div>
        </div>
      )}

      <div className="field">
        <label>{type === 'sleep' ? (sleepKind === 'asleep' ? '入睡时间' : '醒来时间') : '时间'}</label>
        <div className="row">
          <input className="input" type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} />
          <button type="button" className="btn-ghost" onClick={() => setTime(toLocalInput(Date.now()))}>
            现在
          </button>
        </div>
      </div>

      {type === 'sleep' && sleepKind === 'asleep' && (
        <div className="field">
          <label>醒来时间（可选，留空表示还没醒）</label>
          <div className="row">
            <input className="input" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
            <button type="button" className="btn-ghost" onClick={() => setEndAt(toLocalInput(Date.now()))}>
              现在
            </button>
            <button type="button" className="btn-ghost" onClick={() => setEndAt('')}>
              清空
            </button>
          </div>
        </div>
      )}

      <div className="field">
        <label>备注</label>
        <textarea
          className="input textarea"
          value={note}
          maxLength={500}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className="form-actions">
        {editing && (
          <button type="button" className="btn btn-danger" onClick={remove}>
            删除
          </button>
        )}
        <button type="button" className="btn btn-primary" disabled={saving} onClick={submit}>
          {saving ? '保存中…' : onDraftChange ? '确定' : editing ? '保存修改' : '保存'}
        </button>
      </div>
    </div>
  )
}
