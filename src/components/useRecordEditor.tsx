import { useState } from 'react'
import type { BabyRecord, RecordType } from '../../shared/types'
import { TYPE_META } from '../utils'
import RecordForm from './RecordForm'
import Sheet from './Sheet'

/** 管理"新增 / 编辑记录"弹层的 hook */
export function useRecordEditor() {
  const [state, setState] = useState<{ type: RecordType; record?: BabyRecord } | null>(null)

  const element = (
    <Sheet
      open={!!state}
      title={state ? `${state.record ? '编辑' : '记录'}${TYPE_META[state.type].label}` : ''}
      onClose={() => setState(null)}
    >
      {state && (
        <RecordForm
          key={state.record?.id ?? state.type}
          type={state.type}
          record={state.record}
          onDone={() => setState(null)}
        />
      )}
    </Sheet>
  )

  return {
    create: (type: RecordType) => setState({ type }),
    edit: (record: BabyRecord) => setState({ type: record.type, record }),
    element,
  }
}
