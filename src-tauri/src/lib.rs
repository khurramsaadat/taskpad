mod commands;
mod db;
mod models;
mod quick_capture;
mod tray;

use db::Db;
use std::thread;
use std::time::Duration;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let db = db::init_db(app.handle())?;
            let _ = commands::templates::generate(&db);

            // read settings before moving db
            let close_to_tray = {
                let conn = db.0.lock().unwrap();
                conn.query_row(
                    "SELECT value FROM settings WHERE key = 'close_to_tray'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap_or_else(|_| "true".to_string())
                    == "true"
            };
            let start_with_windows = {
                let conn = db.0.lock().unwrap();
                conn.query_row(
                    "SELECT value FROM settings WHERE key = 'start_with_windows'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap_or_else(|_| "false".to_string())
                    == "true"
            };
            let global_hotkey = {
                let conn = db.0.lock().unwrap();
                conn.query_row(
                    "SELECT value FROM settings WHERE key = 'globalHotkey'",
                    [],
                    |r| r.get::<_, String>(0),
                )
                .unwrap_or_else(|_| "true".to_string())
                    == "true"
            };
            if start_with_windows {
                use tauri_plugin_autostart::ManagerExt;
                let _ = app.autolaunch().enable();
            } else {
                use tauri_plugin_autostart::ManagerExt;
                let _ = app.autolaunch().disable();
            }

            app.manage(db);

            // tray
            let _ = tray::setup_tray(app.handle());

            // global shortcut (opt-in via settings)
            if global_hotkey {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
                let shortcut: Shortcut = "Ctrl+Alt+N".parse().unwrap();
                let _ = app.global_shortcut().on_shortcut(shortcut, |app, _sc, event| {
                    if event.state == ShortcutState::Pressed {
                        quick_capture::toggle(app);
                    }
                });
            }

            // reminder ticker
            let handle = app.handle().clone();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_secs(60));
                if let Some(state) = handle.try_state::<Db>() {
                    let db = state.inner();
                    let conn = db.0.lock().unwrap();
                    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
                    // find due follow-ups
                    let rows: Vec<(i64, String)> = {
                        let mut stmt = conn
                            .prepare(
                                "SELECT id, title FROM items WHERE archived_at IS NULL AND completed_at IS NULL \
                                 AND follow_up_on IS NOT NULL AND follow_up_on <= ?1 \
                                 AND (notified_on IS NULL OR notified_on < ?1)",
                            )
                            .unwrap();
                        stmt.query_map([&today], |r| Ok((r.get(0)?, r.get(1)?)))
                            .unwrap()
                            .filter_map(|r| r.ok())
                            .collect()
                    };
                    let notifications_enabled: bool = conn
                        .query_row(
                            "SELECT value FROM settings WHERE key = 'notifications'",
                            [],
                            |r| r.get::<_, String>(0),
                        )
                        .map(|v| v == "true")
                        .unwrap_or(true);
                    for (id, title) in rows {
                        if notifications_enabled {
                            let _ = tauri_plugin_notification::NotificationExt::notification(&handle)
                                .builder()
                                .title("Taskpad")
                                .body(format!("Follow up: {}", title))
                                .show();
                        }
                        let _ = conn.execute(
                            "UPDATE items SET notified_on = ?1 WHERE id = ?2",
                            rusqlite::params![today, id],
                        );
                    }
                    // recurring daily
                    drop(conn);
                    let _ = commands::templates::generate(state.inner());
                }
                tray::refresh_counts(&handle);
            });

            if let Some(w) = app.get_webview_window("main") {
                let w2 = w.clone();
                w.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        if close_to_tray {
                            api.prevent_close();
                            let _ = w2.hide();
                        }
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::items::list_items,
            commands::items::list_item_events,
            commands::items::get_item,
            commands::items::create_item,
            commands::items::update_item,
            commands::items::set_item_status,
            commands::items::complete_item,
            commands::items::reopen_item,
            commands::items::archive_item,
            commands::items::delete_item,
            commands::items::reorder_item,
            commands::checklists::add_checklist_item,
            commands::checklists::toggle_checklist_item,
            commands::checklists::rename_checklist_item,
            commands::checklists::delete_checklist_item,
            commands::checklists::list_checklist_items,
            commands::tags::list_tags,
            commands::tags::create_tag,
            commands::tags::set_item_tags,
            commands::tags::item_tags,
            commands::templates::list_templates,
            commands::templates::upsert_template,
            commands::templates::set_template_active,
            commands::templates::delete_template,
            commands::templates::generate_recurring,
            commands::drawings::save_drawing,
            commands::drawings::clear_drawing,
            commands::settings::get_settings,
            commands::settings::set_setting,
            commands::settings::reset_settings,
            commands::data::export_json,
            commands::data::import_json,
            commands::data::backup_now,
            commands::data::open_data_folder,
            commands::fonts::list_system_fonts,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}