use rusqlite::Connection;
use std::sync::Mutex;
use tauri::Manager;

pub mod migrations;

pub struct Db(pub Mutex<Connection>);

pub fn init_db(app: &tauri::AppHandle) -> Result<Db, String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let db_path = path.join("data.db");
    let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
    conn
        .execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    migrations::run(&conn).map_err(|e| e.to_string())?;
    Ok(Db(Mutex::new(conn)))
}