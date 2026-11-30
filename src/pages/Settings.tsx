import { useEffect, useState } from 'react'
import type { Medicine } from '../../shared/types'
import { api } from '../api'
import { useApp } from '../context'

export default function Settings() {
  const { toast, refresh } = useApp()
  const [name, setName] = useState('')
  const [birthday, setBirthday] = useState('')
  const [email, setEmail] = useState<string | null>(null)
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [medName, setMedName] = useState('')
  const [medDose, setMedDose] = useState('')
  const [medUnit, setMedUnit] = useState('ml')

  const loadMedicines = () => api.listMedicines().then(setMedicines)

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setName(s.baby_name || '')
        setBirthday(s.baby_birthday || '')
      })
      .catch((e) => toast(e.message))
    api.me().then((r) => setEmail(r.email)).catch(() => {})
    loadMedicines().catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveBaby = async () => {
    try {
      await api.saveSettings({ baby_name: name.trim(), baby_birthday: birthday })
      toast('已保存')
      refresh()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const addMedicine = async () => {
    if (!medName.trim()) return toast('请填写药名')
    const dose = medDose ? Number(medDose) : null
    if (dose !== null && (isNaN(dose) || dose <= 0)) return toast('剂量格式不正确')
    try {
      await api.createMedicine({ name: medName.trim(), default_dose: dose, unit: medUnit })
      setMedName('')
      setMedDose('')
      await loadMedicines()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const removeMedicine = async (m: Medicine) => {
    if (!window.confirm(`删除常用药「${m.name}」？历史记录不受影响`)) return
    try {
      await api.deleteMedicine(m.id)
      await loadMedicines()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <div>
      <div className="page-title">设置</div>

      <section className="card form">
        <div className="card-title">宝宝资料</div>
        <div className="field">
          <label>昵称</label>
          <input className="input" value={name} maxLength={20} placeholder="宝宝" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>生日</label>
          <input className="input" type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={saveBaby}>
          保存
        </button>
      </section>

      <section className="card form">
        <div className="card-title">常用药</div>
        {medicines.length > 0 && (
          <ul className="med-list">
            {medicines.map((m) => (
              <li key={m.id}>
                <span>
                  💊 {m.name}
                  {m.default_dose != null && (
                    <em>
                      {m.default_dose}
                      {m.unit}
                    </em>
                  )}
                </span>
                <button className="btn-link danger" onClick={() => removeMedicine(m)}>
                  删除
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="field">
          <input className="input" value={medName} maxLength={50} placeholder="药名，如：维生素D" onChange={(e) => setMedName(e.target.value)} />
        </div>
        <div className="row">
          <input
            className="input"
            type="number"
            inputMode="decimal"
            value={medDose}
            placeholder="默认剂量（选填）"
            onChange={(e) => setMedDose(e.target.value)}
          />
          <select className="input select" value={medUnit} onChange={(e) => setMedUnit(e.target.value)}>
            {['ml', '滴', '粒', '包', '片', 'mg'].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <button className="btn-ghost" onClick={addMedicine}>
            添加
          </button>
        </div>
      </section>

      <div className="footer-info">{email ? `当前登录：${email}` : '宝宝记录 v0.1'}</div>
    </div>
  )
}
