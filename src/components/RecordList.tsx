import type { BabyRecord } from '../../shared/types'
import { TYPE_META, describe, fmtTime } from '../utils'

type Props = { records: BabyRecord[]; onSelect: (r: BabyRecord) => void }

export default function RecordList({ records, onSelect }: Props) {
  return (
    <ul className="timeline">
      {records.map((r) => {
        const meta = TYPE_META[r.type]
        return (
          <li key={r.id} className="timeline-item" onClick={() => onSelect(r)}>
            <span className="timeline-time">{fmtTime(r.occurred_at)}</span>
            <span className="timeline-icon" style={{ background: `${meta.color}22` }}>
              {meta.icon}
            </span>
            <div className="timeline-content">
              <div className="timeline-title">
                <span className="timeline-type" style={{ color: meta.color }}>
                  {meta.label}
                </span>
                <span>{describe(r)}</span>
              </div>
              {r.note && <div className="timeline-note">{r.note}</div>}
              {r.source_text && <div className="timeline-source">原文：{r.source_text}</div>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
