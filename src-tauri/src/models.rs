use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub body_html: Option<String>,
    pub status: Option<String>,
    pub stage: Option<String>,
    pub waiting_on: Option<String>,
    pub location: Option<String>,
    pub priority: i64,
    pub due_on: Option<String>,
    pub follow_up_on: Option<String>,
    pub follow_up_note: Option<String>,
    pub notified_on: Option<String>,
    pub pinned: bool,
    pub drawing: Option<String>,
    pub drawing_thumb: Option<String>, // base64 webp, populated on demand
    pub color: Option<String>,
    pub checklist_count: i64,
    pub completed_at: Option<i64>,
    pub archived_at: Option<i64>,
    pub template_id: Option<i64>,
    pub occurrence_on: Option<String>,
    pub sort_order: f64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NewItem {
    pub kind: Option<String>,
    pub title: String,
    pub body: Option<String>,
    pub body_html: Option<String>,
    pub status: Option<String>,
    pub stage: Option<String>,
    pub waiting_on: Option<String>,
    pub location: Option<String>,
    pub priority: Option<i64>,
    pub due_on: Option<String>,
    pub follow_up_on: Option<String>,
    pub follow_up_note: Option<String>,
    pub pinned: Option<bool>,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ItemPatch {
    pub title: Option<String>,
    pub body: Option<String>,
    pub body_html: Option<String>,
    pub kind: Option<String>,
    pub status: Option<String>,
    pub stage: Option<Option<String>>,
    pub waiting_on: Option<Option<String>>,
    pub location: Option<Option<String>>,
    pub priority: Option<i64>,
    pub due_on: Option<Option<String>>,
    pub follow_up_on: Option<Option<String>>,
    pub follow_up_note: Option<Option<String>>,
    pub pinned: Option<bool>,
    pub archived: Option<bool>,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ItemFilter {
    pub view: Option<String>,
    pub kind: Option<String>,
    pub status: Option<String>,
    pub search: Option<String>,
    pub tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistItem {
    pub id: i64,
    pub item_id: i64,
    pub title: String,
    pub done: bool,
    pub sort_order: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: i64,
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemEvent {
    pub id: i64,
    pub item_id: i64,
    pub kind: String,
    pub from_value: Option<String>,
    pub to_value: Option<String>,
    pub body: Option<String>,
    pub at: i64,
}

#[derive(Debug, Serialize)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        AppError {
            code: "db".into(),
            message: e.to_string(),
        }
    }
}

impl From<String> for AppError {
    fn from(s: String) -> Self {
        AppError {
            code: "internal".into(),
            message: s,
        }
    }
}