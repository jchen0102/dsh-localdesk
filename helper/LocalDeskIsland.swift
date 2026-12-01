import AppKit
import Foundation

// LocalDeskIsland: a borderless always-on-top pill fed by the dsh-localdesk
// host snapshot. Collapsed it is a small pill; clicked it becomes the same
// compact card as the in-page island. It hides itself when DSH is frontmost
// (the in-page island takes over) or when the snapshot stops arriving.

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

func kindLabel(_ item: Snapshot.Item) -> String {
    if item.source == "myflicker" { return "MyFlicker" }
    switch item.kind {
    case "session": return "会话"
    case "job": return "作业"
    case "schedule": return "定时"
    case "goal": return "目标"
    case "task": return "团队"
    case "kim": return "Kim 未读"
    case "codex": return "Codex"
    case "file": return "应用数据"
    case "app": return "应用"
    case "process": return "本机应用"
    case "channel": return "微信"
    default: return "条目"
    }
}

func openApp(_ name: String) {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    task.arguments = ["-a", name]
    try? task.run()
}

private func drawText(
    _ value: String,
    _ rect: NSRect,
    size: CGFloat,
    weight: NSFont.Weight = .regular,
    color: NSColor = .labelColor,
    align: NSTextAlignment = .left
) {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byTruncatingTail
    style.alignment = align
    let attrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: size, weight: weight),
        .foregroundColor: color,
        .paragraphStyle: style,
    ]
    NSAttributedString(string: value, attributes: attrs)
        .draw(with: rect, options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine])
}

