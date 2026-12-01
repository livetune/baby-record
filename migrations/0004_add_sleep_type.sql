-- 放宽 type 约束：新增 sleep 类型（SQLite 需重建表才能改 CHECK 约束）
CREATE TABLE IF NOT EXISTS records_new (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('feed', 'diaper', 'medicine', 'sleep')),
  occurred_at INTEGER NOT NULL,          -- 发生时间（毫秒时间戳）
  data        TEXT NOT NULL DEFAULT '{}',-- 各类型专属字段（JSON）
  note        TEXT,                      -- 备注
  source_text TEXT,                      -- AI 识别原文
  created_by  TEXT,                      -- 记录人（Cloudflare Access 邮箱）
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER                    -- 软删除
);

INSERT INTO records_new (id, type, occurred_at, data, note, source_text, created_by, created_at, updated_at, deleted_at)
  SELECT id, type, occurred_at, data, note, source_text, created_by, created_at, updated_at, deleted_at
  FROM records;

DROP TABLE records;
ALTER TABLE records_new RENAME TO records;

CREATE INDEX IF NOT EXISTS idx_records_time ON records (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_records_type_time ON records (type, occurred_at DESC);
