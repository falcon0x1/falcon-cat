//! macOS lets nobody replace its pointers. So the real one is hidden while the page draws ours,
//! and it comes back by itself when this program ends, however it ends.
use std::{
    ffi::c_void,
    sync::atomic::{AtomicBool, AtomicU32, Ordering},
};

use objc2_app_kit::NSCursor;
use objc2_foundation::NSString;

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn CGMainDisplayID() -> u32;
    fn CGDisplayHideCursor(display: u32) -> i32;
    fn CGDisplayShowCursor(display: u32) -> i32;
    // Without these only the program in front may hide the pointer.
    fn _CGSDefaultConnection() -> i32;
    fn CGSSetConnectionProperty(from: i32, to: i32, key: *const c_void, value: *const c_void) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    static kCFBooleanTrue: *const c_void;
}

/// Windows' numbers for the pointers the page knows, see pointer.js. 1 is an app's own.
const ARROW: u32 = 32512;
const TEXT: u32 = 32513;
const LINK: u32 = 32649;
const ACROSS: u32 = 32644;
const UPWARDS: u32 = 32645;

static SHAPE: AtomicU32 = AtomicU32::new(ARROW);
static DRAWN: AtomicBool = AtomicBool::new(false);
static HIDDEN: AtomicBool = AtomicBool::new(false);

pub fn current() -> u32 {
    SHAPE.load(Ordering::Relaxed)
}

/// Whether the page draws the pointers.
pub fn draw(on: bool) {
    DRAWN.store(on, Ordering::Relaxed);
}

/// Once, before the first pointer is hidden.
pub fn allow_in_background() {
    let key = NSString::from_str("SetsCursorInBackground");
    unsafe {
        let me = _CGSDefaultConnection();
        CGSSetConnectionProperty(me, me, &*key as *const NSString as *const c_void, kCFBooleanTrue);
    }
}

/// Which pointer an app shows, told by its size and hotspot. Only on the main thread.
#[allow(deprecated)] // there is nothing else that tells the pointer of another app
pub fn look() {
    let measure = |cursor: &NSCursor| {
        let (size, spot) = (cursor.image().size(), cursor.hotSpot());
        [size.width, size.height, spot.x, spot.y].map(|n| (n * 2.0).round() as i32)
    };
    let shape = NSCursor::currentSystemCursor().map_or(ARROW, |now| {
        let now = measure(&now);
        let known = [
            (ARROW, NSCursor::arrowCursor()),
            (TEXT, NSCursor::IBeamCursor()),
            (LINK, NSCursor::pointingHandCursor()),
            (ACROSS, NSCursor::resizeLeftRightCursor()),
            (UPWARDS, NSCursor::resizeUpDownCursor()),
        ];
        known.iter().find(|(_, cursor)| measure(cursor) == now).map_or(1, |(id, _)| *id)
    });
    SHAPE.store(shape, Ordering::Relaxed);

    // Hiding is counted, so ask for it once and take it back once.
    let hide = DRAWN.load(Ordering::Relaxed) && shape != 1;
    if HIDDEN.swap(hide, Ordering::Relaxed) != hide {
        unsafe {
            let screen = CGMainDisplayID();
            if hide { CGDisplayHideCursor(screen) } else { CGDisplayShowCursor(screen) };
        }
    }
}

pub fn restore() {
    draw(false);
    if HIDDEN.swap(false, Ordering::Relaxed) {
        unsafe { CGDisplayShowCursor(CGMainDisplayID()) };
    }
}
