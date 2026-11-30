type Option<T extends string> = { value: T; label: string; color?: string }

type Props<T extends string> = {
  options: Option<T>[]
  value: T | undefined
  onChange: (v: T | undefined) => void
  /** 允许再次点击取消选择 */
  allowEmpty?: boolean
}

export default function Chips<T extends string>({ options, value, onChange, allowEmpty }: Props<T>) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          className={`chip${value === o.value ? ' active' : ''}`}
          onClick={() => onChange(allowEmpty && value === o.value ? undefined : o.value)}
        >
          {o.color && <i className="dot" style={{ background: o.color }} />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export const toOptions = <T extends string>(map: Record<T, string>, colors?: Partial<Record<T, string>>) =>
  (Object.keys(map) as T[]).map((k) => ({ value: k, label: map[k], color: colors?.[k] }))
