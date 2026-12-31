//! The window over the whole desktop, and what the mouse is doing.
use std::{
    sync::{
        atomic::{AtomicI32, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows_sys::{
    w,
    Win32::{
        Foundation::{HWND, POINT, RECT},
        Graphics::{
            Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS},
            Gdi::{GetMonitorInfoW, MonitorFromPoint, MonitorFromRect, HMONITOR, MONITORINFO, MONITOR_DEFAULTTONEAREST},
        },
        System::{Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS}, SystemInformation::GetTickCount, Threading::GetCurrentProcessId},
        UI::{
            Input::{
                GetRawInputData, RegisterRawInputDevices, HRAWINPUT, RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER, RIDEV_INPUTSINK, RID_INPUT,
                RIM_TYPEMOUSE,
            },
            Input::KeyboardAndMouse::{
                GetAsyncKeyState, GetLastInputInfo, RegisterHotKey, LASTINPUTINFO, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
            },
            WindowsAndMessaging::{
                CreateWindowExW, DispatchMessageW, HWND_MESSAGE, RI_MOUSE_WHEEL, WM_INPUT,
                GetClassNameW, GetCursorPos, GetForegroundWindow, GetMessageW, GetSystemMetrics, GetWindowLongPtrW, GetWindowRect,
                GetWindowThreadProcessId, IsIconic, IsWindowVisible, IsZoomed, SetPropW, SetWindowDisplayAffinity,
                SetWindowLongPtrW, MSG, WDA_EXCLUDEFROMCAPTURE, WDA_NONE, WM_HOTKEY,
                SetWindowPos, GWL_EXSTYLE, GWL_STYLE, HWND_TOPMOST, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_SWAPBUTTON,
                SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_SHOWWINDOW,
                WS_CAPTION, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            },
        },
    },
};

use crate::cursors;

const AWAKE: Duration = Duration::from_millis(5);
const ASLEEP: Duration = Duration::from_millis(30);
const CHECK_WINDOW: Duration = Duration::from_secs(1);
const FIND_EDGE: Duration = Duration::from_millis(200);
/// Windows that are part of the desktop itself.
const DESKTOP: [&str; 4] = ["Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"];

/// The top edge of the window in use, in real pixels.
#[derive(Clone, Copy, PartialEq, Serialize)]
pub struct Edge {
    x: i32,
    y: i32,
    width: i32,
    /// How much of the screen is above it.
    room: i32,
}

#[derive(Clone, Copy, Default, PartialEq, Serialize)]
pub struct Pointer {
    x: i32,
    y: i32,
    primary: bool,
    secondary: bool,
    /// How often each was pressed so far; a page that looks 60 times a second misses fast clicks.
    presses: u32,
    meows: u32,
    /// How far the wheel has turned so far, in 120ths of a notch.
    wheel: i32,
    /// See `cursors::current`.
    shape: u32,
    window: Option<Edge>,
    /// The screen the pointer is on, without the taskbar, unless something fills it.
    screen: Option<Area>,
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

#[derive(Clone, Copy, PartialEq, Serialize)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    width: i32,
    height: i32,
}

/// Seconds since the last touch of mouse or keyboard.
pub fn idle() -> f64 {
    unsafe {
        let mut last = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if GetLastInputInfo(&mut last) == 0 {
            return 0.0;
        }
        f64::from(GetTickCount().wrapping_sub(last.dwTime)) / 1000.0
    }
}

#[derive(Clone, Copy, Serialize)]
pub struct Battery {
    level: f64, // %
    charging: bool,
}

pub fn battery() -> Option<Battery> {
    unsafe {
        let mut power: SYSTEM_POWER_STATUS = std::mem::zeroed();
        // 128 = there is none, 255 = nobody knows
        if GetSystemPowerStatus(&mut power) == 0 || power.BatteryFlag & 128 != 0 || power.BatteryLifePercent > 100 {
            return None;
        }
        Some(Battery { level: power.BatteryLifePercent.into(), charging: power.ACLineStatus == 1 })
    }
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

/// Leave the cat out of screenshots, recordings and shared screens. Needs Windows 10 2004.
pub fn hide_in_pictures(window: isize, hidden: bool) -> bool {
    let affinity = if hidden { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
    unsafe { SetWindowDisplayAffinity(window as *mut _, affinity) != 0 }
}

/// Ctrl+Alt+K shows or hides the cat. (Alt+Shift would change the keyboard's language.)
pub fn listen_for_hotkey(app: AppHandle) {
    thread::spawn(move || unsafe {
        if RegisterHotKey(std::ptr::null_mut(), 1, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, u32::from(b'K')) == 0 {
            return; // another program has it
        }
        let mut message: MSG = std::mem::zeroed();
        while GetMessageW(&mut message, std::ptr::null_mut(), 0, 0) > 0 {
            if message.message == WM_HOTKEY {
                let _ = app.emit("hotkey", ());
            }
        }
    });
}

static WHEEL: AtomicI32 = AtomicI32::new(0);

/// Hear the wheel over any window. Unlike a hook, this never holds up the mouse.
pub fn listen_for_wheel() {
    thread::spawn(|| unsafe {
        let none = std::ptr::null_mut();
        let window = CreateWindowExW(0, w!("STATIC"), w!(""), 0, 0, 0, 0, 0, HWND_MESSAGE, none, none, std::ptr::null());
        if window.is_null() {
            return;
        }
        let mice = RAWINPUTDEVICE { usUsagePage: 1, usUsage: 2, dwFlags: RIDEV_INPUTSINK, hwndTarget: window };
        if RegisterRawInputDevices(&mice, 1, size_of::<RAWINPUTDEVICE>() as u32) == 0 {
            return;
        }
        let mut message: MSG = std::mem::zeroed();
        while GetMessageW(&mut message, none, 0, 0) > 0 {
            if message.message == WM_INPUT {
                let mut input: RAWINPUT = std::mem::zeroed();
                let mut size = size_of::<RAWINPUT>() as u32;
                let read = GetRawInputData(message.lParam as HRAWINPUT, RID_INPUT, &mut input as *mut _ as _, &mut size, size_of::<RAWINPUTHEADER>() as u32);
                if read != u32::MAX && input.header.dwType == RIM_TYPEMOUSE {
                    let buttons = input.data.mouse.Anonymous.Anonymous;
                    if u32::from(buttons.usButtonFlags) & RI_MOUSE_WHEEL != 0 {
                        WHEEL.fetch_add(i32::from(buttons.usButtonData as i16), Ordering::Relaxed);
                    }
                }
            }
            DispatchMessageW(&message);
        }
    });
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

fn describe(monitor: HMONITOR) -> Option<MONITORINFO> {
    let mut info: MONITORINFO = unsafe { std::mem::zeroed() };
    info.cbSize = size_of::<MONITORINFO>() as u32;
    (unsafe { GetMonitorInfoW(monitor, &mut info) } != 0).then_some(info)
}

fn class(window: HWND) -> String {
    let mut name = [0u16; 32];
    let length = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) }.max(0) as usize;
    String::from_utf16_lossy(&name[..length])
}

/// The screen the pointer is on, without the taskbar. None if a film, a game or a talk fills it.
fn screen(pointer: Pointer) -> Option<Area> {
    unsafe {
        let monitor = describe(MonitorFromPoint(POINT { x: pointer.x, y: pointer.y }, MONITOR_DEFAULTTONEAREST))?;
        let (all, free) = (monitor.rcMonitor, monitor.rcWork);
        let window = GetForegroundWindow();
        let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        if !window.is_null() && GetWindowRect(window, &mut rect) != 0 && !DESKTOP.contains(&&*class(window)) {
            let fills = rect.left <= all.left && rect.top <= all.top && rect.right >= all.right && rect.bottom >= all.bottom;
            // A maximized window has a title; what is full screen has none.
            if fills && GetWindowLongPtrW(window, GWL_STYLE) as u32 & WS_CAPTION != WS_CAPTION {
                return None;
            }
        }
        Some(Area { x: free.left, y: free.top, width: free.right - free.left, height: free.bottom - free.top })
    }
}

/// Where a cat could sit: not on the desktop, the taskbar, or a window that fills the screen.
fn edge() -> Option<Edge> {
    unsafe {
        let window = GetForegroundWindow();
        if window.is_null() || IsWindowVisible(window) == 0 || IsIconic(window) != 0 || IsZoomed(window) != 0 {
            return None;
        }
        let mut process = 0;
        GetWindowThreadProcessId(window, &mut process);
        if process == GetCurrentProcessId() || DESKTOP.contains(&&*class(window)) {
            return None;
        }
        // GetWindowRect would count the invisible border round it.
        let mut cloaked = 0u32;
        DwmGetWindowAttribute(window, DWMWA_CLOAKED as u32, &mut cloaked as *mut _ as _, 4);
        let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        let found = DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS as u32, &mut rect as *mut _ as _, size_of::<RECT>() as u32);
        if cloaked != 0 || found != 0 {
            return None;
        }
        let monitor = describe(MonitorFromRect(&rect, MONITOR_DEFAULTTONEAREST))?;
        Some(Edge { x: rect.left, y: rect.top, width: rect.right - rect.left, room: rect.top - monitor.rcWork.top })
    }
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
        wheel: WHEEL.load(Ordering::Relaxed),
        shape: cursors::current(),
        window: old.window,
        screen: old.screen,
    }
}

/// Follow the mouse on a thread of its own, wake the page, and keep the window in place.
pub fn watch(app: AppHandle, mouse: Arc<Mouse>, window: isize) {
    thread::spawn(move || {
        unsafe { GetAsyncKeyState(VK_LBUTTON as i32) }; // forget clicks from before
        let mut covered = area();
        cover(window, covered);
        let mut checked = Instant::now();
        let mut found = Instant::now();
        let mut window_in_use = edge();
        let mut free = screen(look(Pointer::default()));
        loop {
            let old = mouse.0.lock().unwrap().pointer;
            if found.elapsed() > FIND_EDGE {
                found = Instant::now();
                window_in_use = edge();
                free = screen(old);
            }
            let new = Pointer { window: window_in_use, screen: free, ..look(old) };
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
