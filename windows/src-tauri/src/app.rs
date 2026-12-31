use std::{
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

#[cfg(windows)]
use tauri::ipc::{InvokeBody, Request};

use crate::{cursors, desktop};

// Tauri's own switches, plus: draw even when Windows thinks nobody can see the page, and
// let the cat meow before anybody has clicked on it.
#[cfg(windows)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion \
     --autoplay-policy=no-user-gesture-required";

#[tauri::command]
fn read_pointer(mouse: State<'_, Arc<desktop::Mouse>>) -> desktop::Pointer {
    mouse.read()
}

/// How long ago anybody touched the mouse or the keyboard.
#[tauri::command]
fn idle_seconds() -> f64 {
    desktop::idle()
}

/// How full the battery is, if there is one.
#[tauri::command]
fn battery() -> Option<desktop::Battery> {
    desktop::battery()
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

/// On a Mac the page draws the pointers itself; the real one is hidden while it does.
#[tauri::command]
fn draw_pointers(on: bool) {
    #[cfg(target_os = "macos")]
    cursors::draw(on);
    #[cfg(windows)]
    let _ = on;
}

/// Four little-endian numbers (pointer, width, height, hotspot) and then RGBA pixels.
#[cfg(windows)]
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

// The settings panel, in the size panel.css is made for.
const PANEL: LogicalSize<f64> = LogicalSize::new(376.0, 592.0);
const PANEL_GAP: f64 = 12.0;

/// When it closed last: a click on the icon closes an open panel before the icon hears of it.
#[derive(Default)]
struct PanelClosed(Mutex<Option<Instant>>);

/// Where the panel is, in real pixels, for the cat to sit on.
#[derive(Clone, Serialize)]
struct Seat {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    room: i32,
}

/// What only the browser of Windows wants to know.
#[cfg(not(windows))]
fn for_browser<'a, M: Manager<tauri::Wry>>(window: WebviewWindowBuilder<'a, tauri::Wry, M>) -> WebviewWindowBuilder<'a, tauri::Wry, M> {
    window
}

#[cfg(windows)]
fn for_browser<'a, M: Manager<tauri::Wry>>(window: WebviewWindowBuilder<'a, tauri::Wry, M>) -> WebviewWindowBuilder<'a, tauri::Wry, M> {
    window.additional_browser_args(&browser_args())
}

#[cfg(windows)]
fn browser_args() -> String {
    // For test/inspect.mjs, which needs `--remote-debugging-port`.
    let extra = std::env::var("FALCON_CAT_BROWSER_ARGS").unwrap_or_default();
    format!("{BROWSER_ARGS} {extra}")
}

/// Next to the icon, on the screen it is on.
fn place_panel(panel: &WebviewWindow) -> tauri::Result<Seat> {
    let app = panel.app_handle();
    let icon = match app.tray_by_id("main") {
        Some(tray) => tray.rect()?.map(|rect| rect.position.to_physical::<f64>(1.0)),
        None => None,
    };
    let mut monitor = None;
    if let Some(at) = icon {
        monitor = app.monitor_from_point(at.x, at.y)?;
    }
    let Some(monitor) = monitor.or(app.primary_monitor()?) else {
        return Err(tauri::Error::WindowNotFound);
    };
    let (scale, free) = (monitor.scale_factor(), monitor.work_area());
    let gap = (PANEL_GAP * scale) as i32;
    let (left, top) = (free.position.x, free.position.y);
    let (right, bottom) = (left + free.size.width as i32, top + free.size.height as i32);
    let width = (PANEL.width * scale) as i32;
    let height = ((PANEL.height * scale) as i32).min(bottom - top - 2 * gap);
    let icon = icon.map_or((right, bottom), |at| (at.x as i32, at.y as i32));
    let x = (icon.0 - width / 2).min(right - width - gap).max(left + gap);
    let y = if icon.1 < (top + bottom) / 2 { top + gap } else { bottom - height - gap };
    // Twice, because moving to a screen with another scale changes the size.
    // The window is a little more than what you see: it has an edge that cannot be seen.
    for _ in 0..2 {
        let (outer, inner) = (panel.outer_position()?, panel.inner_position()?);
        panel.set_position(PhysicalPosition::new(x + outer.x - inner.x, y + outer.y - inner.y))?;
        panel.set_size(tauri::PhysicalSize::new(width as u32, height as u32))?;
        // A new size moves the top of a window there.
        #[cfg(target_os = "macos")]
        panel.set_position(PhysicalPosition::new(x + outer.x - inner.x, y + outer.y - inner.y))?;
    }
    let (at, size) = (panel.inner_position()?, panel.inner_size()?);
    Ok(Seat { x: at.x, y: at.y, width: size.width, height: size.height, room: at.y - top })
}