private func cardFill() -> NSColor {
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
        didSet { rebuild() }
    }
    private(set) var expanded = false
    private var rows: [Snapshot.Item] = []
    private var downPoint: NSPoint?

    var onResize: ((CGSize) -> Void)?
    var onExpand: (() -> Void)?
    var onCollapse: (() -> Void)?
    var onHideForHour: (() -> Void)?
    var onShowNow: (() -> Void)?

    let collapsedSize = NSSize(width: 282, height: 34)
    let cardWidth: CGFloat = 380
    private let headerH: CGFloat = 38
    private let rowH: CGFloat = 34
    private let footerH: CGFloat = 44
    private let maxRows = 5

    override var isFlipped: Bool { true }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override var acceptsFirstResponder: Bool { true }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 {
            if expanded { collapse() }
            return
        }
        super.keyDown(with: event)
    }

    func expandedSize() -> CGSize {
        let count = max(1, min(rows.count, maxRows))
        return CGSize(width: cardWidth, height: headerH + CGFloat(count) * rowH + footerH)
    }

    private func rebuild() {
        rows = Array((snapshot?.items ?? []).prefix(maxRows))
        if expanded { onResize?(expandedSize()) }
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        let body = bounds.insetBy(dx: 1, dy: 1)
        let path = NSBezierPath(roundedRect: body, xRadius: 12, yRadius: 12)
        cardFill().setFill()
        path.fill()
        hairline().setStroke()
        path.lineWidth = 1
        path.stroke()

        guard let snap = snapshot else { return }
        if expanded { drawExpanded(snap) } else { drawCollapsed(snap) }
    }

    private func drawCollapsed(_ snap: Snapshot) {
        let dot = NSRect(x: 15, y: bounds.midY - 3.5, width: 7, height: 7)
        statusColor((snap.stats.executing ?? 0) > 0 ? "running" : "waiting").setFill()
        NSBezierPath(ovalIn: dot).fill()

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
        if metrics.isEmpty { metrics.append(("空闲", 0)) }
        for (index, metric) in metrics.enumerated() {
            if index > 0 { part("  ·  ", .tertiaryLabelColor) }
            if metric.1 > 0 {
                part("\(metric.1) ", .labelColor, .semibold)
                part(metric.0, .secondaryLabelColor)
            } else {
                part(metric.0, .secondaryLabelColor)
            }
        }
        let height = text.size().height
        text.draw(at: NSPoint(x: 30, y: (bounds.height - height) / 2))
    }

    private func drawExpanded(_ snap: Snapshot) {
        drawText("我的工作台", NSRect(x: 14, y: 10, width: 220, height: 19), size: 13, weight: .semibold)
        drawText(
            "\(snap.stats.items ?? rows.count)",
            NSRect(x: bounds.width - 60, y: 11, width: 47, height: 17),
            size: 11.5,
            color: .secondaryLabelColor,
            align: .right
        )

        for (index, item) in rows.enumerated() {
            let y = headerH + CGFloat(index) * rowH
            hairline().setStroke()
            let line = NSBezierPath()
            line.move(to: NSPoint(x: 0, y: y))
            line.line(to: NSPoint(x: bounds.width, y: y))
            line.lineWidth = 1
            line.stroke()

            statusColor(item.needsReview == true ? "waiting" : item.status).setFill()
            NSBezierPath(ovalIn: NSRect(x: 14, y: y + 14, width: 7, height: 7)).fill()
            drawText(item.title, NSRect(x: 29, y: y + 8, width: bounds.width - 124, height: 19), size: 13)
            drawText(
                kindLabel(item),
                NSRect(x: bounds.width - 96, y: y + 9, width: 82, height: 17),
                size: 11,
                color: .secondaryLabelColor,
                align: .right
            )
        }
        if rows.isEmpty {
            drawText("暂无条目", NSRect(x: 13, y: headerH + 8, width: bounds.width - 26, height: 16), size: 11, color: .tertiaryLabelColor)
        }

        let footerTop = bounds.height - footerH
        hairline().setStroke()
        let footerLine = NSBezierPath()
        footerLine.move(to: NSPoint(x: 0, y: footerTop))
        footerLine.line(to: NSPoint(x: bounds.width, y: footerTop))
        footerLine.lineWidth = 1
        footerLine.stroke()

        let button = NSRect(x: 14, y: footerTop + 10, width: 100, height: 24)
        let buttonPath = NSBezierPath(roundedRect: button, xRadius: 7, yRadius: 7)
        NSColor.controlBackgroundColor.setFill()
        buttonPath.fill()
        hairline().setStroke()
        buttonPath.lineWidth = 1
        buttonPath.stroke()
        drawText("打开工作台", NSRect(x: 14, y: footerTop + 15, width: 100, height: 16), size: 11.5, align: .center)
        drawText(
            "Esc 收起",
            NSRect(x: bounds.width - 94, y: footerTop + 15, width: 80, height: 17),
            size: 11,
            color: .secondaryLabelColor,
            align: .right
        )
    }

    override func mouseDown(with event: NSEvent) {
        downPoint = event.locationInWindow
    }

    override func mouseUp(with event: NSEvent) {
        guard let down = downPoint else { return }
        downPoint = nil
        let moved = hypot(event.locationInWindow.x - down.x, event.locationInWindow.y - down.y)
        if moved > 4 { return }
        let p = convert(event.locationInWindow, from: nil)

        if !expanded {
            expanded = true
            NSApp.activate(ignoringOtherApps: true)
            window?.makeKey()
            onResize?(expandedSize())
            onExpand?()
            needsDisplay = true
            return
        }

        let footerY = bounds.height - footerH
        if p.y >= footerY, p.x <= 118 {
            openApp("DeepSeek Harness")
            collapse()
            return
        }
        let rowIndex = Int((p.y - headerH) / rowH)
        if p.y >= headerH, rowIndex >= 0, rowIndex < rows.count {
            perform(row: rows[rowIndex])
        }
        collapse()
    }

    private func collapse() {
        expanded = false
        onResize?(collapsedSize)
        onCollapse?()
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

final class IslandWindow: NSWindow {
    override var canBecomeKey: Bool { true }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private var view: IslandView!
    private var timer: Timer?
    private var hiddenUntil: Date?
    private var outsideMonitor: Any?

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
        window = IslandWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        window.level = .floating
        window.isOpaque = false
        window.backgroundColor = .clear
        window.hasShadow = true
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        view = IslandView(frame: NSRect(origin: .zero, size: size))
        view.onResize = { [weak self] size in
            guard let self, let window = self.window else { return }
            let visible = (NSScreen.screens.first ?? NSScreen.main ?? NSScreen.screens[0]).visibleFrame
            let top = visible.maxY - 6
            let f = NSRect(x: visible.midX - size.width / 2, y: top - size.height, width: size.width, height: size.height)
            window.setFrame(f, display: true)
        }
        view.onExpand = { [weak self] in self?.startOutsideMonitor() }
        view.onCollapse = { [weak self] in self?.stopOutsideMonitor() }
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

    private func startOutsideMonitor() {
        stopOutsideMonitor()
        outsideMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { [weak self] _ in
            guard let self, self.view.expanded, let window = self.window else { return }
            if !window.frame.contains(NSEvent.mouseLocation) {
                self.view.collapseFromOutside()
            }
        }
    }

    private func stopOutsideMonitor() {
        if let monitor = outsideMonitor {
            NSEvent.removeMonitor(monitor)
            outsideMonitor = nil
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
        showWindow()
    }

    private func hideWindow() {
        stopOutsideMonitor()
        window.alphaValue = 0
        window.ignoresMouseEvents = true
    }

    private func showWindow() {
        window.alphaValue = 1
        window.ignoresMouseEvents = false
        window.orderFrontRegardless()
    }
}

extension IslandView {
    func collapseFromOutside() {
        guard expanded else { return }
        collapse()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
