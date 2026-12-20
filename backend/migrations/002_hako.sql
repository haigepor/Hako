CREATE UNIQUE INDEX identity_unique ON account ("providerId", "accountId");
CREATE UNIQUE INDEX wechat_per_user ON account ("userId") WHERE "providerId"='wechat-mini';
CREATE TABLE mail_limits (
	key text PRIMARY KEY,
	hits int NOT NULL,
	until_at timestamptz NOT NULL
);
CREATE INDEX mail_limits_until ON mail_limits(until_at);
