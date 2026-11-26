use rusqlite::Connection;

const V1: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  kind           TEXT    NOT NULL DEFAULT 'note' CHECK (kind IN ('task','note')),
  title          TEXT    NOT NULL,
  body           TEXT    NOT NULL DEFAULT '',
  status         TEXT    CHECK (status IN ('todo','in_progress','waiting','done')),
  stage          TEXT,
  waiting_on     TEXT,
  location       TEXT,
  priority       INTEGER NOT NULL DEFAULT 1,
  due_on         TEXT,
  follow_up_on   TEXT,
  follow_up_note TEXT,
  notified_on    TEXT,
  pinned         INTEGER NOT NULL DEFAULT 0,
  drawing        TEXT,
  drawing_thumb  BLOB,
  completed_at   INTEGER,
  archived_at    INTEGER,
  template_id    INTEGER,
  occurrence_on  TEXT,
  sort_order     REAL    NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  CHECK ((kind = 'task' AND status IS NOT NULL) OR (kind = 'note' AND status IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_items_kind     ON items(kind, archived_at);
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status, sort_order);
CREATE INDEX IF NOT EXISTS idx_items_due      ON items(due_on);
CREATE INDEX IF NOT EXISTS idx_items_followup ON items(follow_up_on);
CREATE INDEX IF NOT EXISTS idx_items_pinned   ON items(pinned);

CREATE TABLE IF NOT EXISTS checklist_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  title      TEXT    NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  sort_order REAL    NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tags (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT
);
CREATE TABLE IF NOT EXISTS item_tags (
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
  PRIMARY KEY (item_id, tag_id)
);

CREATE TABLE IF NOT EXISTS templates (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT    NOT NULL,
  body              TEXT    NOT NULL DEFAULT '',
  repeat_kind       TEXT    NOT NULL CHECK (repeat_kind IN ('daily','weekdays','weekly','every_n_days')),
  repeat_n          INTEGER NOT NULL DEFAULT 1,
  weekday_mask      INTEGER NOT NULL DEFAULT 127,
  due_time          TEXT,
  active            INTEGER NOT NULL DEFAULT 1,
  last_generated_on TEXT,
  created_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS item_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL,
  from_value TEXT,
  to_value   TEXT,
  body       TEXT,
  at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"#;

const V2: &str = r#"
ALTER TABLE items ADD COLUMN color TEXT;
"#;

const V3: &str = r#"
ALTER TABLE items ADD COLUMN body_html TEXT;
"#;

pub fn run(conn: &Connection) -> rusqlite::Result<()> {
    let current: i64 = conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .unwrap_or(0);
    if current < 1 {
        conn.execute_batch(V1)?;
        conn.pragma_update(None, "user_version", 1)?;
        seed(conn)?;
    }
    if current < 2 {
        conn.execute_batch(V2)?;
        conn.pragma_update(None, "user_version", 2)?;
    }
    if current < 3 {
        conn.execute_batch(V3)?;
        conn.pragma_update(None, "user_version", 3)?;
    }
    Ok(())
}

fn seed(conn: &Connection) -> rusqlite::Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM items", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }
    let now = chrono::Utc::now().timestamp_millis();
    let samples = [
        ("note", "Labels to look up", "OpenCode\nToken Router · OpenRouter\nfreebuff", None::<&str>),
        ("task", "Apply for annual leave", "Forms submitted, waiting on manager approval.", Some("todo")),
        ("task", "Clothes at laundry", "Sparkle Laundry, ready Friday.", Some("waiting")),
    ];
    for (kind, title, body, status) in samples {
        conn.execute(
            "INSERT INTO items (kind, title, body, status, priority, sort_order, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, 1, 0, ?5, ?5)",
            rusqlite::params![kind, title, body, status, now],
        )?;
    }
    // checklist on the first note? add a checklist to the laundry task instead
    let laundry_id: i64 = conn.query_row(
        "SELECT id FROM items WHERE title = 'Clothes at laundry'",
        [],
        |r| r.get(0),
    )?;
    for (t, done) in [("Drop off bag", 1i64), ("Pick up Friday", 0)] {
        conn.execute(
            "INSERT INTO checklist_items (item_id, title, done, sort_order) VALUES (?1, ?2, ?3, 0)",
            rusqlite::params![laundry_id, t, done],
        )?;
    }
    Ok(())
}