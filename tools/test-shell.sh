#!/bin/bash
# tools/test-shell.sh [scenario...]     (default: all of them at once)
# Runs the extension in throwaway headless GNOME Shells, each with its own home, D-Bus and
# settings, drives it with a virtual mouse (tools/driver/extension.js) and reports.
# Your own session is not touched. Screenshots stay in the folder printed at the end.
here=$(cd "$(dirname "$0")/.." && pwd)
root=$(mktemp -d "${TMPDIR:-/tmp}/falcon-cat-test.XXXXXX") # new every time, never deleted here

run() {
    local work=$root/$1 ext=$root/$1/home/.local/share/gnome-shell/extensions
    mkdir -p "$ext" "$work/home/.config/glib-2.0/settings" "$work/out" "$work/run"
    chmod 700 "$work/run"
    cp -r "$here/falcon-cat@local" "$ext/"
    cp -r "$here/tools/driver" "$ext/driver@test"
    cat > "$work/home/.config/glib-2.0/settings/keyfile" <<'E'
[org/gnome/shell]
enabled-extensions=['falcon-cat@local', 'driver@test']
welcome-dialog-last-shown-version='999'
E
    env -i PATH=/usr/bin:/bin LANG=C.UTF-8 HOME="$work/home" \
        XDG_CONFIG_HOME="$work/home/.config" XDG_DATA_HOME="$work/home/.local/share" \
        XDG_CACHE_HOME="$work/home/.cache" XDG_STATE_HOME="$work/home/.state" XDG_RUNTIME_DIR="$work/run" \
        GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_TYPE=wayland \
        GTK_A11Y=none NO_AT_BRIDGE=1 TEST_OUT="$work/out" TEST_SCENARIO="$1" \
        timeout "${LIMIT:-55}" dbus-run-session -- bash -c '
            export DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS WAYLAND_DISPLAY=falconcat-test
            exec gnome-shell --headless --no-x11 --wayland-display $WAYLAND_DISPLAY --virtual-monitor '"${SIZE:-1600x900}" \
        > "$work/out/shell.log" 2>&1 || echo "FAIL shell exit code $?" >> "$work/out/report.txt"
}

scenarios=("$@")
[ $# -eq 0 ] && scenarios=(input idle breaks care wake lifecycle shapes play jokes gaits stories stories2 stories3 cup panel panel2 panelspeed falcon goat pixel pixelbox scroll wheel speed power)
for s in "${scenarios[@]}"; do run "$s" & done
wait

status=0
for s in "${scenarios[@]}"; do
    out=$root/$s/out
    echo "== $s"
    cat "$out/report.txt"
    grep -nE "falcon-cat@|JS ERROR|JS WARNING|overlay.js|brain.js|panel.js|pictures.js|rig.js|wheel.js|breaks.js|care.js|skits.js|falcon.js|disposed|St-CRITICAL" "$out/shell.log" && status=1
    { grep -q "^FAIL" "$out/report.txt" || ! grep -q "^DONE" "$out/report.txt"; } && status=1
done
echo "output: $root"
[ $status -eq 0 ] && echo "ALL PASSED" || echo "PROBLEMS FOUND"
exit $status
