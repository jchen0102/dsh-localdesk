import AppKit
import Foundation

// LocalDeskIsland is the always-on desktop pill plus a click-open action card.
// It reads the Host snapshot, writes small file actions for review/open, and
// never needs the DSH window to be frontmost.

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
        let waitingOnMe: Bool?
        let waitingKind: String?
        let waitingCount: Int?
        let summary: String?
        let jump: Jump?
    }
    let schema: Int
    let at: Double
    let stats: Stats
    let items: [Item]
}

let fm = FileManager.default
let home = fm.homeDirectoryForCurrentUser
let supportDir = home.appendingPathComponent("Library/Application Support/dsh-localdesk")
let snapshotURL: URL = {
    if let override = ProcessInfo.processInfo.environment["LOCALDESK_SNAPSHOT"], !override.isEmpty {
        return URL(fileURLWithPath: override)
    }
    return supportDir.appendingPathComponent("status.json")
}()
let actionsDir: URL = {
    if let override = ProcessInfo.processInfo.environment["LOCALDESK_ACTIONS"], !override.isEmpty {
        return URL(fileURLWithPath: override)
    }
    return supportDir.appendingPathComponent("actions")
}()
let positionURL = supportDir.appendingPathComponent("window-pos.json")
let customSchemesURL = supportDir.appendingPathComponent("custom-schemes.json")
var customThreadSchemes: Set<String> = []

func loadSnapshot() -> Snapshot? {
    guard let data = try? Data(contentsOf: snapshotURL) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
}

func writeAction(_ payload: [String: Any]) {
    do {
        try fm.createDirectory(at: actionsDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let stamp = Int(Date().timeIntervalSince1970 * 1000)
        let name = "\(stamp)-\(UUID().uuidString).json"
        let final = actionsDir.appendingPathComponent(name)
        let tmp = actionsDir.appendingPathComponent(".\(name).tmp")
        let data = try JSONSerialization.data(withJSONObject: payload, options: [])
        try data.write(to: tmp, options: [.atomic])
        try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: tmp.path)
        try fm.moveItem(at: tmp, to: final)
    } catch {}
}

func openApp(_ name: String) {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    task.arguments = ["-a", name]
    try? task.run()
}

