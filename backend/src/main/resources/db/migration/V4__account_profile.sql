-- 旧账号不预填昵称或头像，保留原有登录信息和简历归属。
-- 接口限制 24 个 Unicode 码点，为按 UTF-16 计长的数据库预留双倍长度。
ALTER TABLE accounts ADD COLUMN nickname VARCHAR(48) NULL;
ALTER TABLE accounts ADD COLUMN avatar MEDIUMBLOB NULL;
