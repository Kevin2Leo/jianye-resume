CREATE TABLE resumes (
    workspace_id CHAR(36) NOT NULL,
    resume_id CHAR(36) NOT NULL,
    revision BIGINT NOT NULL,
    payload LONGTEXT NOT NULL,
    saved_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (workspace_id, resume_id)
);