func reloadCustomSchemes() {
    guard let data = try? Data(contentsOf: customSchemesURL),
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let schemes = object["schemes"] as? [String] else {
        customThreadSchemes = []
        return
    }
    customThreadSchemes = Set(schemes.filter { $0.range(of: #"^[a-z][a-z0-9-]{1,30}$"#, options: .regularExpression) != nil })
}

func isAllowedJumpURL(_ value: String) -> Bool {
    guard !value.isEmpty, value.count <= 2048, value.rangeOfCharacter(from: .whitespacesAndNewlines) == nil else { return false }
    if value.range(of: #"^https?://\S+$"#, options: [.regularExpression, .caseInsensitive]) != nil { return true }
    if value.range(of: #"^codex://threads/[A-Za-z0-9_-]{1,128}(\?hostId=[A-Za-z0-9:._%-]{1,200})?$"#, options: .regularExpression) != nil { return true }
    for scheme in customThreadSchemes {
        if value.range(of: #"^\#(scheme)://threads/[A-Za-z0-9_-]{1,128}$"#, options: .regularExpression) != nil { return true }
    }
    return false
}

func openURL(_ value: String) {
    guard isAllowedJumpURL(value), let url = URL(string: value) else { return }
    NSWorkspace.shared.open(url)
}

private func surfaceColor() -> NSColor {
    NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor(calibratedWhite: 0.16, alpha: 0.99) : NSColor(calibratedWhite: 1.0, alpha: 0.99)
    }
}

private func hairline() -> NSColor {
    NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor.white.withAlphaComponent(0.11) : NSColor.black.withAlphaComponent(0.09)
    }
}

private func accent(_ name: String) -> NSColor {
    switch name {
    case "wait": return .systemRed
    case "review": return .systemOrange
    case "run": return .systemGreen
    default: return .secondaryLabelColor
    }
}

private func drawText(_ value: String, in rect: NSRect, font: NSFont, color: NSColor, align: NSTextAlignment = .left) {
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineBreakMode = .byTruncatingTail
    paragraph.alignment = align
    (value as NSString).draw(in: rect, withAttributes: [
        .font: font,
        .foregroundColor: color,
        .paragraphStyle: paragraph,
    ])
}

private func iconDot(_ rect: NSRect, color: NSColor) {
    color.setFill()
    NSBezierPath(ovalIn: rect).fill()
}

private func pillFill() -> NSColor {
    NSColor(name: nil) { appearance in
        let dark = appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        return dark ? NSColor(calibratedWhite: 0.17, alpha: 0.97) : NSColor(calibratedWhite: 1.0, alpha: 0.97)
    }
}

final class PillView: NSView {
    var snapshot: Snapshot?
    var offline = false
    var onToggle: (() -> Void)?
    var onMenu: ((NSEvent) -> Void)?
    var onDragEnd: (() -> Void)?
    private var downScreen: NSPoint?
    private var startOrigin: NSPoint?

    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    private func metrics() -> [(String, Int, String)] {
        guard let snap = snapshot, !offline else { return [] }
        var result: [(String, Int, String)] = []
        if let waiting = snap.stats.waiting, waiting > 0 { result.append(("等我", waiting, "wait")) }
        if let review = snap.stats.review, review > 0 { result.append(("待 review", review, "review")) }
        if let running = snap.stats.executing, running > 0 { result.append(("执行中", running, "run")) }
        return result
    }

    func collapsedText() -> NSAttributedString {
        if offline || snapshot == nil {
            return NSAttributedString(string: "工作台 · 离线", attributes: [
                .font: NSFont.systemFont(ofSize: 12, weight: .regular),
                .foregroundColor: NSColor.secondaryLabelColor,
            ])
        }
        let values = metrics()
        if values.isEmpty {
            return NSAttributedString(string: "工作台", attributes: [
                .font: NSFont.systemFont(ofSize: 12, weight: .regular),
                .foregroundColor: NSColor.secondaryLabelColor,
            ])
        }
        let text = NSMutableAttributedString()
        for (index, value) in values.enumerated() {
            if index > 0 {
                text.append(NSAttributedString(string: "  ·  ", attributes: [
                    .font: NSFont.systemFont(ofSize: 11),
                    .foregroundColor: NSColor.tertiaryLabelColor,
                ]))
            }
            text.append(NSAttributedString(string: "\(value.1) ", attributes: [
                .font: NSFont.systemFont(ofSize: 12, weight: .semibold),
                .foregroundColor: NSColor.labelColor,
            ]))
            text.append(NSAttributedString(string: value.0, attributes: [
                .font: NSFont.systemFont(ofSize: 11.5),
                .foregroundColor: NSColor.secondaryLabelColor,
            ]))
        }
        return text
    }

    func preferredWidth() -> CGFloat {
        if offline || snapshot == nil { return 170 }
        return min(430, max(196, ceil(collapsedText().size().width + 52)))
    }

    override func draw(_ dirtyRect: NSRect) {
        let body = bounds.insetBy(dx: 1, dy: 1)
        let path = NSBezierPath(roundedRect: body, xRadius: 16, yRadius: 16)
        pillFill().setFill()
        path.fill()
        hairline().setStroke()
        path.lineWidth = 1
        path.stroke()
        let color: NSColor
        if offline || snapshot == nil {
            color = .tertiaryLabelColor
        } else if (snapshot?.stats.waiting ?? 0) > 0 {
            color = accent("wait")
        } else if (snapshot?.stats.review ?? 0) > 0 {
            color = accent("review")
        } else if (snapshot?.stats.executing ?? 0) > 0 {
            color = accent("run")
        } else {
            color = .secondaryLabelColor
        }
        iconDot(NSRect(x: 15, y: bounds.midY - 3.5, width: 7, height: 7), color: color)
        let text = collapsedText()
        text.draw(at: NSPoint(x: 30, y: (bounds.height - text.size().height) / 2))
    }

    override func mouseDown(with event: NSEvent) {
        downScreen = NSEvent.mouseLocation
        startOrigin = window?.frame.origin
    }

    override func mouseDragged(with event: NSEvent) {
        guard let down = downScreen, let start = startOrigin, let window else { return }
        let point = NSEvent.mouseLocation
        let dx = point.x - down.x
        let dy = point.y - down.y
        guard hypot(dx, dy) > 4 else { return }
        window.setFrameOrigin(NSPoint(x: start.x + dx, y: start.y + dy))
    }

    override func mouseUp(with event: NSEvent) {
        guard let down = downScreen else { return }
        downScreen = nil
        startOrigin = nil
        let point = NSEvent.mouseLocation
        if hypot(point.x - down.x, point.y - down.y) <= 4 {
            onToggle?()
        } else {
            onDragEnd?()
        }
    }

    override func rightMouseDown(with event: NSEvent) {
        onMenu?(event)
    }
}

enum CardAction {
    case review(Snapshot.Item)
    case open(Snapshot.Item)
    case reviewAll
    case desk
    case launch
}

private struct CardRow {
    let item: Snapshot.Item
    let kind: String
    let rect: NSRect
    let checkRect: NSRect?
}

final class CardView: NSView {
    var snapshot: Snapshot?
    var offline = false
    var hiddenReviews = Set<String>()
    var onAction: ((CardAction) -> Void)?
    var onHeight: (() -> Void)?

    private var rows: [CardRow] = []
    private var sectionRects: [(String, String, Int, NSRect)] = []
    private var allSeenRect: NSRect?
    private var deskRect: NSRect?
    private var launchRect: NSRect?
    private var contentHeight: CGFloat = 180

    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    private var reviewRows: [Snapshot.Item] {
        (snapshot?.items ?? []).filter { ($0.needsReview ?? false) && !hiddenReviews.contains($0.id) }
    }
    private var waitingRows: [Snapshot.Item] {
        (snapshot?.items ?? []).filter { ($0.waitingOnMe ?? false) || $0.status == "waiting" }
    }
    private var runningRows: [Snapshot.Item] {
        (snapshot?.items ?? []).filter { $0.status == "running" && $0.source != "process" }
    }

    func preferredHeight(width: CGFloat) -> CGFloat {
        _ = layout(width: width)
        return contentHeight
    }

    @discardableResult
    private func layout(width: CGFloat) -> CGFloat {
        rows = []
        sectionRects = []
        allSeenRect = nil
        deskRect = nil
        launchRect = nil
        let padding: CGFloat = 14
        var y: CGFloat = 10
        y += 30
        if offline {
            y += 34
        } else {
            let groups: [(String, [Snapshot.Item], String, CGFloat)] = [
                ("等我", Array(waitingRows.prefix(3)), "wait", 42),
                ("待 review", Array(reviewRows.prefix(8)), "review", 42),
                ("执行中", Array(runningRows.prefix(4)), "run", 28),
            ]
            for group in groups where !group.1.isEmpty {
                let total = group.2 == "wait" ? waitingRows.count : group.2 == "review" ? reviewRows.count : runningRows.count
                sectionRects.append((group.0, group.2, total, NSRect(x: padding, y: y, width: width - padding * 2, height: 16)))
                y += 20
                for item in group.1 {
                    let rect = NSRect(x: padding, y: y, width: width - padding * 2, height: group.3)
                    let check = group.2 == "review" ? NSRect(x: width - 40, y: y + 8, width: 24, height: 24) : nil
                    rows.append(CardRow(item: item, kind: group.2, rect: rect, checkRect: check))
                    y += group.3
                }
            }
            if waitingRows.isEmpty && reviewRows.isEmpty && runningRows.isEmpty {
                y += 28
            }
        }
        y += 8
        let footer = NSRect(x: padding, y: y, width: width - padding * 2, height: 30)
        if offline {
            launchRect = NSRect(x: padding, y: y, width: 92, height: 28)
        } else {
            if !reviewRows.isEmpty {
                allSeenRect = NSRect(x: padding, y: y, width: 78, height: 28)
            }
            deskRect = NSRect(x: width - padding - 148, y: y, width: 148, height: 28)
        }
        y = footer.maxY + 10
        contentHeight = max(96, y)
        return contentHeight
    }

    override func draw(_ dirtyRect: NSRect) {
        let width = bounds.width
        let height = bounds.height
        _ = layout(width: width)
        let body = bounds.insetBy(dx: 0.5, dy: 0.5)
        let path = NSBezierPath(roundedRect: body, xRadius: 14, yRadius: 14)
        surfaceColor().setFill()
        path.fill()
        hairline().setStroke()
        path.lineWidth = 1
        path.stroke()

        drawText("工作台", in: NSRect(x: 14, y: 10, width: 180, height: 18), font: NSFont.systemFont(ofSize: 13, weight: .semibold), color: .labelColor)
        if offline {
            drawText("DSH 没有运行，或正在重启", in: NSRect(x: 14, y: 30, width: width - 28, height: 16), font: NSFont.systemFont(ofSize: 11.5), color: .secondaryLabelColor)
            drawButton("启动 DSH", rect: launchRect, accent: true)
        } else {
            for section in sectionRects {
                drawText("\(section.0)  \(section.2)", in: section.3, font: NSFont.systemFont(ofSize: 10.5, weight: .semibold), color: accent(section.1))
            }
            for row in rows {
                let item = row.item
                iconDot(NSRect(x: 15, y: row.rect.minY + 9, width: 7, height: 7), color: accent(row.kind))
                let titleWidth = row.checkRect == nil ? row.rect.width - 34 : row.rect.width - 62
                drawText(item.title, in: NSRect(x: 28, y: row.rect.minY + 6, width: titleWidth, height: 17), font: NSFont.systemFont(ofSize: 12.5, weight: .medium), color: .labelColor)
                let subtitle = item.summary ?? item.statusText ?? item.kind ?? ""
                if row.kind != "run" {
                    drawText(subtitle, in: NSRect(x: 28, y: row.rect.minY + 23, width: titleWidth, height: 15), font: NSFont.systemFont(ofSize: 10.5), color: .secondaryLabelColor)
                }
                if let check = row.checkRect {
                    let circle = NSBezierPath(ovalIn: check.insetBy(dx: 1, dy: 1))
                    NSColor.controlBackgroundColor.setFill()
                    circle.fill()
                    hairline().setStroke()
                    circle.lineWidth = 1
                    circle.stroke()
                    drawText("✓", in: check.insetBy(dx: 5, dy: 3), font: NSFont.systemFont(ofSize: 13, weight: .semibold), color: .systemGreen, align: .center)
                }
            }
            if waitingRows.isEmpty && reviewRows.isEmpty && runningRows.isEmpty {
                drawText("此刻没有需要处理的事", in: NSRect(x: 14, y: 54, width: width - 28, height: 18), font: NSFont.systemFont(ofSize: 12), color: .secondaryLabelColor)
            }
            drawButton("全部已看", rect: allSeenRect, accent: false)
            drawButton("追溯已做完 → 工作台", rect: deskRect, accent: true)
        }
        _ = height
    }

    private func drawButton(_ title: String, rect: NSRect?, accent: Bool) {
        guard let rect else { return }
        let path = NSBezierPath(roundedRect: rect, xRadius: 7, yRadius: 7)
        if accent {
            NSColor.controlAccentColor.withAlphaComponent(0.12).setFill()
        } else {
            NSColor.controlBackgroundColor.setFill()
        }
        path.fill()
        hairline().setStroke()
        path.lineWidth = 1
        path.stroke()
        drawText(title, in: NSRect(x: rect.minX + 8, y: rect.minY + 7, width: rect.width - 16, height: 15), font: NSFont.systemFont(ofSize: 11, weight: .medium), color: accent ? .controlAccentColor : .labelColor, align: .center)
    }

    override func mouseUp(with event: NSEvent) {
        let point = convert(event.locationInWindow, from: nil)
        if offline {
            if launchRect?.contains(point) == true { onAction?(.launch) }
            return
        }
        for row in rows {
            if let check = row.checkRect, check.contains(point) {
                hiddenReviews.insert(row.item.id)
                onAction?(.review(row.item))
                needsDisplay = true
                onHeight?()
                return
            }
            if row.rect.contains(point) {
                onAction?(.open(row.item))
                return
            }
        }
        if allSeenRect?.contains(point) == true {
            for item in reviewRows { hiddenReviews.insert(item.id) }
            onAction?(.reviewAll)
            needsDisplay = true
            onHeight?()
            return
        }
        if deskRect?.contains(point) == true {
            onAction?(.desk)
            return
        }
    }
}

final class KeyablePanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var pillWindow: NSWindow!
    private var pillView: PillView!
    private var cardWindow: KeyablePanel?
    private var cardView: CardView?
    private var timer: Timer?
    private var hiddenUntil: Date?
    private var offline = false
    private var snapshot: Snapshot?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let size = NSSize(width: 220, height: 34)
        let frame = NSRect(origin: defaultOrigin(for: size), size: size)
        pillWindow = NSWindow(contentRect: frame, styleMask: .borderless, backing: .buffered, defer: false)
        pillWindow.level = .floating
        pillWindow.isOpaque = false
        pillWindow.backgroundColor = .clear
        pillWindow.hasShadow = true
        pillWindow.hidesOnDeactivate = false
        pillWindow.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        pillView = PillView(frame: NSRect(origin: .zero, size: size))
        pillView.onToggle = { [weak self] in self?.toggleCard() }
        pillView.onMenu = { [weak self] event in self?.showMenu(event) }
        pillView.onDragEnd = { [weak self] in
            self?.clampPill()
            self?.savePosition()
        }
        pillWindow.contentView = pillView
        pillWindow.orderFrontRegardless()

        if let saved = loadPosition() {
            pillWindow.setFrameOrigin(saved)
        }
        reloadCustomSchemes()
        refresh()
        installMonitors()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.refresh()
        }
    }

    private func defaultOrigin(for size: NSSize) -> NSPoint {
        let screen = NSScreen.main ?? NSScreen.screens.first!
        return NSPoint(x: screen.visibleFrame.midX - size.width / 2, y: screen.visibleFrame.maxY - size.height - 8)
    }

    private func loadPosition() -> NSPoint? {
        guard let data = try? Data(contentsOf: positionURL),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Double],
              let x = object["x"], let y = object["y"] else { return nil }
        return NSPoint(x: x, y: y)
    }

    private func savePosition() {
        guard let origin = pillWindow?.frame.origin else { return }
        try? fm.createDirectory(at: supportDir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let data = try? JSONSerialization.data(withJSONObject: ["x": origin.x, "y": origin.y])
        if let data {
            try? data.write(to: positionURL, options: [.atomic])
            try? fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: positionURL.path)
        }
    }

    private func refresh() {
        reloadCustomSchemes()
        if let until = hiddenUntil, until > Date() {
            pillWindow.orderOut(nil)
            closeCard()
            return
        }
        hiddenUntil = nil
        snapshot = loadSnapshot()
        offline = snapshot == nil || Date().timeIntervalSince1970 * 1000 - (snapshot?.at ?? 0) > 15_000
        pillView.snapshot = snapshot
        pillView.offline = offline
        pillView.needsDisplay = true
        resizePill()
        pillWindow.orderFrontRegardless()
        if let cardView {
            cardView.snapshot = snapshot
            cardView.offline = offline
            cardView.needsDisplay = true
            resizeCard()
        }
    }

    private func clampPill() {
        guard let pillWindow else { return }
        let screen = pillWindow.screen ?? NSScreen.main ?? NSScreen.screens.first!
        let visible = screen.visibleFrame
        var frame = pillWindow.frame
        frame.origin.x = min(max(frame.origin.x, visible.minX + 6), visible.maxX - frame.width - 6)
        frame.origin.y = min(max(frame.origin.y, visible.minY + 6), visible.maxY - frame.height - 6)
        pillWindow.setFrame(frame, display: true)
    }

    private func resizePill() {
        guard let pillWindow else { return }
        let width = pillView.preferredWidth()
        var frame = pillWindow.frame
        frame.size.width = width
        let screen = pillWindow.screen ?? NSScreen.main ?? NSScreen.screens.first!
        let visible = screen.visibleFrame
        frame.origin.x = min(max(frame.origin.x, visible.minX + 6), visible.maxX - width - 6)
        frame.origin.y = min(max(frame.origin.y, visible.minY + 6), visible.maxY - frame.height - 6)
        pillWindow.setFrame(frame, display: true)
        pillView.frame = NSRect(origin: .zero, size: frame.size)
    }

    private func toggleCard() {
        if cardWindow?.isVisible == true {
            closeCard()
        } else {
            showCard()
        }
    }

    private func showCard() {
        guard pillWindow != nil else { return }
        let width: CGFloat = 390
        let panel = cardWindow ?? KeyablePanel(
            contentRect: NSRect(x: 0, y: 0, width: width, height: 180),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isReleasedWhenClosed = false
        let view = cardView ?? CardView(frame: NSRect(x: 0, y: 0, width: width, height: 180))
        view.snapshot = snapshot
        view.offline = offline
        view.onAction = { [weak self] action in self?.handle(action) }
        view.onHeight = { [weak self] in self?.resizeCard() }
        panel.contentView = view
        cardWindow = panel
        cardView = view
        resizeCard()
        panel.orderFrontRegardless()
        panel.makeKey()
    }

    private func resizeCard() {
        guard let panel = cardWindow, let view = cardView else { return }
        let width: CGFloat = 390
        let height = view.preferredHeight(width: width)
        let pill = pillWindow.frame
        let screen = pillWindow.screen ?? NSScreen.main ?? NSScreen.screens.first!
        let visible = screen.visibleFrame
        var y = pill.midY > visible.midY ? pill.minY - height - 8 : pill.maxY + 8
        y = min(max(y, visible.minY + 6), visible.maxY - height - 6)
        var x = pill.midX - width / 2
        x = min(max(x, visible.minX + 6), visible.maxX - width - 6)
        panel.setFrame(NSRect(x: x, y: y, width: width, height: height), display: true)
        view.frame = NSRect(origin: .zero, size: NSSize(width: width, height: height))
    }

    private func closeCard() {
        cardWindow?.orderOut(nil)
        cardWindow = nil
        cardView = nil
    }

    private func handle(_ action: CardAction) {
        switch action {
        case .review(let item):
            writeAction(["type": "review", "id": item.id])
        case .reviewAll:
            writeAction(["type": "review-all"])
        case .open(let item):
            if let jump = item.jump, jump.kind == "dsh-session", let sessionId = jump.sessionId {
                writeAction(["type": "open-session", "sessionId": sessionId])
                openApp("DeepSeek Harness")
            } else if let jump = item.jump, jump.kind == "app", let app = jump.app {
                openApp(app)
            } else if let jump = item.jump, jump.kind == "url", let url = jump.url {
                openURL(url)
            } else {
                writeAction(["type": "open-desk"])
                openApp("DeepSeek Harness")
            }
            closeCard()
        case .desk:
            writeAction(["type": "open-desk"])
            openApp("DeepSeek Harness")
            closeCard()
        case .launch:
            openApp("DeepSeek Harness")
        }
    }

    private func installMonitors() {
        NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { [weak self] _ in
            guard let self, self.cardWindow?.isVisible == true else { return }
            let point = NSEvent.mouseLocation
            let inCard = self.cardWindow?.frame.contains(point) ?? false
            let inPill = self.pillWindow.frame.contains(point)
            if !inCard && !inPill { self.closeCard() }
        }
        NSEvent.addLocalMonitorForEvents(matching: [.keyDown]) { [weak self] event in
            if event.keyCode == 53 {
                self?.closeCard()
                return nil
            }
            return event
        }
    }

    private func showMenu(_ event: NSEvent) {
        let menu = NSMenu()
        menu.addItem(withTitle: "启动 DSH", action: #selector(launchDSH), keyEquivalent: "")
        menu.addItem(withTitle: "重置位置", action: #selector(resetPosition), keyEquivalent: "")
        menu.addItem(withTitle: "隐藏 1 小时", action: #selector(hideForHour), keyEquivalent: "")
        menu.addItem(NSMenuItem.separator())
        menu.addItem(withTitle: "退出（登录后恢复）", action: #selector(quit), keyEquivalent: "q")
        for item in menu.items where item.action != nil { item.target = self }
        NSMenu.popUpContextMenu(menu, with: event, for: pillView)
    }

    @objc private func launchDSH() {
        openApp("DeepSeek Harness")
    }

    @objc private func resetPosition() {
        let size = pillWindow.frame.size
        pillWindow.setFrameOrigin(defaultOrigin(for: size))
        savePosition()
    }

    @objc private func hideForHour() {
        hiddenUntil = Date().addingTimeInterval(3600)
        closeCard()
        pillWindow.orderOut(nil)
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
