import { z } from 'zod'

export const RECORD_TYPES = ['feed', 'diaper', 'medicine', 'sleep'] as const
export type RecordType = (typeof RECORD_TYPES)[number]

export const feedDataSchema = z.object({
  amount_ml: z.number().int().min(1).max(500),
})

export const diaperDataSchema = z.object({
  kind: z.enum(['pee', 'poop']),
  color: z.enum(['golden', 'yellow', 'yellowgreen', 'green', 'other']).optional(),
  texture: z.enum(['watery', 'paste', 'formed', 'hard']).optional(),
  size: z.enum(['small', 'medium', 'large']).optional(),
})

export const medicineDataSchema = z.object({
  name: z.string().trim().min(1).max(50),
  dose: z.number().positive().max(10000).optional(),
  unit: z.string().trim().max(10).optional(),
})

export const sleepDataSchema = z.object({
  kind: z.enum(['asleep', 'awake']),
  end_at: z.number().int().positive().optional(),
})

const base = {
  occurred_at: z.number().int().positive(),
  note: z.string().max(500).optional().nullable(),
  source_text: z.string().max(1000).optional().nullable(),
}

export const recordInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('feed'), data: feedDataSchema, ...base }),
  z.object({ type: z.literal('diaper'), data: diaperDataSchema, ...base }),
  z.object({ type: z.literal('medicine'), data: medicineDataSchema, ...base }),
  z.object({ type: z.literal('sleep'), data: sleepDataSchema, ...base }),
])

export const medicineInputSchema = z.object({
  name: z.string().trim().min(1).max(50),
  default_dose: z.number().positive().max(10000).optional().nullable(),
  unit: z.string().trim().max(10).optional().nullable(),
})

export const settingsSchema = z.object({
  baby_name: z.string().trim().max(20).optional(),
  baby_birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
})

export type FeedData = z.infer<typeof feedDataSchema>
export type DiaperData = z.infer<typeof diaperDataSchema>
export type MedicineData = z.infer<typeof medicineDataSchema>
export type SleepData = z.infer<typeof sleepDataSchema>
export type RecordInput = z.infer<typeof recordInputSchema>
export type MedicineInput = z.infer<typeof medicineInputSchema>
export type Settings = z.infer<typeof settingsSchema>

export type BabyRecord = RecordInput & {
  id: string
  created_by: string | null
  created_at: number
  updated_at: number
}

export type Medicine = {
  id: string
  name: string
  default_dose: number | null
  unit: string | null
  created_at: number
}
