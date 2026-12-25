-- 只记录认证成功的登录，时间采用 Unix 毫秒时间戳，避免数据库和浏览器的时区差异。
CREATE TABLE login_records (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    account_id CHAR(36) NOT NULL,
    login_time BIGINT NOT NULL,
    ip VARCHAR(64) NOT NULL,
    device VARCHAR(100) NOT NULL,
    CONSTRAINT fk_login_records_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
);

CREATE INDEX idx_login_records_account_id ON login_records (account_id, id);
