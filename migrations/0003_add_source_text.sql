-- 记录原文（AI 识别时用户的原始输入），方便回朔与后期语料总结
ALTER TABLE records ADD COLUMN source_text TEXT;
