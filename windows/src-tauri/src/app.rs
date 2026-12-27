use std::sync::Arc;

use tauri::{
    ipc::{InvokeBody, Request},
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, RunEvent, State, WebviewUrl, WebviewWindowBuilder,
};

use crate::{cursors, desktop};

// Tauri's own switches, plus: draw even when Windows thinks nobody can see the page, and
// let the cat meow before anybody has clicked on it.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
     --autoplay-policy=no-user-gesture-required";

#[tauri::command]
fn read_pointer(mouse: State<'_, Arc<desktop::Mouse>>) -> desktop::Pointer {
    mouse.read()
}

/// The page stops asking; it gets a `wake` event on the next input.
#[tauri::command]
fn sleep(mouse: State<'_, Arc<desktop::Mouse>>) {
    mouse.sleep();
}

#[tauri::command]
fn desktop_origin() -> (i32, i32) {
    let area = desktop::area();
    (area.x, area.y)
}

/// Four little-endian numbers (pointer, width, height, hotspot) and then RGBA pixels.
#[tauri::command]
fn set_cursor(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected bytes".into());
    };
    if bytes.len() < 16 {
        return Err("too short".into());
    }
    let (head, pixels) = bytes.split_at(16);
    let number = |i: usize| u32::from_le_bytes([head[4 * i], head[4 * i + 1], head[4 * i + 2], head[4 * i + 3]]);
    cursors::replace(number(0), number(1), number(2), number(3), pixels)
}

#[tauri::command]
fn restore_cursors() {
    cursors::restore();
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

pub fn run() {
    let mouse = Arc::new(desktop::Mouse::default());
    let app = tauri::Builder::default()
        // Two cats would fight over the pointer.
        .plugin(tauri_plugin_single_instance::init(|_, _, _| {}))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .manage(mouse.clone())
        .invoke_handler(tauri::generate_handler![
            read_pointer,
            sleep,
            desktop_origin,
            set_cursor,
            restore_cursors,
            quit
        ])
        .setup(move |app| {
            cursors::restore();
            cursors::start_guard();

            // The page replaces this menu with the full one.
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().expect("the bundle has an icon").clone())
                .tooltip("Falcon Cat")
                .menu(&Menu::with_items(app, &[&quit])?)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                })
                .build(app)?;

            // For test/inspect.mjs, which needs `--remote-debugging-port`.
            let extra = std::env::var("FALCON_CAT_BROWSER_ARGS").unwrap_or_default();
            let window = WebviewWindowBuilder::new(app, "cat", WebviewUrl::default())
                .title("Falcon Cat")
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .resizable(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .focused(false)
                .focusable(false)
                .visible(false)
                .additional_browser_args(&format!("{BROWSER_ARGS} {extra}"))
                .build()?;
            window.set_ignore_cursor_events(true)?;
            let handle = window.hwnd()?.0 as isize;
            desktop::prepare(handle);
            desktop::watch(app.handle().clone(), mouse, handle);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("could not start");
    app.run(|_, event| {
        if let RunEvent::Exit = event {
            cursors::restore();
        }
    });
}
