#!/bin/bash
# ./install.sh            install Falcon Cat for this user and switch it on
# ./install.sh --remove   switch it off and uninstall it
set -euo pipefail
uuid=falcon-cat@local
here=$(cd "$(dirname "$0")" && pwd)

# Edit the list of enabled extensions without disturbing the others.
set_enabled() {
    python3 - "$uuid" "$1" <<'E'
import ast, subprocess, sys
uuid, want = sys.argv[1], sys.argv[2] == "yes"
get = lambda key: subprocess.run(["gsettings", "get", "org.gnome.shell", key], check=True, capture_output=True, text=True).stdout.strip()
current = ast.literal_eval(get("enabled-extensions").removeprefix("@as "))
new = [u for u in current if u != uuid] + ([uuid] if want else [])
if new != current:
    subprocess.run(["gsettings", "set", "org.gnome.shell", "enabled-extensions", str(new)], check=True)
if want and get("disable-user-extensions") == "true":
    print("Note: extensions are switched off globally. Turn them on in the Extensions app to see the cat.")
E
}

if [ "${1:-}" = "--remove" ]; then
    set_enabled no
    # The shell does not know an extension yet if you never logged in again after installing it.
    installed=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid
    gnome-extensions uninstall "$uuid" 2>/dev/null || true
    if [ -d "$installed" ]; then gio trash "$installed"; fi
    echo "Falcon Cat is gone. Your normal pointer is back."
    exit 0
fi

major=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
if ! grep -q "\"$major\"" "$here/$uuid/metadata.json"; then
    echo "Falcon Cat is made for GNOME 50; this is GNOME $major. Not installing." >&2
    exit 1
fi

build=$(mktemp -d)
gnome-extensions pack "$here/$uuid" --force --out-dir "$build" \
    --extra-source=animals.js --extra-source=brain.js --extra-source=coats.js --extra-source=dot.js \
    --extra-source=effects.js --extra-source=falcon.js --extra-source=overlay.js --extra-source=panel.js --extra-source=pictures.js --extra-source=pixel.js --extra-source=pointers.js \
    --extra-source=props.js --extra-source=rig.js --extra-source=scene.js --extra-source=shapes.js --extra-source=sounds.js --extra-source=surprises.js \
    --extra-source=icons --extra-source=sounds
gnome-extensions install --force "$build/$uuid.shell-extension.zip"
set_enabled yes
echo "Installed. Log out and back in once, and the cat will be there."
