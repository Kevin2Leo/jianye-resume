CREATE TABLE accounts (
    id CHAR(36) NOT NULL PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

-- Keep anonymous V1 records separate until the original browser explicitly imports them.
ALTER TABLE resumes RENAME TO legacy_resumes;
ALTER TABLE legacy_resumes ADD COLUMN claimed_by CHAR(36);
ALTER TABLE legacy_resumes ADD CONSTRAINT fk_legacy_claim FOREIGN KEY (claimed_by) REFERENCES accounts(id);

CREATE TABLE resumes (
    resume_id CHAR(36) NOT NULL PRIMARY KEY,
    owner_id CHAR(36) NOT NULL,
    revision BIGINT NOT NULL,
    payload LONGTEXT NOT NULL,
    saved_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_resume_owner FOREIGN KEY (owner_id) REFERENCES accounts(id)
);
CREATE INDEX idx_resume_owner_saved ON resumes (owner_id, saved_at);
