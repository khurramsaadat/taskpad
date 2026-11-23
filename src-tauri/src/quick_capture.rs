use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn toggle(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("quick-capture") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = w.set_focus();
        }
        return;
    }
    let _ = create(app);
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "quick-capture", WebviewUrl::App("quick".into()))
        .title("Quick capture")
        .inner_size(520.0, 170.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(true)
        .build()?;
    let _ = w.set_focus();
    Ok(())
}