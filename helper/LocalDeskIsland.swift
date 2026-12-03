import AppKit
import Foundation

// LocalDeskIsland: a borderless always-on-top pill fed by the dsh-localdesk
// host snapshot. Clicking it asks DSH to open the desk panel and brings DSH
// forward; there is no second card in the external window.

struct Snapshot: Decodable {
    struct Stats: Decodable {
        let items: Int?
        let running: Int?
        let executing: Int?
        let apps: Int?
        let waiting: Int?
        let changed: Int?
        let review: Int?
    }
    struct Jump: Decodable {
        let kind: String?
        let app: String?
        let sessionId: String?
        let url: String?
    }
    struct Item: Decodable {
        let id: String
        let title: String
        let kind: String?
        let source: String?
        let status: String?
        let statusText: String?
        let changedAt: Double?
        let needsReview: Bool?
        let jump: Jump?
    }
    let schema: Int
    let at: Double
    let stats: Stats
    let items: [Item]
}

let home = FileManager.default.homeDirectoryForCurrentUser
let snapshotURL: URL = {
    if let override = ProcessInfo.processInfo.environment["LOCALDESK_SNAPSHOT"], !override.isEmpty {
        return URL(fileURLWithPath: override)
    }
    return home.appendingPathComponent("Library/Application Support/dsh-localdesk/status.json")
}()

let requestURL = home.appendingPathComponent("Library/Application Support/dsh-localdesk/open-request")

func loadSnapshot() -> Snapshot? {
    guard let data = try? Data(contentsOf: snapshotURL) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
}

func statusColor(_ status: String?) -> NSColor {
    switch status {
    case "running": return .systemGreen
    case "waiting": return .systemOrange
    case "changed": return .systemBlue
    case "failed": return .systemRed
    default: return NSColor.secondaryLabelColor
    }
}

func openApp(_ name: String) {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    task.arguments = ["-a", name]
    try? task.run()
}

func requestDeskOpen() {
    let dir = requestURL.deletingLastPathComponent()
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let payload = "\(Date().timeIntervalSince1970)"
    try? Data(payload.utf8).write(to: requestURL, options: [.atomic])
    try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: requestURL.path)
}

private func pillFill() -> NSColor {
    NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor(calibratedWhite: 0.17, alpha: 0.99) : NSColor(calibratedWhite: 1.0, alpha: 0.99)
    }
}

private func hairline() -> NSColor {
    NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor.white.withAlphaComponent(0.10) : NSColor.black.withAlphaComponent(0.08)
    }
}

final class IslandView: NSView {
    var snapshot: Snapshot? {
        didSet { needsDisplay = true }
    }
    var onOpenDesk: (() -> Void)?
    var onHideForHour: (() -> Void)?
    var onShowNow: (() -> Void)?
    private var downPoint: NSPoint?

    let collapsedSize = NSSize(width: 282, height: 34)

    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func draw(_ dirtyRect: NSRect) {
        let body = bounds.insetBy(dx: 1, dy: 1)
        let path = NSBezierPath(roundedRect: body, xRadius: 15, yRadius: 15)
        pillFill().setFill()
        path.fill()
        hairline().setStroke()
        path.lineWidth = 1
        path.stroke()

        guard let snap = snapshot else { return }
        drawCollapsed(snap)
    }

    private func collapsedText(_ snap: Snapshot) -> NSAttributedString {
        let text = NSMutableAttributedString()
        func part(_ value: String, _ color: NSColor, _ weight: NSFont.Weight = .regular) {
            text.append(NSAttributedString(string: value, attributes: [
                .font: NSFont.systemFont(ofSize: 12, weight: weight),
                .foregroundColor: color,
            ]))
        }
        var metrics: [(String, Int)] = []
        if let review = snap.stats.review, review > 0 { metrics.append(("待 review", review)) }
        if let executing = snap.stats.executing, executing > 0 { metrics.append(("执行中", executing)) }
        if let waiting = snap.stats.waiting, waiting > 0 { metrics.append(("等我", waiting)) }
        if metrics.isEmpty, let apps = snap.stats.apps, apps > 0 { metrics.append(("应用", apps)) }
        if metrics.isEmpty { metrics.append(("工作台", 0)) }
        for (index, metric) in metrics.enumerated() {
            if index > 0 { part("  ·  ", .tertiaryLabelColor) }
            if metric.1 > 0 {
                part("\(metric.1) ", .labelColor, .semibold)
                part(metric.0, .secondaryLabelColor)
            } else {
                part(metric.0, .secondaryLabelColor)
            }
        }
        return text
    }

