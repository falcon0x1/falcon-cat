//! The window over the screen, and what the mouse is doing, on a Mac. Nothing here needs a permission.
//! A window cannot reach across screens there, so it moves to the one the pointer is on.
use std::{
    ffi::c_void,
    ptr::NonNull,
    sync::{
        atomic::{AtomicI32, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use block2::RcBlock;
use core_foundation::{
    array::{CFArray, CFArrayRef},
    base::{CFType, CFTypeRef, TCFType},
    dictionary::{CFDictionary, CFDictionaryRef},
    number::CFNumber,
    string::CFString,
};
use objc2::rc::Retained;
use objc2_app_kit::{NSEvent, NSEventMask, NSWindow, NSWindowCollectionBehavior, NSWindowSharingType};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

use crate::cursors;

const AWAKE: Duration = Duration::from_millis(5);
const ASLEEP: Duration = Duration::from_millis(30);
const LOOK_ROUND: Duration = Duration::from_millis(200);
const LOOK_AT_POINTER: Duration = Duration::from_millis(60);
/// Above the menu bar and the Dock, as a screen saver is.
const LEVEL: isize = 1000;

#[repr(C)]
#[derive(Clone, Copy)]
struct Point {
    x: f64,
    y: f64,
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn CGEventCreate(source: *const c_void) -> *const c_void;
    fn CGEventGetLocation(event: *const c_void) -> Point;
    fn CGEventSourceButtonState(state: i32, button: u32) -> bool;
    fn CGEventSourceCounterForEventType(state: i32, kind: u32) -> u32;
    fn CGEventSourceSecondsSinceLastEventType(state: i32, kind: u32) -> f64;
    fn CGWindowListCopyWindowInfo(option: u32, relative: u32) -> CFArrayRef;
}
#[link(name = "IOKit", kind = "framework")]
extern "C" {
    fn IOPSCopyPowerSourcesInfo() -> CFTypeRef;
    fn IOPSCopyPowerSourcesList(info: CFTypeRef) -> CFArrayRef;
    fn IOPSGetPowerSourceDescription(info: CFTypeRef, source: CFTypeRef) -> CFDictionaryRef;
}
#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFRelease(what: *const c_void);
}
const SESSION: i32 = 0;
const LEFT_DOWN: u32 = 1;
const RIGHT_DOWN: u32 = 3;
const OTHER_DOWN: u32 = 25;
/// On the screen, without the desktop itself.
const WINDOWS: u32 = 1 | 16;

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
    presses: u32,
    meows: u32,
    /// How far the wheel has turned so far, in 120ths of a notch.
    wheel: i32,
    /// See `cursors::current`.
    shape: u32,
    window: Option<Edge>,
    /// The screen the pointer is on, without menu bar and Dock, unless something fills it.
    screen: Option<Area>,
}

#[derive(Default)]
struct Watched {
    pointer: Pointer,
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

#[derive(Clone, Copy, Default, PartialEq, Serialize)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    width: i32,
    height: i32,
}

/// A screen: all of it and the free part in its own pixels, and how many of those make a point.
#[derive(Clone, Copy, PartialEq)]
struct Screen {
    all: Area,
    free: Area,
    scale: f64,
}

impl Screen {
    fn holds(&self, at: Point) -> bool {
        let (x, y) = (at.x * self.scale, at.y * self.scale);
        let Area { x: left, y: top, width, height } = self.all;
        x >= left.into() && y >= top.into() && x < (left + width).into() && y < (top + height).into()
    }
}

const ANY: u32 = u32::MAX;

/// Seconds since the last touch of mouse or keyboard.
pub fn idle() -> f64 {
    unsafe { CGEventSourceSecondsSinceLastEventType(SESSION, ANY) }
}

#[derive(Clone, Copy, Serialize)]
pub struct Battery {
    level: f64, // %
    charging: bool,
}

pub fn battery() -> Option<Battery> {
    let info = unsafe { IOPSCopyPowerSourcesInfo() };
    if info.is_null() {
        return None;
    }
    let info: CFType = unsafe { CFType::wrap_under_create_rule(info) };
    let list = unsafe { IOPSCopyPowerSourcesList(info.as_CFTypeRef()) };
    if list.is_null() {
        return None;
    }
    let list: CFArray<CFType> = unsafe { CFArray::wrap_under_create_rule(list) };
    list.iter().find_map(|source| {
        let about = unsafe { IOPSGetPowerSourceDescription(info.as_CFTypeRef(), source.as_CFTypeRef()) };
        if about.is_null() {
            return None;
        }
        let about: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(about) };
        let find = |key| about.find(CFString::from_static_string(key));
        let number = |key| find(key).and_then(|value| value.downcast::<CFNumber>()).and_then(|value| value.to_f64());
        let word = |key| find(key).and_then(|value| value.downcast::<CFString>()).map(|value| value.to_string());
        if word("Type")? != "InternalBattery" {
            return None;
        }
        Some(Battery { level: 100.0 * number("Current Capacity")? / number("Max Capacity")?.max(1.0), charging: word("Power Source State")? == "AC Power" })
    })
}

