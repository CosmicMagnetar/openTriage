-- Private notes on your own pull requests, and corrections to how review comments were sorted.
CREATE TABLE IF NOT EXISTS learning_notes (
    user_id TEXT NOT NULL,
    repo TEXT NOT NULL,
    number INTEGER NOT NULL,
    learned TEXT NOT NULL DEFAULT '',
    different TEXT NOT NULL DEFAULT '',
    themes TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, repo, number)
);
