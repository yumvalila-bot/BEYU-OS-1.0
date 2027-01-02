// BEYU OS desktop shell (X10THINK P4).
//
// A THIN WebView over the authorized BEYU web surface. Constitutional
// position: this binary adds NO capability the browser does not have —
// no local database, no IPC commands, no filesystem access, no process
// spawning. Authorization, tenancy, classification and audit all remain
// server-side; the offline story is the web PWA's (service-worker shell +
// encrypted provisional store), served from the canonical origin.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn beyu_origin() -> String {
    // Set at build time. Refuses plaintext origins except localhost dev.
    let origin = option_env!("BEYU_DESKTOP_ORIGIN")
        .unwrap_or("http://localhost:3000")
        .to_string();
    let is_local_dev = origin.starts_with("http://localhost");
    if origin.starts_with("http://") && !is_local_dev {
        panic!("BEYU_DESKTOP_ORIGIN must be an https:// origin (plaintext is allowed only for http://localhost)");
    }
    origin
}

fn main() {
    let origin = beyu_origin();
    let url: tauri::Url = origin.parse().expect("BEYU_DESKTOP_ORIGIN is not a valid URL");

    tauri::Builder::default()
        // One running instance: a second launch focuses the existing window
        // instead of creating a parallel session surface.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
            }
        }))
        .setup(move |app| {
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::External(url.clone()))
                .title("BEYU OS")
                .inner_size(1280.0, 800.0)
                .min_inner_size(960.0, 640.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running BEYU OS desktop shell");
}
