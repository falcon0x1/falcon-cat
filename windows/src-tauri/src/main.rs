// Falcon Cat for Windows and macOS. The cat lives in the web page (../../src); this is its body:
// a see-through window over the whole desktop, the mouse, and the system's pointers.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(any(windows, target_os = "macos"))]
mod app;
#[cfg_attr(target_os = "macos", path = "cursors_mac.rs")]
#[cfg(any(windows, target_os = "macos"))]
mod cursors;
#[cfg_attr(target_os = "macos", path = "desktop_mac.rs")]
#[cfg(any(windows, target_os = "macos"))]
mod desktop;

#[cfg(target_os = "macos")]
fn main() {
    app::run();
}

#[cfg(windows)]
fn main() {
    // `falcon-cat --guard <pid>` waits for the cat to be gone, however it went, and then
    // gives the normal pointers back.
    let args: Vec<String> = std::env::args().collect();
    if let [_, flag, pid] = &args[..] {
        if flag == "--guard" {
            if let Ok(pid) = pid.parse() {
                cursors::restore_after(pid);
            }
            return;
        }
    }
    app::run();
}

#[cfg(not(any(windows, target_os = "macos")))]
fn main() {
    eprintln!("This is the version for Windows and macOS. On GNOME, use install.sh instead.");
}