/// Called by the page when it has something to show, and for a panel that is there already.
fn show_panel(panel: &WebviewWindow) -> tauri::Result<()> {
    let seat = place_panel(panel)?;
    panel.show()?;
    panel.set_focus()?;
    panel.emit("panel", seat)
}

fn close_panel(app: &AppHandle) {
    let Some(panel) = app.get_webview_window("panel") else { return };
    if panel.is_visible().unwrap_or(false) {
        *app.state::<PanelClosed>().0.lock().unwrap() = Some(Instant::now());
        let _ = panel.hide();
        let _ = app.emit("panel", None::<Seat>);
    }
}

#[tauri::command]
fn open_panel(app: AppHandle) {
    // Windows are not to be made on the thread that handles events.
    thread::spawn(move || {
        let result = match app.get_webview_window("panel") {
            Some(panel) => show_panel(&panel),
            None => for_browser(WebviewWindowBuilder::new(&app, "panel", WebviewUrl::App("panel.html".into())))
                .title("Falcon Cat settings")
                .inner_size(PANEL.width, PANEL.height)
                .decorations(false)
                .resizable(false)
                .skip_taskbar(true)
                .visible(false)
                .build()
                .map(|panel| {
                    let app = app.clone();
                    panel.on_window_event(move |event| match event {
                        WindowEvent::Focused(false) => close_panel(&app),
                        WindowEvent::CloseRequested { api, .. } => {
                            api.prevent_close();
                            close_panel(&app);
                        }
                        _ => {}
                    });
                }),
        };
        if let Err(error) = result {
            eprintln!("no panel: {error}");
        }
    });
}

#[tauri::command]
fn panel_ready(window: WebviewWindow) -> Result<(), String> {
    show_panel(&window).map_err(|error| error.to_string())
}

#[tauri::command]
fn hide_panel(app: AppHandle) {
    close_panel(&app);
}

#[tauri::command]
fn hide_in_pictures(app: AppHandle, hidden: bool) -> Result<(), String> {
    let cat = app.get_webview_window("cat").ok_or("no cat")?;
    #[cfg(windows)]
    let cat = cat.hwnd().map_err(|error| error.to_string())?.0 as isize;
    #[cfg(windows)]
    let done = desktop::hide_in_pictures(cat, hidden);
    #[cfg(target_os = "macos")]
    let done = desktop::hide_in_pictures(&cat, hidden);
    done.then_some(()).ok_or_else(|| "the system refused".into())
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// Control+Option+K shows or hides the cat.
#[cfg(target_os = "macos")]
fn shortcut() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri_plugin_global_shortcut::{Builder, ShortcutState};
    let keys = Builder::new().with_shortcut("ctrl+alt+k").expect("a good shortcut");
    keys.with_handler(|app, _, event| {
        if event.state == ShortcutState::Pressed {
            let _ = app.emit("hotkey", ());
        }
    })
    .build()
}

pub fn run() {
    let mouse = Arc::new(desktop::Mouse::default());
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(shortcut());
    let app = builder
        // Two cats would fight over the pointer.
        .plugin(tauri_plugin_single_instance::init(|_, _, _| {}))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .manage(mouse.clone())
        .manage(PanelClosed::default())
        .invoke_handler(tauri::generate_handler![
            read_pointer,
            sleep,
            idle_seconds,
            battery,
            desktop_origin,
            draw_pointers,
            #[cfg(windows)]
            set_cursor,
            restore_cursors,
            open_panel,
            panel_ready,
            hide_panel,
            hide_in_pictures,
            quit
        ])
        .setup(move |app| {
            cursors::restore();
            #[cfg(windows)]
            cursors::start_guard();
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory); // not in the Dock
                cursors::allow_in_background();
            }

            // The page replaces this menu. It opens with the right button; the left one opens the panel.
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().expect("the bundle has an icon").clone())
                .tooltip("Falcon Cat")
                .menu(&Menu::with_items(app, &[&quit])?)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        let app = tray.app_handle();
                        let closed = *app.state::<PanelClosed>().0.lock().unwrap();
                        if closed.is_none_or(|at| at.elapsed() > Duration::from_millis(400)) {
                            open_panel(app.clone());
                        }
                    }
                })
                .on_menu_event(|app, event| {
                    if event.id() == "quit" {
                        app.exit(0);
                    }
                })
                .build(app)?;

            let window = for_browser(WebviewWindowBuilder::new(app, "cat", WebviewUrl::default()))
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
                .build()?;
            window.set_ignore_cursor_events(true)?;
            #[cfg(windows)]
            {
                let handle = window.hwnd()?.0 as isize;
                desktop::prepare(handle);
                desktop::listen_for_hotkey(app.handle().clone());
                desktop::listen_for_wheel();
                desktop::watch(app.handle().clone(), mouse, handle);
            }
            #[cfg(target_os = "macos")]
            {
                desktop::prepare(&window);
                desktop::listen_for_wheel();
                desktop::watch(app.handle().clone(), mouse);
            }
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
