-- 预置常用药：D3、AD、DHA（可在「设置」页删除或继续添加）
INSERT OR IGNORE INTO medicines (id, name, default_dose, unit, created_at) VALUES
  ('preset-d3',  'D3',  NULL, NULL, 1),
  ('preset-ad',  'AD',  NULL, NULL, 2),
  ('preset-dha', 'DHA', NULL, NULL, 3);
