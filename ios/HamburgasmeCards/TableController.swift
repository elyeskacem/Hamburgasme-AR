import Combine
import Photos
import RealityKit
import SwiftUI

/// Everything on the table, and what the person does with it.
@MainActor
final class TableController: NSObject, ObservableObject {
    struct Notice: Equatable, Identifiable {
        let id = UUID()
        var text: String
        var opensSettings = false
    }

    enum Trouble: Equatable {
        case cameraDenied
        case failed(String)
    }

    /// In the order they were put down: a later card lies on top of an earlier one.
    @Published private(set) var cards: [Card] = []
    @Published private(set) var selection: Card.ID?
    @Published var nextKind = CardKind.menu
    @Published private(set) var nextSize = CardSize.standard
    @Published var keepsShape = true
    @Published var showsSizes = true { didSet { entities.values.forEach { $0.showsSizes = showsSizes } } }
    @Published var hidesCardsBehindThings = true { didSet { stage.hidesCardsBehindThings = hidesCardsBehindThings } }

    /// From the phone to whatever is behind the dot, and to the chosen card. In metres.
    @Published private(set) var dotDistance: Float?
    @Published private(set) var selectionDistance: Float?
    @Published private(set) var hint: String?
    @Published private(set) var canPlace = false
    @Published private(set) var trouble: Trouble?
    @Published private(set) var isTakingPhoto = false
    @Published var notice: Notice?

    var hasLiDAR: Bool { stage.hasLiDAR }
    var selected: Card? { cards.first { $0.id == selection } }

    private let stage: TableStage
    private(set) lazy var view: ARView = makeView()
    private let world = AnchorEntity(world: .zero)
    private let ghost = OutlineEntity(colour: Palette.text)
    private var entities: [Card.ID: CardEntity] = [:]
    /// Where the phone said each followed point was the last time.
    private var followedAt: [Card.ID: SIMD3<Float>] = [:]
    private var updates: Cancellable?
    private var frames = 0

    private var lastLanding: (aim: SIMD3<Float>, yaw: Float, size: CardSize, cards: [Card], point: SIMD3<Float>)?

    private var dragged: Card.ID?
    private var dragOffset = SIMD2<Float>.zero
    private var pinchStart: CardSize?

    override init() {
        #if targetEnvironment(simulator)
        stage = SimulatorStage()
        #else
        stage = RoomStage()
        #endif
        super.init()
        stage.events = self
    }

