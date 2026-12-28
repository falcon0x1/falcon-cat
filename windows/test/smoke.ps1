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
    [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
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
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
    [StructLayout(LayoutKind.Sequential)] public struct Cursor { public int Size, Flags; public IntPtr Handle; public int X, Y; }
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref Cursor c);
    public static string Pointer() {
        var c = new Cursor { Size = Marshal.SizeOf<Cursor>() }; bool ok = GetCursorInfo(ref c);
        return ok + ", flags " + c.Flags + ", handle " + c.Handle + ", at " + c.X + "," + c.Y;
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
    # Without a mouse Windows hides the pointer, and the cat hides with it: tell it not to.
    $env:FALCON_CAT_WITHOUT_MOUSE = '1'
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
    # Mostly 7 seconds, but the very first start of WebView2 on a machine has taken over 30.
    for ($i = 0; $i -lt 180 -and -not $ready; $i++) {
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

    # A window of another program, with room above it. The cat goes up there when it feels like it.
    $form = 'Add-Type -AssemblyName System.Windows.Forms; $f = [System.Windows.Forms.Form]@{ Text = "Perch"; StartPosition = "Manual"; Left = 200; Top = 300; Width = 640; Height = 300 }; $f.Add_Shown({ $f.Activate() }); [System.Windows.Forms.Application]::Run($f)'
    $other = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($form)))
    for ($i = 0; $i -lt 40 -and [Win]::FindWindowW([NullString]::Value, 'Perch') -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500 }
    $perch = [Win]::FindWindowW([NullString]::Value, 'Perch')
    [Win]::ShowWindow($perch, 5) | Out-Null
    [Win]::SetForegroundWindow($perch) | Out-Null
    Start-Sleep 2
    $script:report += "     the window in use is ours: $([Win]::GetForegroundWindow() -eq $perch)"
    $up = 0
    for ($try = 0; $try -lt 5 -and $up -lt 200; $try++) {
        [Win]::SetCursorPos(600 + 20 * $try, 690) | Out-Null
        for ($i = 0; $i -lt 5 -and $up -lt 200; $i++) {
            Start-Sleep 2
            $now = Shot '4-perch'
            # Anywhere along the top of it.
            $up = 0; $where = 0
            foreach ($x in 240, 320, 400, 480, 560, 640, 720, 800) {
                $n = (Changed $empty $now $x 245 40).n
                if ($n -gt 100) { $where = $x }
                $up += $n
            }
            $now.Dispose()
        }
    }
    Check ($up -ge 200) "it goes to sit on a window ($up near $where, try $try)"
    Stop-Process -Id $other.Id -Force
    Start-Sleep 2

    $main = Cats | Sort-Object StartTime | Select-Object -First 1
    $cpu = $main.TotalProcessorTime.TotalSeconds
    Start-Sleep 5
    $main.Refresh()
    $script:report += "     idle: $([Math]::Round(($main.TotalProcessorTime.TotalSeconds - $cpu) * 20, 1))% of a core, $([Math]::Round($main.WorkingSet64 / 1MB)) MB, without WebView2"

    Stop-Process -Id $main.Id -Force
    Start-Sleep 2
    Check ([Win]::Hotspot(32512) -eq $normal) "after a crash the normal pointer comes back"
    Check ((Cats).Count -eq 0) "and nothing keeps running ($((Cats).Count))"

    # The dot has to be there every time, not just most times.
    $dots = 0
    foreach ($try in 1..6) {
        $again = Start-Process $app -PassThru
        for ($i = 0; $i -lt 40 -and [Win]::Hotspot(32512) -eq $normal; $i++) { Start-Sleep -Milliseconds 250 }
        Start-Sleep 1
        if ([Win]::Hotspot(32512) -ne $normal) { $dots++ }
        Stop-Process -Id $again.Id -Force
        Start-Sleep 2
    }
    Check ($dots -eq 6) "the dot is there on every start ($dots of 6)"

    & {
        $env:FALCON_CAT_BROWSER_ARGS = '--remote-debugging-port=9222'
        $again = Start-Process $app -PassThru
        Start-Sleep 8
        $script:report += "     the page says: $(node "$PSScriptRoot/inspect.mjs" 2>&1)"
        $c = Shot '5-inspect'
        $script:report += "     on the screen then: $((Changed $empty $c 700 450 160).n) near, $((Changed $empty $c ($screen.Width - 200) 200 100).n) far"
        # The settings panel: opens, has the cat on it, does what a real click says, and goes away again.
        $seat = "$(node "$PSScriptRoot/inspect.mjs" panel 2>&1)"
        $script:report += "     the panel: $seat"
        (Shot '7-panel').Dispose()
        $p = $seat | ConvertFrom-Json
        $w = [Win]::FindWindowW([NullString]::Value, 'Falcon Cat settings')
        $r = [Win+Rect]::new(); [Win]::GetWindowRect($w, [ref]$r) | Out-Null
        Check ([Win]::IsWindowVisible($w) -and $r.L -ge 0 -and $r.R -le $screen.Right -and $r.B -le $screen.Bottom) "opens the settings panel ($($r.L),$($r.T) - $($r.R),$($r.B))"
        $name, $cx, $cy, $fits = "$(node "$PSScriptRoot/inspect.mjs" title 2>&1)".Split(' ')
        Check ($fits -eq 'fits') "everything in it fits ($fits)"
        [Win]::SetCursorPos($p.x + [int]$cx, $p.y + [int]$cy) | Out-Null
        Start-Sleep -Milliseconds 500
        [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
        Start-Sleep 2
        $now = "$(node "$PSScriptRoot/inspect.mjs" title 2>&1)".Split(' ')[0]
        (Shot '8-panel-click').Dispose()
        Check ($now -eq 'Marmalade') "a click in it chooses another cat ($name -> $now)"
        [Win]::SetCursorPos(60, 400) | Out-Null
        [Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
        Start-Sleep 2
        Check (-not [Win]::IsWindowVisible($w)) "and a click elsewhere closes it"

        # Ctrl+Alt+K hides it and brings it back.
        $key = { foreach ($k in 17, 18, 75) { [Win]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }; foreach ($k in 75, 18, 17) { [Win]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }; Start-Sleep 2 }
        & $key
        $off = [Win]::Hotspot(32512) -eq $normal
        & $key
        Check ($off -and [Win]::Hotspot(32512) -ne $normal) "Ctrl+Alt+K hides the cat and brings it back"

        # A surprise, which needs to know where the screen is free. The mouse has to rest, but not for long.
        $said = Join-Path $out 'box.txt'
        $asks = Start-Process node -PassThru -NoNewWindow -RedirectStandardOutput $said -ArgumentList "`"$PSScriptRoot/inspect.mjs`"", 'box'
        for ($i = 0; $i -lt 24 -and -not $asks.HasExited; $i++) {
            [Win]::SetCursorPos(500 + 30 * ($i % 2), 500) | Out-Null
            for ($j = 0; $j -lt 12 -and -not $asks.HasExited; $j++) { Start-Sleep -Milliseconds 500 }
        }
        $box = "$(Get-Content $said -ErrorAction SilentlyContinue)"
        (Shot '6-box').Dispose()
        Check ($box.StartsWith('box')) "brings a cardboard box ($box)"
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
