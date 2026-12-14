-- Users, login sessions and saved portfolio scans (H2 by default).
CREATE TABLE IF NOT EXISTS app_user (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  mobile      VARCHAR(15)  NOT NULL UNIQUE,
  name        VARCHAR(120),
  created_at  TIMESTAMP    NOT NULL
);

-- Only a SHA-256 of each login token is stored.
CREATE TABLE IF NOT EXISTS app_session (
  token_hash  CHAR(64)     PRIMARY KEY,
  user_id     BIGINT       NOT NULL,
  created_at  TIMESTAMP    NOT NULL,
  expires_at  TIMESTAMP    NOT NULL
);

-- One row per scan. fingerprint = SHA-256 of the normalised portfolio input,
-- so the same holdings open the saved result instead of a new scan.
CREATE TABLE IF NOT EXISTS portfolio_scan (
  id           VARCHAR(36)  PRIMARY KEY,
  user_id      BIGINT       NOT NULL,
  fingerprint  CHAR(64)     NOT NULL,
  source       VARCHAR(20)  NOT NULL,
  title        VARCHAR(200),
  score        INT,
  grade        VARCHAR(40),
  portfolio_value DOUBLE,
  holdings     INT,
  lang         VARCHAR(5),
  ai_source    VARCHAR(20),
  input_json   CLOB         NOT NULL,
  result_json  CLOB         NOT NULL,
  created_at   TIMESTAMP    NOT NULL,
  opened_at    TIMESTAMP
);
CREATE INDEX IF NOT EXISTS scan_user_fp ON portfolio_scan (user_id, fingerprint);
CREATE INDEX IF NOT EXISTS scan_user_time ON portfolio_scan (user_id, created_at);