    func preferredWidth() -> CGFloat {
        guard let snapshot else { return 282 }
        return min(360, max(196, ceil(collapsedText(snapshot).size().width + 45)))
    }

    private func drawCollapsed(_ snap: Snapshot) {
        let dot = NSRect(x: 15, y: bounds.midY - 3.5, width: 7, height: 7)
        let review = (snap.stats.review ?? 0) > 0
        let waiting = (snap.stats.waiting ?? 0) > 0
        let executing = (snap.stats.executing ?? 0) > 0
        statusColor(review || waiting ? "waiting" : executing ? "running" : "idle").setFill()
        NSBezierPath(ovalIn: dot).fill()

        let text = collapsedText(snap)
        let height = text.size().height
        text.draw(at: NSPoint(x: 30, y: (bounds.height - height) / 2))
    }

    override func mouseDown(with event: NSEvent) {
        downPoint = event.locationInWindow
    }

    override func mouseUp(with event: NSEvent) {
        guard let down = downPoint else { return }
        downPoint = nil
        let moved = hypot(event.locationInWindow.x - down.x, event.locationInWindow.y - down.y)
        if moved > 4 { return }
        onOpenDesk?()
    }

    override func rightMouseDown(with event: NSEvent) {
        let menu = NSMenu()
        let hide = NSMenuItem(title: "隐藏 1 小时", action: #selector(hideForHour), keyEquivalent: "")
        hide.target = self
        menu.addItem(hide)
        let show = NSMenuItem(title: "立即显示", action: #selector(showNow), keyEquivalent: "")
        show.target = self
        menu.addItem(show)
        menu.addItem(NSMenuItem.separator())
        let quit = NSMenuItem(title: "退出（登录后恢复）", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(quit)
        NSMenu.popUpContextMenu(menu, with: event, for: self)
    }

    @objc private func hideForHour() {
        onHideForHour?()
    }

    @objc private func showNow() {
        onShowNow?()
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var view: IslandView!
    private var timer: Timer?
    private var hiddenUntil: Date?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let screen = NSScreen.screens.first ?? NSScreen.main ?? NSScreen.screens[0]
        let size = NSSize(width: 282, height: 34)
        let frame = NSRect(
            x: screen.visibleFrame.midX - size.width / 2,
            y: screen.visibleFrame.maxY - size.height - 6,
            width: size.width,
            height: size.height
        )
        window = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .floating
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        view = IslandView(frame: NSRect(origin: .zero, size: size))
        view.onOpenDesk = {
            requestDeskOpen()
            openApp("DeepSeek Harness")
        }
        view.onHideForHour = { [weak self] in
            self?.hiddenUntil = Date().addingTimeInterval(3600)
            self?.hideWindow()
        }
        view.onShowNow = { [weak self] in
            self?.hiddenUntil = nil
            self?.showWindow()
        }
        window.contentView = view
        window.alphaValue = 0
        window.orderFrontRegardless()

        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.refresh()
        }
    }

    private func refresh() {
        if let until = hiddenUntil, until > Date() {
            hideWindow()
            return
        }
        let front = NSWorkspace.shared.frontmostApplication?.localizedName ?? "nil"
        if front == "DeepSeek Harness" {
            hideWindow()
            return
        }
        guard let snap = loadSnapshot() else {
            view.snapshot = nil
            hideWindow()
            return
        }
        let age = Date().timeIntervalSince1970 * 1000 - snap.at
        if age > 12_000 {
            view.snapshot = nil
            hideWindow()
            return
        }
        view.snapshot = snap
        resizeWindow(to: view.preferredWidth())
        showWindow()
    }

    private func resizeWindow(to width: CGFloat) {
        guard let window else { return }
        if abs(window.frame.width - width) < 0.5 { return }
        let visible = (NSScreen.screens.first ?? NSScreen.main ?? NSScreen.screens[0]).visibleFrame
        var frame = window.frame
        frame.size.width = width
        frame.origin.x = visible.midX - width / 2
        window.setFrame(frame, display: true)
        view.frame = NSRect(origin: .zero, size: frame.size)
    }

    private func hideWindow() {
        window.alphaValue = 0
        window.ignoresMouseEvents = true
    }

    private func showWindow() {
        window.alphaValue = 1
        window.ignoresMouseEvents = false
        window.orderFrontRegardless()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
