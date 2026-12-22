-- 幂等批次记录：AI 批量确认时携带 batch_id，防止重复提交/重试导致重复入库
CREATE TABLE IF NOT EXISTS record_batches (
  batch_id   TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
