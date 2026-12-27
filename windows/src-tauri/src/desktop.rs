//! The window over the whole desktop, and what the mouse is doing.
use std::{
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows_sys::{
    w,
    Win32::{
        Foundation::{POINT, RECT},
        UI::{
            Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON},
            WindowsAndMessaging::{
                GetCursorPos, GetSystemMetrics, GetWindowLongPtrW, GetWindowRect, SetPropW, SetWindowLongPtrW,
                SetWindowPos, GWL_EXSTYLE, HWND_TOPMOST, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_SWAPBUTTON,
                SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_SHOWWINDOW,
                WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            },
        },
    },
};

use crate::cursors;

const AWAKE: Duration = Duration::from_millis(5);
const ASLEEP: Duration = Duration::from_millis(30);
const CHECK_WINDOW: Duration = Duration::from_secs(1);

#[derive(Clone, Copy, Default, PartialEq, Serialize)]
pub struct Pointer {
    x: i32,
    y: i32,
    primary: bool,
    secondary: bool,
    /// How often each was pressed so far; a page that looks 60 times a second misses fast clicks.
    presses: u32,
    meows: u32,
    /// See `cursors::current`.
    shape: u32,
}

#[derive(Default)]
struct Watched {
    pointer: Pointer,
    /// What the page saw last, while it sleeps.
    asleep: Option<Pointer>,
    last_read: Pointer,
}

#[derive(Default)]
pub struct Mouse(Mutex<Watched>);

impl Mouse {
    pub fn read(&self) -> Pointer {
        let mut watched = self.0.lock().unwrap();
        watched.last_read = watched.pointer;
        watched.pointer
    }

    pub fn sleep(&self) {
        let mut watched = self.0.lock().unwrap();
        watched.asleep = Some(watched.last_read);
    }
}

#[derive(Clone, Copy, PartialEq)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    width: i32,
    height: i32,
}

/// All monitors together, in real pixels.
pub fn area() -> Area {
    unsafe {
        Area {
            x: GetSystemMetrics(SM_XVIRTUALSCREEN),
            y: GetSystemMetrics(SM_YVIRTUALSCREEN),
            width: GetSystemMetrics(SM_CXVIRTUALSCREEN),
            height: GetSystemMetrics(SM_CYVIRTUALSCREEN),
        }
    }
}

/// Never in Alt+Tab, never focused, and not mistaken for a full screen app (which would
/// push the taskbar down and silence notifications).
pub fn prepare(window: isize) {
    let window = window as *mut _;
    unsafe {
        let style = GetWindowLongPtrW(window, GWL_EXSTYLE);
        let style = (style | (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) as isize) & !(WS_EX_APPWINDOW as isize);
        SetWindowLongPtrW(window, GWL_EXSTYLE, style);
        SetPropW(window, w!("NonRudeHWND"), 1 as _);
    }
}

/// Cover the desktop, above everything else.
fn cover(window: isize, area: Area) {
    let flags = SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_ASYNCWINDOWPOS;
    unsafe { SetWindowPos(window as *mut _, HWND_TOPMOST, area.x, area.y, area.width, area.height, flags) };
}

fn covers(window: isize, area: Area) -> bool {
    let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
    let known = unsafe { GetWindowRect(window as *mut _, &mut rect) } != 0;
    let now = Area { x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top };
    known && now == area
}

fn look(old: Pointer) -> Pointer {
    // The low bit says "pressed since you last asked", which catches the quickest clicks.
    let key = |code: u16| unsafe { GetAsyncKeyState(code as i32) } as u16;
    let (down, hit) = (|k: u16| k & 0x8000 != 0, |k: u16| k & 1 != 0);
    let swapped = unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0;
    let (first, second) = if swapped { (VK_RBUTTON, VK_LBUTTON) } else { (VK_LBUTTON, VK_RBUTTON) };
    let (left, right, middle) = (key(first), key(second), key(VK_MBUTTON));

    let mut at = POINT { x: old.x, y: old.y };
    unsafe { GetCursorPos(&mut at) };
    let (primary, secondary) = (down(left), down(right) || down(middle));
    // A button that is still down was counted when it went down.
    let count = |before: bool, now: bool, hit: bool| u32::from(!before && (now || hit));
    Pointer {
        x: at.x,
        y: at.y,
        primary,
        secondary,
        presses: old.presses.wrapping_add(count(old.primary, primary, hit(left))),
        meows: old.meows.wrapping_add(count(old.secondary, secondary, hit(right) || hit(middle))),
        shape: cursors::current(),
    }
}

/// Follow the mouse on a thread of its own, wake the page, and keep the window in place.
pub fn watch(app: AppHandle, mouse: Arc<Mouse>, window: isize) {
    thread::spawn(move || {
        unsafe { GetAsyncKeyState(VK_LBUTTON as i32) }; // forget clicks from before
        let mut covered = area();
        cover(window, covered);
        let mut checked = Instant::now();
        loop {
            let old = mouse.0.lock().unwrap().pointer;
            let new = look(old);
            let (wake, asleep) = {
                let mut watched = mouse.0.lock().unwrap();
                watched.pointer = new;
                let wake = watched.asleep.is_some_and(|seen| seen != new);
                if wake {
                    watched.asleep = None;
                }
                (wake, watched.asleep.is_some())
            };
            if wake {
                let _ = app.emit("wake", ());
            }
            if checked.elapsed() > CHECK_WINDOW {
                checked = Instant::now();
                // Monitors come and go, and other windows climb on top.
                let now = area();
                let moved = now != covered || !covers(window, now);
                covered = now;
                cover(window, now);
                if moved {
                    let _ = app.emit("desktop", (now.x, now.y));
                }
            }
            thread::sleep(if asleep { ASLEEP } else { AWAKE });
        }
    });
}
