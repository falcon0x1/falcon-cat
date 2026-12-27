# Installs the real thing on a real Windows, moves the mouse and looks at the screen.
# Made for a throwaway machine (GitHub's): it takes over the mouse and removes the app again.
$ErrorActionPreference = 'Stop'
$out = Join-Path $PSScriptRoot 'out'
New-Item -ItemType Directory -Force $out | Out-Null

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
    [StructLayout(LayoutKind.Sequential)] public struct Icon { public bool IsIcon; public int X, Y; public IntPtr Mask, Colour; }
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, UIntPtr extra);
    [DllImport("user32.dll")] public static extern IntPtr LoadCursorW(IntPtr module, IntPtr id);
    [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr icon, out Icon info);
    [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr w);
    [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr w, IntPtr dc);
    [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int fx, int fy, uint how);
    [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string cls, string title);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Rect r);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetStyle(IntPtr w, int index);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
    [StructLayout(LayoutKind.Sequential)] public struct Cursor { public int Size, Flags; public IntPtr Handle; public int X, Y; }
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref Cursor c);
    public static string Pointer() {
        var c = new Cursor { Size = Marshal.SizeOf<Cursor>() }; bool ok = GetCursorInfo(ref c);
        return ok + ", flags " + c.Flags + ", handle " + c.Handle + ", at " + c.X + "," + c.Y;
    }
    [StructLayout(LayoutKind.Sequential)] public struct MouseKeys { public uint Size, Flags, MaxSpeed, Time, CtrlSpeed, R1, R2; }
    [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint what, uint size, ref MouseKeys keys, uint how);
    [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr w, uint key, byte alpha, uint flags);
    public static bool ShowPointer() {
        var k = new MouseKeys { Size = 28, Flags = 3, MaxSpeed = 40, Time = 3000 };
        return SystemParametersInfoW(0x37, 28, ref k, 0);
    }
    public static int Hotspot(int id) {
        Icon i; if (!GetIconInfo(LoadCursorW(IntPtr.Zero, (IntPtr)id), out i)) return -1;
        DeleteObject(i.Mask); DeleteObject(i.Colour); return i.X;
    }
}
'@
[Win]::SetProcessDPIAware() | Out-Null
$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen

$script:report = @(); $script:failed = 0
function Check($good, $what) {
    if (-not $good) { $script:failed++ }
    $line = "$(if ($good) { 'ok  ' } else { 'FAIL' }) $what"
    $script:report += $line
    Write-Host $line
}
function Shot($name) {
    $b = [System.Drawing.Bitmap]::new($screen.Width, $screen.Height)
    $g = [System.Drawing.Graphics]::FromImage($b)
    # Not CopyFromScreen: that leaves out see-through windows, and refuses the flag that adds them.
    $to = $g.GetHdc(); $from = [Win]::GetDC([IntPtr]::Zero)
    $copied = [Win]::BitBlt($to, 0, 0, $screen.Width, $screen.Height, $from, $screen.Left, $screen.Top, 0x40CC0020)
    [Win]::ReleaseDC([IntPtr]::Zero, $from) | Out-Null
    $g.ReleaseHdc($to)
    if (-not $copied) { throw 'no picture of the screen' }
    $g.Dispose()
    $b.Save((Join-Path $out "$name.png"))
    $b
}
# The middle and number of pixels near x, y that differ from an earlier picture.
function Changed($before, $after, $x, $y, $reach) {
    $n = 0; $sx = 0; $sy = 0
    for ($j = [Math]::Max(0, $y - $reach); $j -lt [Math]::Min($screen.Height, $y + $reach); $j += 2) {
        for ($i = [Math]::Max(0, $x - $reach); $i -lt [Math]::Min($screen.Width, $x + $reach); $i += 2) {
            if ($before.GetPixel($i, $j).ToArgb() -ne $after.GetPixel($i, $j).ToArgb()) { $n++; $sx += $i; $sy += $j }
        }
    }
    if ($n) { @{n = $n; x = [int]($sx / $n); y = [int]($sy / $n)} } else { @{n = 0; x = 0; y = 0} }
}
function Cats { @(Get-Process falcon-cat -ErrorAction SilentlyContinue) }

