use crate::db::Db;
use crate::models::AppError;
use chrono::{Datelike, Local};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Template {
    pub id: i64,
    pub title: String,
    pub body: String,
    pub repeat_kind: String,
    pub repeat_n: i64,
    pub weekday_mask: i64,
    pub due_time: Option<String>,
    pub active: bool,
    pub last_generated_on: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTemplate {
    pub id: Option<i64>,
    pub title: String,
    pub body: Option<String>,
    pub repeat_kind: String,
    pub repeat_n: Option<i64>,
    pub weekday_mask: Option<i64>,
    pub due_time: Option<String>,
    pub active: Option<bool>,
}

fn today_str() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn weekday_bit() -> i64 {
    let w = Local::now().weekday().num_days_from_monday() as i64;
    1 << w
}

fn should_generate(t: &Template, today: &str) -> bool {
    if !t.active {
        return false;
    }
    match t.repeat_kind.as_str() {
        "daily" => true,
        "weekdays" => {
            let bit = weekday_bit();
            (t.weekday_mask & bit) != 0 && (t.weekday_mask & 0b11111) != 0
        }
        "weekly" => (t.weekday_mask & weekday_bit()) != 0,
        "every_n_days" => {
            if let Some(last) = &t.last_generated_on {
                let d0 = chrono::NaiveDate::parse_from_str(last, "%Y-%m-%d").ok();
                let d1 = chrono::NaiveDate::parse_from_str(today, "%Y-%m-%d").ok();
                match (d0, d1) {
                    (Some(a), Some(b)) => (b - a).num_days() >= t.repeat_n,
                    _ => true,
                }
            } else {
                true
            }
        }
        _ => true,
    }
}

#[tauri::command]
pub fn list_templates(db: State<'_, Db>) -> Result<Vec<Template>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare(
        "SELECT id, title, body, repeat_kind, repeat_n, weekday_mask, due_time, active, last_generated_on, created_at \
         FROM templates ORDER BY title COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Template {
            id: r.get(0)?,
            title: r.get(1)?,
            body: r.get(2)?,
            repeat_kind: r.get(3)?,
            repeat_n: r.get(4)?,
            weekday_mask: r.get(5)?,
            due_time: r.get(6)?,
            active: r.get::<_, i64>(7)? != 0,
            last_generated_on: r.get(8)?,
            created_at: r.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

#[tauri::command]
pub fn upsert_template(db: State<'_, Db>, input: NewTemplate) -> Result<Template, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let now = chrono::Utc::now().timestamp_millis();
    let body = input.body.unwrap_or_default();
    let repeat_n = input.repeat_n.unwrap_or(1).max(1);
    let weekday_mask = input.weekday_mask.unwrap_or(127);
    let active = input.active.unwrap_or(true);
    if let Some(id) = input.id {
        conn.execute(
            "UPDATE templates SET title=?1, body=?2, repeat_kind=?3, repeat_n=?4, weekday_mask=?5, \
             due_time=?6, active=?7 WHERE id=?8",
            params![input.title, body, input.repeat_kind, repeat_n, weekday_mask, input.due_time, if active {1} else {0}, id],
        )?;
        let t = conn.query_row(
            "SELECT id, title, body, repeat_kind, repeat_n, weekday_mask, due_time, active, last_generated_on, created_at FROM templates WHERE id=?1",
            params![id],
            |r| Ok(Template {
                id: r.get(0)?, title: r.get(1)?, body: r.get(2)?, repeat_kind: r.get(3)?,
                repeat_n: r.get(4)?, weekday_mask: r.get(5)?, due_time: r.get(6)?,
                active: r.get::<_, i64>(7)? != 0, last_generated_on: r.get(8)?, created_at: r.get(9)?,
            }),
        )?;
        Ok(t)
    } else {
        conn.execute(
            "INSERT INTO templates (title, body, repeat_kind, repeat_n, weekday_mask, due_time, active, created_at) \
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![input.title, body, input.repeat_kind, repeat_n, weekday_mask, input.due_time, if active {1} else {0}, now],
        )?;
        let id = conn.last_insert_rowid();
        Ok(Template {
            id,
            title: input.title,
            body,
            repeat_kind: input.repeat_kind,
            repeat_n,
            weekday_mask,
            due_time: input.due_time,
            active,
            last_generated_on: None,
            created_at: now,
        })
    }
}

#[tauri::command]
pub fn set_template_active(db: State<'_, Db>, id: i64, active: bool) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    conn.execute("UPDATE templates SET active=?1 WHERE id=?2", params![if active {1} else {0}, id])?;
    Ok(())
}

#[tauri::command]
pub fn delete_template(db: State<'_, Db>, id: i64) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    conn.execute("DELETE FROM templates WHERE id=?1", params![id])?;
    Ok(())
}

pub fn generate(db: &Db) -> Result<i64, AppError> {
    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    let today = today_str();
    let templates: Vec<Template> = {
        let mut stmt = conn.prepare("SELECT id, title, body, repeat_kind, repeat_n, weekday_mask, due_time, active, last_generated_on, created_at FROM templates WHERE active=1")?;
        let rows = stmt.query_map([], |r| Ok(Template {
            id: r.get(0)?, title: r.get(1)?, body: r.get(2)?, repeat_kind: r.get(3)?,
            repeat_n: r.get(4)?, weekday_mask: r.get(5)?, due_time: r.get(6)?,
            active: r.get::<_, i64>(7)? != 0, last_generated_on: r.get(8)?, created_at: r.get(9)?,
        }))?;
        let mut v = Vec::new();
        for r in rows { v.push(r?); }
        v
    };

    let mut changed = 0i64;
    for t in templates {
        if !should_generate(&t, &today) {
            continue;
        }
        // latest instance
        let latest: Option<(i64, String, String)> = conn
            .query_row(
                "SELECT id, occurrence_on, status FROM items WHERE template_id=?1 ORDER BY occurrence_on DESC LIMIT 1",
                params![t.id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, Option<String>>(2)?.unwrap_or_default())),
            )
            .ok();

        match latest {
            None => {
                conn.execute(
                    "INSERT INTO items (kind, title, body, status, due_on, template_id, occurrence_on, priority, sort_order, created_at, updated_at) \
                     VALUES ('task', ?1, ?2, 'todo', ?3, ?4, ?5, 1, 0, ?6, ?6)",
                    params![t.title, t.body, t.due_time, t.id, today, chrono::Utc::now().timestamp_millis()],
                )?;
                changed += 1;
            }
            Some((id, occ, status)) if occ == today => {
                // already exists; nothing
                let _ = (id, status);
            }
            Some((id, _occ, status)) if status != "done" => {
                // roll into today
                conn.execute(
                    "UPDATE items SET occurrence_on=?1, updated_at=?2 WHERE id=?3",
                    params![today, chrono::Utc::now().timestamp_millis(), id],
                )?;
                conn.execute(
                    "INSERT INTO item_events (item_id, kind, from_value, to_value, at) VALUES (?1, 'rolled', ?2, ?3, ?4)",
                    params![id, _occ, today, chrono::Utc::now().timestamp_millis()],
                )?;
                changed += 1;
            }
            Some(_) => {
                conn.execute(
                    "INSERT INTO items (kind, title, body, status, due_on, template_id, occurrence_on, priority, sort_order, created_at, updated_at) \
                     VALUES ('task', ?1, ?2, 'todo', ?3, ?4, ?5, 1, 0, ?6, ?6)",
                    params![t.title, t.body, t.due_time, t.id, today, chrono::Utc::now().timestamp_millis()],
                )?;
                changed += 1;
            }
        }
        conn.execute(
            "UPDATE templates SET last_generated_on=?1 WHERE id=?2",
            params![today, t.id],
        )?;
    }
    Ok(changed)
}

#[tauri::command]
pub fn generate_recurring(db: State<'_, Db>) -> Result<i64, AppError> {
    generate(db.inner())
}