static WHERE: Mutex<Option<Screen>> = Mutex::new(None);
static WHEEL: AtomicI32 = AtomicI32::new(0);

pub fn area() -> Area {
    WHERE.lock().unwrap().map_or(Area::default(), |screen| screen.all)
}

fn place() -> Point {
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if event.is_null() {
            return Point { x: 0.0, y: 0.0 };
        }
        let at = CGEventGetLocation(event);
        CFRelease(event);
        at
    }
}

fn screens(app: &AppHandle) -> Vec<Screen> {
    let monitors = app.available_monitors().unwrap_or_default();
    let area = |at: PhysicalPosition<i32>, size: PhysicalSize<u32>| Area { x: at.x, y: at.y, width: size.width as i32, height: size.height as i32 };
    monitors
        .iter()
        .map(|m| Screen { all: area(*m.position(), *m.size()), free: area(m.work_area().position, m.work_area().size), scale: m.scale_factor() })
        .collect()
}

fn window_of(window: &WebviewWindow) -> Option<Retained<NSWindow>> {
    let handle = window.ns_window().ok()?;
    unsafe { Retained::retain(handle.cast()) }
}

/// On every desktop, over full screen apps too, and never in the way. Only on the main thread.
pub fn prepare(window: &WebviewWindow) {
    if let Some(window) = window_of(window) {
        window.setLevel(LEVEL);
        window.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::IgnoresCycle
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
    }
}

/// Leave the cat out of screenshots and shared screens. Newer recorders may show it all the same.
pub fn hide_in_pictures(window: &WebviewWindow, hidden: bool) -> bool {
    let cat = window.clone();
    window
        .run_on_main_thread(move || {
            if let Some(window) = window_of(&cat) {
                window.setSharingType(if hidden { NSWindowSharingType::None } else { NSWindowSharingType::ReadOnly });
            }
        })
        .is_ok()
}

/// Hear the wheel over any window. Only on the main thread.
pub fn listen_for_wheel() {
    let heard = RcBlock::new(|event: NonNull<NSEvent>| {
        let event = unsafe { event.as_ref() };
        // A wheel counts lines, a trackpad points.
        let notch = if event.hasPreciseScrollingDeltas() { 3.0 } else { 120.0 };
        WHEEL.fetch_add((event.scrollingDeltaY() * notch).clamp(-360.0, 360.0) as i32, Ordering::Relaxed);
    });
    // It listens for as long as the program runs.
    std::mem::forget(NSEvent::addGlobalMonitorForEventsMatchingMask_handler(NSEventMask::ScrollWheel, &heard));
}

