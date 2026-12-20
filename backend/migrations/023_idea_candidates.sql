-- 搜索结果只提供线索，不生成占位笔记。实际收录状态以 ideas 中匹配的 ID 为准。
CREATE TABLE idea_candidates (
	note_id text PRIMARY KEY CHECK (note_id ~ '^[a-f0-9]{24}$'),
	title text NOT NULL,
	topic text NOT NULL,
	discovered_at timestamptz NOT NULL DEFAULT now()
);