    private func makeView() -> ARView {
        let view = stage.makeView()
        view.scene.addAnchor(world)
        world.addChild(ghost.root)
        ghost.root.isEnabled = false
        updates = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] _ in
            MainActor.assumeIsolated { self?.nextFrame() }
        }
        addGestures(to: view)
        return view
    }

    // MARK: Session

    func start() {
        trouble = nil
        stage.start()
        UIApplication.shared.isIdleTimerDisabled = true
    }

    func pause() {
        stage.pause()
        UIApplication.shared.isIdleTimerDisabled = false
    }

    /// Removes every card and scans the room again.
    func startOver() {
        cards.forEach { stage.unfollow($0.id) }
        entities.values.forEach { $0.root.removeFromParent() }
        entities = [:]
        followedAt = [:]
        cards = []
        selection = nil
        dragged = nil
        pinchStart = nil
        stage.restart()
    }

    // MARK: Cards

    /// Puts a new card behind the dot in the middle of the screen, or beside a card that is already there.
    func place() {
        guard let spot = landing() else {
            notice = Notice(text: "Point the dot at the table first")
            return
        }
        add(nextKind, size: nextSize, at: spot.point, yaw: spot.yaw)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    private func add(_ kind: CardKind, size: CardSize, at point: SIMD3<Float>, yaw: Float) {
        let card = Card(id: UUID(), kind: kind, size: size, position: free(point, size: size, yaw: yaw), yaw: yaw)
        let entity = CardEntity(kind: kind)
        entity.showsSizes = showsSizes
        entities[card.id] = entity
        world.addChild(entity.root)
        cards.append(card)
        follow(card)
        layOut()
    }

    /// The point itself, or the nearest one where a card doesn't cover another and its sizes stay readable.
    private func free(_ point: SIMD3<Float>, size: CardSize, yaw: Float) -> SIMD3<Float> {
        let wanted = Footprint(centre: SIMD2(point.x, point.z), yaw: yaw, size: size)
        let neighbours = cards.filter { abs($0.position.y - point.y) < 0.05 }.map(\.footprint)
        let spot = TableMath.freeSpot(for: wanted, among: neighbours, gap: EdgeLayout.textHeight(for: size) * 3)
        return SIMD3(spot.x, point.y, spot.y)
    }

    func select(_ id: Card.ID?) {
        selection = id
        for (key, entity) in entities { entity.isSelected = key == id }
        refreshReadings()
    }

    func deleteSelected() {
        guard let id = selection else { return }
        stage.unfollow(id)
        followedAt[id] = nil
        entities.removeValue(forKey: id)?.root.removeFromParent()
        cards.removeAll { $0.id == id }
        select(nil)
        layOut()
    }

    /// Another card like the chosen one, beside it.
    func copySelected() {
        guard let card = selected else { return }
        add(card.kind, size: card.size, at: card.position, yaw: card.yaw)
        select(cards.last?.id)
    }

    func turnSelected() {
        guard let id = selection else { return }
        change(id) { $0.yaw += .pi / 2 }
    }

    /// Changes the chosen card, or the next one when none is chosen.
    func setSize(_ side: CardSize.Side, to value: Double) {
        if let id = selection {
            change(id) { $0.size.set(side, to: value, keepingShape: keepsShape) }
        } else {
            nextSize.set(side, to: value, keepingShape: keepsShape)
        }
    }

    /// Gives every card, and the next ones, the size that is shown now.
    func useSizeForAll() {
        let size = selected?.size ?? nextSize
        nextSize = size
        for i in cards.indices { cards[i].size = size }
        layOut()
        notice = Notice(text: "All cards are now \(size.text)")
    }

    func useStandardSize() {
        if let id = selection { change(id) { $0.size = .standard } } else { nextSize = .standard }
    }

    private func change(_ id: Card.ID, _ edit: (inout Card) -> Void) {
        guard let i = cards.firstIndex(where: { $0.id == id }) else { return }
        edit(&cards[i])
        layOut()
    }

    /// Puts what `cards` says into the scene.
    private func layOut() {
        for (card, lift) in zip(cards, TableMath.lifts(of: cards)) {
            guard let entity = entities[card.id] else { continue }
            entity.root.position = card.position + [0, lift, 0]
            entity.root.orientation = simd_quatf(angle: card.yaw, axis: [0, 1, 0])
            entity.show(card.size)
        }
    }

    private func follow(_ card: Card) {
        followedAt[card.id] = card.position
        stage.follow(card.id, at: card.position)
    }

    // MARK: Every frame

    private func nextFrame() {
        frames += 1
        if frames % 2 == 0 { moveGhost() }
        if frames % 6 == 0 {
            settle()
            refreshReadings()
            stage.tick(tableHeights: Array(Set(cards.map { ($0.position.y * 100).rounded() / 100 })).sorted())
            let eye = view.cameraTransform.translation
            entities.values.forEach { $0.face(viewer: eye) }
        }
    }

    /// Where the next card will land. Worked out again only when something moved.
    private func landing() -> (point: SIMD3<Float>, yaw: Float)? {
        guard let aim = aim() else { return nil }
        if let last = lastLanding, simd_distance(last.aim, aim.point) < 0.002, abs(last.yaw - aim.yaw) < 0.005,
           last.size == nextSize, last.cards == cards {
            return (last.point, last.yaw)
        }
        let point = free(aim.point, size: nextSize, yaw: aim.yaw)
        lastLanding = (aim.point, aim.yaw, nextSize, cards, point)
        return (point, aim.yaw)
    }

    /// The place behind the dot, and the turn that lets the person read a card there.
    private func aim() -> (point: SIMD3<Float>, yaw: Float)? {
        let middle = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
        guard view.bounds.width > 0, let point = stage.surface(at: middle) else { return nil }
        // "Up" on the screen, laid on the table. This also works when the phone looks straight down.
        func onTable(_ y: CGFloat) -> SIMD3<Float>? {
            guard let ray = view.ray(through: CGPoint(x: middle.x, y: y)) else { return nil }
            return TableMath.hit(origin: ray.origin, direction: ray.direction, height: point.y)
        }
        guard let below = onTable(middle.y + 30), let above = onTable(middle.y - 30) ?? Optional(point),
              simd_distance(below, above) > 1e-5 else { return (point, 0) }
        return (point, TableMath.yaw(facing: above - below))
    }

    private func moveGhost() {
        let spot = landing()
        if canPlace != (spot != nil) { canPlace = spot != nil }
        guard let spot, selection == nil, dragged == nil, !isTakingPhoto else {
            ghost.root.isEnabled = false
            return
        }
        ghost.root.isEnabled = true
        ghost.root.position = spot.point
        ghost.root.orientation = simd_quatf(angle: spot.yaw, axis: [0, 1, 0])
        ghost.show(width: nextSize.metres.x, height: nextSize.metres.z, margin: 0)
    }

    /// The phone learns the height of the table better with time, and the cards follow it.
    private func settle() {
        var moved = false
        for i in cards.indices where cards[i].id != dragged {
            guard let height = stage.tableHeight(near: cards[i].position) else { continue }
            let difference = height - cards[i].position.y
            guard abs(difference) > 0.0005 else { continue }
            cards[i].position.y += difference * 0.3
            moved = true
        }
        if moved { layOut() }
    }

    private func refreshReadings() {
        func set<T: Equatable>(_ path: ReferenceWritableKeyPath<TableController, T>, _ value: T) {
            if self[keyPath: path] != value { self[keyPath: path] = value }
        }
        func toCentimetre(_ metres: Float?) -> Float? { metres.map { ($0 * 100).rounded() / 100 } }

        set(\.dotDistance, toCentimetre(stage.centreDistance()))
        set(\.selectionDistance, toCentimetre(selected.flatMap(distance)))
        set(\.hint, stage.hint ?? (canPlace || selection != nil ? nil : "Point the dot at the table"))
    }

    /// From the phone to the middle of a card's printed side.
    private func distance(to card: Card) -> Float? {
        guard let entity = entities[card.id] else { return nil }
        let top = entity.root.position(relativeTo: nil) + [0, card.size.metres.y, 0]
        return simd_distance(view.cameraTransform.translation, top)
    }

    // MARK: Photo

    /// Saves what the camera sees with the cards on the table, without buttons, dot or outlines.
    func takePhoto() async {
        guard !isTakingPhoto else { return }
        isTakingPhoto = true
        defer { isTakingPhoto = false }
        ghost.root.isEnabled = false
        entities.values.forEach { $0.isSelected = false }
        try? await Task.sleep(nanoseconds: 80_000_000)
        let image: UIImage? = await withCheckedContinuation { done in
            view.snapshot(saveToHDR: false) { done.resume(returning: $0) }
        }
        for (key, entity) in entities { entity.isSelected = key == selection }
        guard let image else {
            notice = Notice(text: "The photo didn't work. Try again")
            return
        }

        let permission = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard permission == .authorized || permission == .limited else {
            notice = Notice(text: "Allow Photos in Settings to save", opensSettings: true)
            return
        }
        do {
            try await Self.save(image)
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            notice = Notice(text: "Photo saved")
        } catch {
            notice = Notice(text: "The photo couldn't be saved")
        }
    }

    /// Photos calls back on a queue of its own, so this is not tied to the main one.
    nonisolated private static func save(_ image: UIImage) async throws {
        try await PHPhotoLibrary.shared().performChanges {
            PHAssetCreationRequest.creationRequestForAsset(from: image)
        }
    }
}

