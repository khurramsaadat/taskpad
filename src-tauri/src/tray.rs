use std::sync::Mutex as StdMutex;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{TrayIcon, TrayIconBuilder},
    AppHandle, Manager,
};
use crate::db::Db;

static TRAY: StdMutex<Option<TrayIcon>> = StdMutex::new(None);

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Open Taskpad", true, None::<&str>)?;
    let quick = MenuItem::with_id(app, "quick", "Quick add (Ctrl+Alt+N)", true, None::<&str>)?;
    let counts = MenuItem::with_id(app, "counts", "0 due · 0 follow-ups", false, None::<&str>)?;
    let data = MenuItem::with_id(app, "data", "Open data folder", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &quick, &counts, &sep, &data, &quit])?;

    let tray = TrayIconBuilder::new()
        .icon(app.default_window_icon().cloned().unwrap())
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            "quick" => {
                crate::quick_capture::toggle(app);
            }
            "data" => {
                if let Ok(dir) = app.path().app_data_dir() {
                    let _ = tauri_plugin_opener::open_path(dir, None::<&str>);
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    if let Ok(mut g) = TRAY.lock() {
        *g = Some(tray);
    }
    Ok(())
}

pub fn refresh_counts(app: &AppHandle) {
    if let Some(db) = app.try_state::<Db>() {
        let conn = db.0.lock().unwrap();
        let due: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM items WHERE archived_at IS NULL AND completed_at IS NULL AND due_on IS NOT NULL AND due_on <= date('now','localtime')",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let follow: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM items WHERE archived_at IS NULL AND completed_at IS NULL AND follow_up_on IS NOT NULL AND follow_up_on <= date('now','localtime')",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let label = format!("{} due · {} follow-ups", due, follow);
        drop(conn);
        if let Ok(g) = TRAY.lock() {
            if let Some(tray) = g.as_ref() {
                let _ = tray.set_tooltip(Some(label));
            }
        }
    }
}