try {
    # Without a mouse Windows hides the pointer, and the cat with it. Mouse keys bring it back.
    $script:report += "     pointer before: $([Win]::Pointer())"
    $keys = [Win]::ShowPointer()
    Start-Sleep 1
    $script:report += "     with mouse keys ($keys): $([Win]::Pointer())"
    $normal = [Win]::Hotspot(32512)
    [Win]::SetCursorPos(300, 300) | Out-Null
    Start-Sleep 1
    $empty = Shot '0-empty'
    $front = [Win]::GetForegroundWindow()

    $setup = Get-ChildItem "$PSScriptRoot/../src-tauri/target/release/bundle/nsis/*.exe" | Select-Object -First 1
    Start-Process $setup.FullName '/S' -Wait
    $app = Join-Path $env:LOCALAPPDATA 'Falcon Cat\falcon-cat.exe'
    Check (Test-Path $app) "installs without questions"
    Start-Process $app
    $ready = $false
    for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
        Start-Sleep -Milliseconds 500
        $ready = [Win]::Hotspot(32512) -ne $normal
    }
    Check $ready "the arrow becomes a dot (after $($i / 2) s, hotspot $normal -> $([Win]::Hotspot(32512)))"
    Check ((Cats).Count -eq 2) "the cat and its guard are running ($((Cats).Count))"
    Start-Sleep 2
    $w = [Win]::FindWindowW([NullString]::Value, 'Falcon Cat')
    $r = [Win+Rect]::new(); [Win]::GetWindowRect($w, [ref]$r) | Out-Null
    Check ($r.L -eq $screen.Left -and $r.R -eq $screen.Right -and $r.T -eq $screen.Top -and $r.B -eq $screen.Bottom) "covers the desktop ($($r.L),$($r.T) - $($r.R),$($r.B))"
    $style = [Win]::GetStyle($w, -20).ToInt64()
    Check (($style -band 0x080800A8) -eq 0x080800A8) ('clicks go through, on top, never focused, not in Alt+Tab (0x{0:x})' -f $style)
    Check ([Win]::IsWindowVisible($w)) "is a visible window"
    Check ([Win]::GetForegroundWindow() -eq $front) "leaves the focus where it was"

    $script:report += "     pointer now: $([Win]::Pointer())"
    $a = Shot '1-start'
    $d = Changed $empty $a 300 300 160
    Check ($d.n -gt 300) "the cat is on the screen ($($d.n) at $($d.x),$($d.y))"
    $far = Changed $empty $a ($screen.Width - 200) 200 100
    Check ($far.n -eq 0) "and the rest of the screen is untouched ($($far.n))"

    [Win]::SetCursorPos(700, 450) | Out-Null
    Start-Sleep -Milliseconds 350
    (Shot '2-run').Dispose()
    Start-Sleep 3
    $b = Shot '3-arrived'
    $d = Changed $empty $b 700 450 160
    Check ($d.n -gt 300) "it runs after the pointer ($($d.n) at $($d.x),$($d.y))"
    $old = Changed $empty $b 300 300 100
    Check ($old.n -eq 0) "and leaves nothing behind ($($old.n))"

    [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 150
    [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 350
    (Shot '4-double').Dispose()

    Start-Process $app
    Start-Sleep 2
    Check ((Cats).Count -eq 2) "a second start does not make a second cat ($((Cats).Count))"

    $main = Cats | Sort-Object StartTime | Select-Object -First 1
    $cpu = $main.TotalProcessorTime.TotalSeconds
    Start-Sleep 5
    $main.Refresh()
    $script:report += "     idle: $([Math]::Round(($main.TotalProcessorTime.TotalSeconds - $cpu) * 20, 1))% of a core, $([Math]::Round($main.WorkingSet64 / 1MB)) MB, without WebView2"

    Stop-Process -Id $main.Id -Force
    Start-Sleep 2
    Check ([Win]::Hotspot(32512) -eq $normal) "after a crash the normal pointer comes back"
    Check ((Cats).Count -eq 0) "and nothing keeps running ($((Cats).Count))"

    if ($script:failed) {
        $env:FALCON_CAT_BROWSER_ARGS = '--remote-debugging-port=9222'
        $again = Start-Process $app -PassThru
        Start-Sleep 8
        $script:report += "     the page says: $(node "$PSScriptRoot/inspect.mjs" 2>&1)"
        $c = Shot '5-inspect'
        $script:report += "     on the screen then: $((Changed $empty $c 700 450 160).n) near, $((Changed $empty $c ($screen.Width - 200) 200 100).n) far"
        $w = [Win]::FindWindowW([NullString]::Value, 'Falcon Cat')
        [Win]::SetLayeredWindowAttributes($w, 0, 255, 2) | Out-Null
        Start-Sleep 1
        $c = Shot '6-layered'
        $script:report += "     with layered attributes: $((Changed $empty $c 700 450 160).n) near, $((Changed $empty $c ($screen.Width - 200) 200 100).n) far"
        Stop-Process -Id $again.Id -Force
        Start-Sleep 2
    }

    Start-Process (Join-Path $env:LOCALAPPDATA 'Falcon Cat\uninstall.exe') '/S' -Wait
    Start-Sleep 3
    Check (-not (Test-Path $app)) "uninstalls"
} catch {
    Check $false "stopped: $_ $($_.ScriptStackTrace)"
}

$level = if ($script:failed) { 'error' } else { 'notice' }
Write-Host "::$level title=Smoke test::$($script:report -join '%0A')"
exit [Math]::Min(1, $script:failed)