/// The window in front, and whether it fills the screen.
fn front(screen: Screen) -> (Option<Edge>, bool) {
    let list = unsafe { CGWindowListCopyWindowInfo(WINDOWS, 0) };
    if list.is_null() {
        return (None, false);
    }
    let list: CFArray<CFDictionary<CFString, CFType>> = unsafe { CFArray::wrap_under_create_rule(list) };
    let number = |from: &CFDictionary<CFString, CFType>, key: &'static str| {
        from.find(CFString::from_static_string(key)).and_then(|value| value.downcast::<CFNumber>()).and_then(|value| value.to_f64())
    };
    for window in list.iter() {
        // Layer 0 is where ordinary windows are.
        if number(&window, "kCGWindowLayer") != Some(0.0) || number(&window, "kCGWindowOwnerPID") == Some(f64::from(std::process::id())) {
            continue;
        }
        let Some(bounds) = window.find(CFString::from_static_string("kCGWindowBounds")) else { continue };
        let bounds: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(bounds.as_CFTypeRef().cast()) };
        let side = |key| number(&bounds, key).map(|n| (n * screen.scale) as i32);
        let (Some(x), Some(y), Some(width), Some(height)) = (side("X"), side("Y"), side("Width"), side("Height")) else { continue };
        if width < 80 || height < 80 {
            continue;
        }
        let Area { x: left, y: top, width: w, height: h } = screen.all;
        let fills = x <= left && y <= top && x + width >= left + w && y + height >= top + h;
        return ((!fills).then_some(Edge { x, y, width, room: y - screen.free.y }), fills);
    }
    (None, false)
}

fn look(old: Pointer, scale: f64, at: Point) -> Pointer {
    let (down, count) = unsafe { (|b| CGEventSourceButtonState(SESSION, b), |k| CGEventSourceCounterForEventType(SESSION, k)) };
    Pointer {
        x: (at.x * scale) as i32,
        y: (at.y * scale) as i32,
        primary: down(0),
        secondary: down(1) || down(2),
        presses: count(LEFT_DOWN),
        meows: count(RIGHT_DOWN).wrapping_add(count(OTHER_DOWN)),
        wheel: WHEEL.load(Ordering::Relaxed),
        shape: cursors::current(),
        ..old
    }
}

/// Follow the mouse on a thread of its own, wake the page, and keep the window on the pointer's screen.
pub fn watch(app: AppHandle, mouse: Arc<Mouse>) {
    thread::spawn(move || {
        let (mut round, mut pointer) = (None::<Instant>, None::<Instant>);
        let mut known = Vec::new();
        let mut here: Option<Screen> = None;
        let (mut window, mut free) = (None, None);
        loop {
            let at = place();
            let due = round.is_none_or(|then| then.elapsed() > LOOK_ROUND);
            if due {
                round = Some(Instant::now());
                known = screens(&app);
            }
            if due || here.is_some_and(|screen| !screen.holds(at)) {
                let now = known.iter().copied().find(|screen| screen.holds(at)).or(here).or(known.first().copied());
                if let Some(screen) = now {
                    let (edge, filled) = front(screen);
                    window = edge;
                    free = (!filled).then_some(screen.free);
                    if here != now {
                        here = now;
                        *WHERE.lock().unwrap() = now;
                        if let Some(cat) = app.get_webview_window("cat") {
                            // In this order: a window grows upwards there, so a new size moves its top.
                            let _ = cat.set_size(PhysicalSize::new(screen.all.width as u32, screen.all.height as u32));
                            let _ = cat.set_position(PhysicalPosition::new(screen.all.x, screen.all.y));
                            let _ = cat.show();
                        }
                        let _ = app.emit("desktop", (screen.all.x, screen.all.y));
                    }
                }
            }
            if pointer.is_none_or(|then| then.elapsed() > LOOK_AT_POINTER) {
                pointer = Some(Instant::now());
                let _ = app.run_on_main_thread(cursors::look);
            }
            let scale = here.map_or(1.0, |screen| screen.scale);
            let (wake, asleep) = {
                let mut watched = mouse.0.lock().unwrap();
                let new = Pointer { window, screen: free, ..look(watched.pointer, scale, at) };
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
            thread::sleep(if asleep { ASLEEP } else { AWAKE });
        }
    });
}
