// Starts the real thing on a real Mac, moves the mouse and looks at the screen: smoke.swift <app> <out>
import AppKit

let app = CommandLine.arguments[1], out = CommandLine.arguments[2]
var report: [String] = [], failed = 0
func check(_ good: Bool, _ what: String) {
    if !good { failed += 1 }
    report.append((good ? "ok   " : "FAIL ") + what)
    print(report.last!)
}
@discardableResult func run(_ path: String, _ arguments: [String]) -> String {
    let p = Process(), pipe = Pipe()
    p.executableURL = URL(fileURLWithPath: path)
    p.arguments = arguments
    p.standardOutput = pipe
    try! p.run()
    let said = pipe.fileHandleForReading.readDataToEndOfFile()
    p.waitUntilExit()
    return String(decoding: said, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
}
func wait(_ s: Double) { RunLoop.current.run(until: Date(timeIntervalSinceNow: s)) }
func shot(_ name: String) -> NSBitmapImageRep {
    run("/usr/sbin/screencapture", ["-x", "\(out)/\(name).png"])
    return NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: "\(out)/\(name).png")))!
}
let wide = CGDisplayBounds(CGMainDisplayID())
// How many places within reach of a point differ between two pictures.
func changed(_ a: NSBitmapImageRep, _ b: NSBitmapImageRep, _ x: Int, _ y: Int, _ reach: Int) -> Int {
    let k = Double(a.pixelsWide) / wide.width
    var n = 0
    for j in stride(from: max(0, y - reach), to: min(Int(wide.height), y + reach), by: 2) {
        for i in stride(from: max(0, x - reach), to: min(Int(wide.width), x + reach), by: 2) {
            let (px, py) = (Int(Double(i) * k), Int(Double(j) * k))
            guard let p = a.colorAt(x: px, y: py), let q = b.colorAt(x: px, y: py) else { continue }
            if abs(p.redComponent - q.redComponent) + abs(p.greenComponent - q.greenComponent) + abs(p.blueComponent - q.blueComponent) > 0.1 { n += 1 }
        }
    }
    return n
}
func pids() -> [String] { run("/usr/bin/pgrep", ["-x", "falcon-cat"]).split(separator: "\n").map(String.init) }
func windows() -> [[String: Any]] {
    let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], 0) as! [[String: Any]]
    return all.filter { pids().contains("\($0["kCGWindowOwnerPID"] as! Int)") }
}
let move = { (x: Int, y: Int) in _ = CGWarpMouseCursorPosition(CGPoint(x: x, y: y)) }

report.append("     screen \(Int(wide.width)) x \(Int(wide.height)), \(ProcessInfo.processInfo.operatingSystemVersionString)")
move(400, 400)
wait(1)
let empty = shot("0-empty"), front = NSWorkspace.shared.frontmostApplication?.localizedName
run("/usr/bin/open", [app])
for _ in 0..<60 where windows().isEmpty { wait(0.5) }
wait(5)
let cat = windows().first
let bounds = (cat?["kCGWindowBounds"] as? [String: Double]) ?? [:]
check(bounds["Width"] == wide.width && bounds["Height"] == wide.height && bounds["X"] == 0 && bounds["Y"] == 0, "covers the screen (\(bounds))")
check((cat?["kCGWindowLayer"] as? Int) == 1000, "above everything (layer \(cat?["kCGWindowLayer"] ?? "none"))")
check(NSWorkspace.shared.frontmostApplication?.localizedName == front, "leaves the focus where it was (\(front ?? "nobody"))")
let a = shot("1-start")
check(changed(empty, a, 400, 400, 160) > 300, "the cat is on the screen (\(changed(empty, a, 400, 400, 160)))")
check(changed(empty, a, Int(wide.width) - 200, 300, 80) == 0, "and the rest of the screen is untouched (\(changed(empty, a, Int(wide.width) - 200, 300, 80)))")
move(800, 500)
wait(0.4)
_ = shot("2-run")
wait(3)
let b = shot("3-arrived")
check(changed(empty, b, 800, 500, 160) > 300, "it runs after the pointer (\(changed(empty, b, 800, 500, 160)))")
check(changed(empty, b, 400, 400, 100) == 0, "and leaves nothing behind (\(changed(empty, b, 400, 400, 100)))")
run("/usr/bin/open", [app])
wait(2)
check(pids().count == 1, "there is one cat (\(pids().count))")
report.append("     \(run("/bin/ps", ["-o", "%cpu,rss", "-p", pids().first ?? "0"]).replacingOccurrences(of: "\n", with: " "))")
for pid in pids() { run("/bin/kill", ["-9", pid]) }
wait(2)
check(windows().isEmpty, "gone when it is stopped")
print("::\(failed > 0 ? "error" : "notice") title=Smoke test::\(report.joined(separator: "%0A"))")
exit(failed > 0 ? 1 : 0)