// MARK: - What the room says

extension TableController: TableStageEvents {
    func followedPoint(_ id: UUID, movedTo point: SIMD3<Float>) {
        guard let before = followedAt[id], id != dragged,
              let i = cards.firstIndex(where: { $0.id == id }), simd_distance(before, point) > 0.0005 else { return }
        // Only sideways: the height comes from the table itself.
        cards[i].position.x += point.x - before.x
        cards[i].position.z += point.z - before.z
        followedAt[id] = point
        layOut()
    }

    func cameraDenied() { trouble = .cameraDenied }
    func stageFailed(_ message: String) { trouble = .failed(message) }
}

// MARK: - Fingers

extension TableController: UIGestureRecognizerDelegate {
    private func addGestures(to view: ARView) {
        let pan = UIPanGestureRecognizer(target: self, action: #selector(panned))
        pan.maximumNumberOfTouches = 1
        let recognisers: [UIGestureRecognizer] = [
            UITapGestureRecognizer(target: self, action: #selector(tapped)), pan,
            UIPinchGestureRecognizer(target: self, action: #selector(pinched)),
            UIRotationGestureRecognizer(target: self, action: #selector(twisted)),
        ]
        for recogniser in recognisers {
            recogniser.delegate = self
            view.addGestureRecognizer(recogniser)
        }
    }

    /// Two fingers resize and turn at the same time.
    nonisolated func gestureRecognizer(_ first: UIGestureRecognizer,
                                       shouldRecognizeSimultaneouslyWith second: UIGestureRecognizer) -> Bool {
        MainActor.assumeIsolated {
            (first is UIPinchGestureRecognizer && second is UIRotationGestureRecognizer)
                || (first is UIRotationGestureRecognizer && second is UIPinchGestureRecognizer)
        }
    }

    private func card(at point: CGPoint) -> Card.ID? {
        guard let ray = view.ray(through: point) else { return nil }
        return TableMath.pick(origin: ray.origin, direction: ray.direction, cards: cards, margin: 0.02)
    }

    @objc private func tapped(_ tap: UITapGestureRecognizer) {
        select(card(at: tap.location(in: view)))
    }

    @objc private func panned(_ pan: UIPanGestureRecognizer) {
        let finger = pan.location(in: view)
        func onTable(_ point: CGPoint, of card: Card) -> SIMD2<Float>? {
            guard let ray = view.ray(through: point),
                  let hit = TableMath.hit(origin: ray.origin, direction: ray.direction, height: card.position.y),
                  // Near the horizon a small move of the finger is metres on the table.
                  simd_distance(ray.origin, hit) < 6 else { return nil }
            return SIMD2(hit.x, hit.z)
        }

        switch pan.state {
        case .began:
            let start = pan.translation(in: view)
            let first = CGPoint(x: finger.x - start.x, y: finger.y - start.y)
            guard let id = card(at: first), let i = cards.firstIndex(where: { $0.id == id }),
                  let hit = onTable(first, of: cards[i]) else { return }
            dragged = id
            dragOffset = SIMD2(cards[i].position.x, cards[i].position.z) - hit
            // What is moved last lies on top.
            let card = cards.remove(at: i)
            cards.append(card)
        case .changed:
            guard let id = dragged, let card = cards.first(where: { $0.id == id }),
                  let hit = onTable(finger, of: card) else { return }
            change(id) { $0.position.x = hit.x + dragOffset.x; $0.position.z = hit.y + dragOffset.y }
        default:
            guard let id = dragged else { return }
            dragged = nil
            if let card = cards.first(where: { $0.id == id }) { follow(card) }
        }
    }

    /// The chosen card, or the one between the fingers.
    private func target(of gesture: UIGestureRecognizer) -> Card.ID? {
        if let selection { return selection }
        guard let id = card(at: gesture.location(in: view)) else { return nil }
        select(id)
        return id
    }

    @objc private func pinched(_ pinch: UIPinchGestureRecognizer) {
        switch pinch.state {
        case .began:
            guard let id = target(of: pinch) else { return }
            pinchStart = cards.first { $0.id == id }?.size
        case .changed:
            guard let id = selection, let start = pinchStart else { return }
            change(id) { $0.size = start.scaled(by: Double(pinch.scale)) }
        default:
            pinchStart = nil
        }
    }

    @objc private func twisted(_ twist: UIRotationGestureRecognizer) {
        guard twist.state == .began || twist.state == .changed, let id = target(of: twist) else { return }
        // Seen from above, clockwise on the screen is a negative turn around the vertical axis.
        let turn = Float(twist.rotation)
        twist.rotation = 0
        change(id) { $0.yaw -= turn }
    }
}
