-- 记录表：喂奶(feed) / 大小便(diaper) / 吃药(medicine)
CREATE TABLE IF NOT EXISTS records (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('feed', 'diaper', 'medicine')),
  occurred_at INTEGER NOT NULL,          -- 发生时间（毫秒时间戳）
  data        TEXT NOT NULL DEFAULT '{}',-- 各类型专属字段（JSON）
  note        TEXT,                      -- 备注
  created_by  TEXT,                      -- 记录人（Cloudflare Access 邮箱）
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER                    -- 软删除
);
CREATE INDEX IF NOT EXISTS idx_records_time ON records (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_records_type_time ON records (type, occurred_at DESC);

-- 常用药
CREATE TABLE IF NOT EXISTS medicines (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  default_dose REAL,
  unit         TEXT,
  created_at   INTEGER NOT NULL
);

-- 键值设置（宝宝资料等）
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
