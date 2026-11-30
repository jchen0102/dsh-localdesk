import AppKit
import Foundation

// LocalDeskIsland: a borderless always-on-top pill fed by the dsh-localdesk
// host snapshot. It hides itself when the snapshot stops arriving, so it is
// only visible while DSH is running.

struct Snapshot: Decodable {
    struct Stats: Decodable {
        let items: Int?
        let running: Int?
        let waiting: Int?
        let changed: Int?
        let review: Int?
        let executing: Int?
        let apps: Int?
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

func loadSnapshot() -> Snapshot? {
    guard let data = try? Data(contentsOf: snapshotURL) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
}

func localizedStatus(_ status: String?) -> String {
    switch status {
    case "running": return "运行中"
    case "waiting": return "等待"
    case "changed": return "有变动"
    case "idle": return "空闲"
    case "done": return "完成"
    case "failed": return "失败"
    case "scheduled": return "已计划"
    default: return status ?? ""
    }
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

final class IslandView: NSView {
    var snapshot: Snapshot? {
        didSet { rebuildRows() }
    }
    private(set) var expanded = false
    var onHideForHour: (() -> Void)?
    var onShowNow: (() -> Void)?
    private var rows: [Snapshot.Item] = []
    private var downPoint: NSPoint?

    let collapsedSize = NSSize(width: 282, height: 34)
    var onResize: ((CGFloat) -> Void)?

    override var isFlipped: Bool { true }

    func expandedSize() -> CGFloat {
        let count = CGFloat(min(rows.count, 5))
        return 34 + count * 24 + 26
    }

    private func rebuildRows() {
        rows = Array((snapshot?.items ?? []).prefix(5))
        if expanded { onResize?(expandedSize()) }
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        let body = bounds.insetBy(dx: 1, dy: 1)
        let path = NSBezierPath(roundedRect: body, xRadius: 15, yRadius: 15)
        NSColor.windowBackgroundColor.setFill()
        path.fill()
        NSColor.separatorColor.withAlphaComponent(0.7).setStroke()
        path.lineWidth = 1
        path.stroke()

        guard let snap = snapshot else { return }
        if expanded { drawExpanded(snap) } else { drawCollapsed(snap) }
    }

    private func drawCollapsed(_ snap: Snapshot) {
        let dot = NSRect(x: 15, y: bounds.midY - 3.5, width: 7, height: 7)
        let dotPath = NSBezierPath(ovalIn: dot)
        let status = (snap.stats.running ?? 0) > 0 ? "running" : (snap.stats.changed ?? 0) > 0 ? "changed" : "idle"
        statusColor(status).setFill()
        dotPath.fill()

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
        if metrics.isEmpty, let changed = snap.stats.changed, changed > 0 { metrics.append(("有变动", changed)) }
        if metrics.isEmpty { metrics.append(("条目", snap.stats.items ?? 0)) }
        for (index, metric) in metrics.enumerated() {
            if index > 0 { part("  ·  ", .tertiaryLabelColor) }
            part("\(metric.1) ", .labelColor, .semibold)
            part(metric.0, .secondaryLabelColor)
        }
        let height = text.size().height
        text.draw(at: NSPoint(x: 30, y: (bounds.height - height) / 2))
    }

    private func drawExpanded(_ snap: Snapshot) {
        let header = NSMutableAttributedString(string: "我的工作台", attributes: [
            .font: NSFont.systemFont(ofSize: 12, weight: .semibold),
            .foregroundColor: NSColor.labelColor,
        ])
        header.draw(at: NSPoint(x: 15, y: 10))
        let total = NSAttributedString(string: "\(snap.stats.items ?? 0) 条", attributes: [
            .font: NSFont.systemFont(ofSize: 10.5),
            .foregroundColor: NSColor.secondaryLabelColor,
        ])
        total.draw(at: NSPoint(x: bounds.width - 15 - total.size().width, y: 11))

        let top: CGFloat = 34
        for (index, item) in rows.enumerated() {
            let y = top + CGFloat(index) * 24
            let dot = NSRect(x: 15, y: y + 8, width: 6, height: 6)
            statusColor(item.status).setFill()
            NSBezierPath(ovalIn: dot).fill()

            let title = NSAttributedString(string: item.title, attributes: [
                .font: NSFont.systemFont(ofSize: 12),
                .foregroundColor: NSColor.labelColor,
            ])
            let maxWidth = bounds.width - 100
            let drawn = title.size().width > maxWidth ? NSAttributedString(string: String(item.title.prefix(28)) + "…", attributes: [
                .font: NSFont.systemFont(ofSize: 12),
                .foregroundColor: NSColor.labelColor,
            ]) : title
            drawn.draw(at: NSPoint(x: 27, y: y + 4))

            let sideLabel = item.needsReview == true ? "待 review" : localizedStatus(item.status)
            let side = NSAttributedString(string: sideLabel, attributes: [
                .font: NSFont.systemFont(ofSize: 10.5),
                .foregroundColor: NSColor.secondaryLabelColor,
            ])
            side.draw(at: NSPoint(x: bounds.width - 15 - side.size().width, y: y + 5))
        }

        let hint = NSAttributedString(string: "点条目打开 · 右键退出", attributes: [
            .font: NSFont.systemFont(ofSize: 10),
            .foregroundColor: NSColor.tertiaryLabelColor,
        ])
        hint.draw(at: NSPoint(x: 15, y: bounds.height - 18))
    }

    override func mouseDown(with event: NSEvent) {
        downPoint = event.locationInWindow
    }

    override func mouseDragged(with event: NSEvent) {
        window?.performDrag(with: event)
    }

    override func mouseUp(with event: NSEvent) {
        guard let down = downPoint else { return }
        downPoint = nil
        let moved = hypot(event.locationInWindow.x - down.x, event.locationInWindow.y - down.y)
        if moved > 4 { return }
        let p = convert(event.locationInWindow, from: nil)

        if expanded {
            let index = Int((p.y - 34) / 24)
            if index >= 0, index < rows.count {
                perform(row: rows[index])
            }
            expanded = false
            onResize?(collapsedSize.height)
            needsDisplay = true
            return
        }
        expanded = true
        onResize?(expandedSize())
        needsDisplay = true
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

    private func perform(row: Snapshot.Item) {
        if let jump = row.jump {
            if jump.kind == "app", let app = jump.app {
                openApp(app)
                return
            }
            if jump.kind == "url", let raw = jump.url, let url = URL(string: raw) {
                NSWorkspace.shared.open(url)
                return
            }
        }
        openApp("DeepSeek Harness")
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var view: IslandView!
    private var timer: Timer?
    private var hiddenUntil: Date?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let size = NSSize(width: 236, height: 34)
        let screen = NSScreen.main ?? NSScreen.screens[0]
        let frame = NSRect(
            x: screen.visibleFrame.midX - size.width / 2,
            y: screen.visibleFrame.maxY - size.height - 8,
            width: size.width,
            height: size.height
        )
        window = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .floating
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.contentView = nil

        view = IslandView(frame: NSRect(origin: .zero, size: size))
        view.onHideForHour = { [weak self] in
            self?.hiddenUntil = Date().addingTimeInterval(3600)
            self?.hideWindow()
        }
        view.onShowNow = { [weak self] in
            self?.hiddenUntil = nil
            self?.showWindow()
        }
        view.onResize = { [weak self] height in
            guard let self, let window = self.window else { return }
            var f = window.frame
            f.origin.y = f.maxY - height
            f.size.height = height
            window.setFrame(f, display: true)
        }
        window.contentView = view
        window.alphaValue = 0
        window.orderFrontRegardless()
        if ProcessInfo.processInfo.environment["LOCALDESK_DEBUG"] != nil {
            FileHandle.standardError.write("frame=\(frame) visible=\(screen.visibleFrame)\n".data(using: .utf8)!)
        }

        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.refresh()
        }
    }

    private func hideWindow() {
        window.alphaValue = 0
        window.ignoresMouseEvents = true
    }

    private func showWindow() {
        window.alphaValue = 1
        window.ignoresMouseEvents = false
        window.orderFrontRegardless()
        if ProcessInfo.processInfo.environment["LOCALDESK_DEBUG"] != nil {
            FileHandle.standardError.write("show visible=\(window.isVisible) alpha=\(window.alphaValue) frame=\(window.frame)\n".data(using: .utf8)!)
        }
    }

    private func refresh() {
        if let until = hiddenUntil, until > Date() {
            hideWindow()
            return
        }
        let front = NSWorkspace.shared.frontmostApplication?.localizedName ?? "nil"
        if ProcessInfo.processInfo.environment["LOCALDESK_DEBUG"] != nil {
            FileHandle.standardError.write("front=\(front)\n".data(using: .utf8)!)
        }
        // When DSH itself is frontmost the in-page island is already visible.
        if front == "DeepSeek Harness" {
            hideWindow()
            return
        }
        if ProcessInfo.processInfo.environment["LOCALDESK_DEBUG"] != nil {
            let exists = FileManager.default.fileExists(atPath: snapshotURL.path)
            FileHandle.standardError.write("refresh exists=\(exists) url=\(snapshotURL.path)\n".data(using: .utf8)!)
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
        showWindow()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
