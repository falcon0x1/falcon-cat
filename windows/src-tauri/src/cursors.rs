//! Swapping the system's pointers for the cat's, and always giving them back.
use std::{ffi::c_void, mem, ptr, slice};

use windows_sys::Win32::{
    Foundation::CloseHandle,
    Graphics::Gdi::{
        CreateBitmap, CreateDIBSection, DeleteObject, BITMAPV5HEADER, BI_BITFIELDS, DIB_RGB_COLORS,
    },
    System::Threading::{OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE},
    UI::WindowsAndMessaging::{
        CreateIconIndirect, DestroyCursor, GetCursorInfo, LoadCursorW, SetSystemCursor, SystemParametersInfoW,
        CURSORINFO, CURSOR_SHOWING, CURSOR_SUPPRESSED, ICONINFO, SPI_SETCURSORS,
    },
};

/// The OCR_/IDC_ numbers of every pointer that Windows lets us replace or recognise.
const IDS: [u32; 14] = [
    32512, 32513, 32514, 32515, 32516, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650, 32651,
];
const MAX_SIDE: u32 = 512;

/// Which pointer is showing: one of `IDS`, 0 if none is, 1 if it is an app's own.
pub fn current() -> u32 {
    unsafe {
        let mut info: CURSORINFO = mem::zeroed();
        info.cbSize = mem::size_of::<CURSORINFO>() as u32;
        // It also fails while the lock screen is up.
        if GetCursorInfo(&mut info) == 0 {
            return 0;
        }
        if info.flags & CURSOR_SHOWING == 0 {
            // Windows also hides it where there is no mouse at all, as on the machine that runs
            // test/smoke.ps1.
            let ignore = info.flags & CURSOR_SUPPRESSED != 0 && std::env::var_os("FALCON_CAT_WITHOUT_MOUSE").is_some();
            return if ignore { IDS[0] } else { 0 };
        }
        // Replacing a pointer changes its picture, not its handle.
        IDS.into_iter()
            .find(|&id| LoadCursorW(ptr::null_mut(), id as usize as *const u16) == info.hCursor)
            .unwrap_or(1)
    }
}

pub fn replace(id: u32, width: u32, height: u32, hotspot: u32, rgba: &[u8]) -> Result<(), String> {
    if !IDS.contains(&id) || width == 0 || height == 0 || width > MAX_SIDE || height > MAX_SIDE {
        return Err(format!("no such pointer: {id}, {width} x {height}"));
    }
    if rgba.len() != (width * height * 4) as usize {
        return Err("the picture has the wrong size".into());
    }
    unsafe {
        let mut header: BITMAPV5HEADER = mem::zeroed();
        header.bV5Size = mem::size_of::<BITMAPV5HEADER>() as u32;
        header.bV5Width = width as i32;
        header.bV5Height = -(height as i32); // top row first
        header.bV5Planes = 1;
        header.bV5BitCount = 32;
        header.bV5Compression = BI_BITFIELDS;
        header.bV5RedMask = 0x00ff_0000;
        header.bV5GreenMask = 0x0000_ff00;
        header.bV5BlueMask = 0x0000_00ff;
        header.bV5AlphaMask = 0xff00_0000;
        let mut bits: *mut c_void = ptr::null_mut();
        let colour = CreateDIBSection(
            ptr::null_mut(),
            &header as *const _ as *const _,
            DIB_RGB_COLORS,
            &mut bits,
            ptr::null_mut(),
            0,
        );
        if colour.is_null() || bits.is_null() {
            return Err("no memory for the picture".into());
        }
        let pixels = slice::from_raw_parts_mut(bits as *mut u8, rgba.len());
        for (to, from) in pixels.chunks_exact_mut(4).zip(rgba.chunks_exact(4)) {
            to.copy_from_slice(&[from[2], from[1], from[0], from[3]]);
        }
        // Only used where there is no transparency; all ones = keep what is below.
        let mask = vec![0xffu8; (width.div_ceil(16) * 2 * height) as usize];
        let mask = CreateBitmap(width as i32, height as i32, 1, 1, mask.as_ptr() as *const c_void);
        let icon = ICONINFO { fIcon: 0, xHotspot: hotspot, yHotspot: hotspot, hbmMask: mask, hbmColor: colour };
        let cursor = CreateIconIndirect(&icon);
        DeleteObject(mask);
        DeleteObject(colour);
        if cursor.is_null() {
            return Err("Windows did not take the picture".into());
        }
        // On success the system owns it.
        if SetSystemCursor(cursor, id) == 0 {
            DestroyCursor(cursor);
            return Err("Windows did not take the pointer".into());
        }
    }
    Ok(())
}

/// Back to the pointers of the user's own scheme.
pub fn restore() {
    unsafe { SystemParametersInfoW(SPI_SETCURSORS, 0, ptr::null_mut(), 0) };
}

/// Wait for a process to end, then restore.
pub fn restore_after(pid: u32) {
    unsafe {
        let process = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if !process.is_null() {
            WaitForSingleObject(process, INFINITE);
            CloseHandle(process);
        }
    }
    restore();
}

/// A second, idle copy of this program that restores the pointers if this one is killed.
pub fn start_guard() {
    let me = std::env::current_exe().map(|exe| {
        std::process::Command::new(exe).args(["--guard", &std::process::id().to_string()]).spawn()
    });
    if !matches!(me, Ok(Ok(_))) {
        eprintln!("no guard: {me:?}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows_sys::Win32::{
        Graphics::Gdi::{GetObjectW, BITMAP},
        UI::WindowsAndMessaging::GetIconInfo,
    };

    /// Width and hotspot of the picture a pointer has right now.
    fn picture(id: u32) -> (i32, u32) {
        unsafe {
            let mut icon: ICONINFO = mem::zeroed();
            assert_ne!(GetIconInfo(LoadCursorW(ptr::null_mut(), id as usize as *const u16), &mut icon), 0);
            let mut bitmap: BITMAP = mem::zeroed();
            GetObjectW(icon.hbmMask, mem::size_of::<BITMAP>() as i32, &mut bitmap as *mut _ as *mut c_void);
            DeleteObject(icon.hbmMask);
            DeleteObject(icon.hbmColor);
            (bitmap.bmWidth, icon.xHotspot)
        }
    }

    // One test, because they would all change the same pointers.
    #[test]
    fn replaces_and_gives_back() {
        restore();
        let before = picture(32512);
        assert_ne!(before, (108, 54));
        let red = [255u8, 0, 0, 255].repeat(108 * 108);
        for _ in 0..200 {
            replace(32512, 108, 108, 54, &red).unwrap();
        }
        assert_eq!(picture(32512), (108, 54));
        restore();
        assert_eq!(picture(32512), before, "restore()");

        assert!(replace(1, 108, 108, 54, &red).is_err());
        assert!(replace(32512, 109, 108, 54, &red).is_err());
        assert!(replace(32512, 0, 0, 0, &[]).is_err());

        // The guard waits for somebody else to end, and only then restores.
        let mut other = std::process::Command::new("cmd").args(["/c", "ping -n 3 127.0.0.1 >nul"]).spawn().unwrap();
        replace(32512, 108, 108, 54, &red).unwrap();
        let pid = other.id();
        let guard = std::thread::spawn(move || restore_after(pid));
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert_eq!(picture(32512), (108, 54), "too early");
        other.wait().unwrap();
        guard.join().unwrap();
        assert_eq!(picture(32512), before, "restore_after()");
    }
}
