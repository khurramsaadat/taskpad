use tauri::command;

// Font registry entries carry suffixes like " (TrueType)"; strip them so the
// names can be used directly in CSS font-family declarations.
fn clean_name(value: &str) -> Option<String> {
    let name = value
        .replace(" (TrueType)", "")
        .replace(" (OpenType)", "")
        .replace(" (TrueType Outline)", "")
        .replace(" (All res)", "")
        .replace(" (John Frgh)", "")
        .trim()
        .to_string();
    if name.is_empty() || name.len() > 80 {
        return None;
    }
    Some(name)
}

#[command]
pub fn list_system_fonts() -> Vec<String> {
    let mut names: Vec<String> = Vec::new();

    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;

        let path = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(path);
        let hkcu = RegKey::predef(HKEY_CURRENT_USER).open_subkey(path);
        for key in [hklm, hkcu].into_iter().flatten() {
            for entry in key.enum_values().flatten() {
                if let Some(name) = clean_name(&entry.0) {
                    names.push(name);
                }
            }
        }
    }

    names.sort();
    names.dedup();
    names
}
