// A small Wayland app that writes down the pointer events it receives.
import Gdk from 'gi://Gdk?version=3.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=3.0';

const file = `${GLib.getenv('TEST_OUT')}/client.txt`;
let text = '';
const log = s => {
    text += `${s}\n`;
    GLib.file_set_contents(file, text);
};

Gtk.init(null);
const win = new Gtk.Window({title: 'client', default_width: 700, default_height: 450});
const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
const target = new Gtk.Button({label: 'click target'});
const hider = new Gtk.Button({label: 'hides the pointer'});
box.pack_start(target, true, true, 0);
box.pack_start(hider, true, true, 0);
win.add(box);

const setCursor = name => {
    const cursor = name ? Gdk.Cursor.new_from_name(Gdk.Display.get_default(), name) : null;
    win.get_window().set_cursor(cursor);
};
target.connect('enter-notify-event', () => {
    log('enter');
    return false;
});
target.connect('clicked', () => log('clicked'));
hider.connect('enter-notify-event', () => {
    setCursor('none');
    log('blank');
    return false;
});
hider.connect('leave-notify-event', () => {
    setCursor(null);
    log('unblank');
    return false;
});
win.connect('destroy', () => Gtk.main_quit());
win.show_all();
log('shown');
Gtk.main();
