import RealityKit
import SwiftUI

extension Color {
    static let ink = Color(uiColor: Palette.ink)
    static let bun = Color(uiColor: Palette.bun)
    static let sauce = Color(uiColor: Palette.sauce)
    static let cream = Color(uiColor: Palette.text)
}

struct TableScreen: View {
    @ObservedObject var table: TableController
    @Environment(\.scenePhase) private var phase
    @State private var asksToStartOver = false
    @State private var editsNextSize = false

    var body: some View {
        ZStack {
            TableView(table: table).ignoresSafeArea()
            if let trouble = table.trouble {
                TroubleScreen(trouble: trouble)
            } else {
                AimDot(isReady: table.canPlace)
                    .opacity(table.selection == nil ? 1 : 0.35)
                    .ignoresSafeArea()
                VStack(spacing: 10) {
                    top
                    Spacer()
                    message
                    bottom
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                // The flash of a photo.
                Color.white.opacity(table.isTakingPhoto ? 0.6 : 0)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .animation(.easeOut(duration: 0.2), value: table.isTakingPhoto)
            }
            #if targetEnvironment(simulator)
            TestReadout(table: table)
            #endif
        }
        .foregroundStyle(Color.cream)
        .onAppear { table.start() }
        .onChange(of: phase) { before, now in
            if now == .background { table.pause() }
            if before == .background { table.start() }
        }
        .confirmationDialog("Remove all cards and scan the table again?", isPresented: $asksToStartOver, titleVisibility: .visible) {
            Button("Start over", role: .destructive) {
                editsNextSize = false
                table.startOver()
            }
        }
    }

    // MARK: Top

    private var top: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 1) {
                Text(table.dotDistance.map(Centimetres.distance) ?? "—")
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .monospacedDigit()
                Text("from the phone to the dot")
                    .font(.footnote)
                    .foregroundStyle(Color.cream.opacity(0.8))
                Text(sensor)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(table.hasLiDAR ? Color.bun : Color.cream)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("distance")
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(Color.ink.opacity(0.78), in: RoundedRectangle(cornerRadius: 16))
            Spacer()
            Menu {
                Toggle("Sizes on the edges", systemImage: "ruler", isOn: $table.showsSizes)
                if table.hasLiDAR {
                    Toggle("Real things hide cards", systemImage: "square.on.square.dashed", isOn: $table.hidesCardsBehindThings)
                }
                Button("Start over", systemImage: "arrow.counterclockwise", role: .destructive) { asksToStartOver = true }
            } label: {
                Image(systemName: "ellipsis")
                    .font(.title3.bold())
                    .frame(width: 48, height: 48)
                    .background(Color.ink.opacity(0.78), in: Circle())
            }
            .accessibilityLabel("More")
            .accessibilityIdentifier("more")
        }
    }

    private var sensor: String {
        #if targetEnvironment(simulator)
        return "Simulator: pretend table"
        #else
        return table.hasLiDAR ? "Measured with LiDAR" : "No LiDAR on this iPhone: camera only"
        #endif
    }

    // MARK: Messages

    @ViewBuilder private var message: some View {
        if let notice = table.notice {
            HStack(spacing: 10) {
                Text(notice.text)
                if notice.opensSettings {
                    Button("Settings") { openSettings() }.fontWeight(.bold).tint(.bun)
                }
            }
            .modifier(Bubble())
            .task(id: notice.id) {
                try? await Task.sleep(nanoseconds: 3_500_000_000)
                if !Task.isCancelled, table.notice?.id == notice.id { table.notice = nil }
            }
        } else if let hint = table.hint {
            Text(hint).modifier(Bubble())
        } else if table.selection == nil, !table.cards.isEmpty, !editsNextSize {
            Text("Tap a card to change it, drag to move it").modifier(Bubble())
        }
    }

    private struct Bubble: ViewModifier {
        func body(content: Content) -> some View {
            content
                .font(.subheadline.weight(.semibold))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .background(Color.ink.opacity(0.78), in: Capsule())
        }
    }

    // MARK: Bottom

    @ViewBuilder private var bottom: some View {
        if let card = table.selected {
            CardPanel(table: table, card: card)
        } else {
            VStack(spacing: 12) {
                if editsNextSize {
                    HStack {
                        Text("Size of the next card").font(.headline)
                        Spacer()
                        Button("Done") { editsNextSize = false }
                            .buttonStyle(PillStyle(isMain: true))
                            .accessibilityIdentifier("sizeDone")
                    }
                    SizeEditor(table: table, size: table.nextSize)
                } else {
                    chooser
                }
                HStack {
                    Text(table.cards.count == 1 ? "1 card" : "\(table.cards.count) cards")
                        .font(.subheadline)
                        .monospacedDigit()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityIdentifier("count")
                    Button { table.place() } label: {
                        Label("Place", systemImage: "plus")
                            .font(.title3.bold())
                            .fixedSize()
                            .padding(.horizontal, 22)
                            .frame(height: 56)
                            .foregroundStyle(.white)
                            .background(Color.sauce, in: Capsule())
                    }
                    .opacity(table.canPlace ? 1 : 0.5)
                    .accessibilityIdentifier("place")
                    PhotoButton(table: table).frame(maxWidth: .infinity, alignment: .trailing)
                }
            }
            .modifier(Tray())
        }
    }

    private var chooser: some View {
        HStack(spacing: 10) {
            ForEach(CardKind.allCases) { kind in
                let isChosen = table.nextKind == kind
                Button { table.nextKind = kind } label: {
                    HStack(spacing: 8) {
                        Image(kind.thumbnailName)
                            .resizable()
                            .aspectRatio(3 / 4, contentMode: .fit)
                            .frame(height: 60)
                            .clipShape(RoundedRectangle(cornerRadius: 5))
                        Text(kind.name).font(.headline).fixedSize()
                    }
                    .padding(6)
                    .padding(.trailing, 8)
                    .foregroundStyle(isChosen ? Color.ink : Color.cream)
                    .background(isChosen ? Color.bun : Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                }
                .accessibilityAddTraits(isChosen ? .isSelected : [])
                .accessibilityIdentifier("choose-\(kind.id)")
            }
            Button { editsNextSize = true } label: {
                VStack(spacing: 3) {
                    Image(systemName: "ruler").font(.headline)
                    Text(table.nextSize.text.replacingOccurrences(of: " × ", with: "×"))
                        .font(.caption.weight(.semibold))
                        .monospacedDigit()
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.8)
                }
                .padding(.horizontal, 6)
                .frame(maxWidth: .infinity, minHeight: 72)
                .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
            }
            .accessibilityLabel("Size of the next card, \(table.nextSize.text)")
            .accessibilityIdentifier("nextSize")
        }
    }
}

/// The dark area at the bottom that holds the controls.
struct Tray: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(12)
            .background(Color.ink.opacity(0.94), in: RoundedRectangle(cornerRadius: 24))
    }
}

struct PillStyle: ButtonStyle {
    var isMain = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .foregroundStyle(isMain ? Color.ink : Color.cream)
            .background(isMain ? Color.bun : Color.white.opacity(0.14), in: Capsule())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

struct PhotoButton: View {
    let table: TableController

    var body: some View {
        Button { Task { await table.takePhoto() } } label: {
            Image(systemName: "camera.fill")
                .font(.title3)
                .frame(width: 56, height: 56)
                .foregroundStyle(Color.ink)
                .background(Color.cream, in: Circle())
        }
        .accessibilityLabel("Take a photo and save it")
        .accessibilityIdentifier("photo")
    }
}

/// The point that distances are measured to and that new cards land on.
private struct AimDot: View {
    let isReady: Bool

    var body: some View {
        Circle()
            .fill(isReady ? Color.sauce : Color.white.opacity(0.5))
            .frame(width: 10, height: 10)
            .overlay(Circle().stroke(.white, lineWidth: 2))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

private struct TroubleScreen: View {
    let trouble: TableController.Trouble

    var body: some View {
        VStack(spacing: 14) {
            switch trouble {
            case .cameraDenied:
                Text("Camera access is off").font(.title2.bold())
                Text("Turn on Camera for Hamburgasme Cards in Settings, then come back.")
                Button("Open Settings") { openSettings() }.buttonStyle(PillStyle(isMain: true))
            case .failed(let message):
                Text("AR stopped").font(.title2.bold())
                Text(message)
            }
        }
        .multilineTextAlignment(.center)
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.ink)
    }
}

@MainActor
private func openSettings() {
    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
}

private struct TableView: UIViewRepresentable {
    let table: TableController

    func makeUIView(context: Context) -> ARView { table.view }
    func updateUIView(_ view: ARView, context: Context) {}
}

#if targetEnvironment(simulator)
/// The exact state of every card, for the automatic tests. It is not in the app for the iPhone.
private struct TestReadout: View {
    @ObservedObject var table: TableController

    var body: some View {
        Text(table.cards.map { card in
            let p = card.position
            return "\(card.id.uuidString.prefix(8)),\(card.kind.rawValue),\(card.size.width),\(card.size.height),\(card.size.thickness),"
                + String(format: "%.4f,%.4f,%.4f", p.x, p.z, card.yaw)
        }.joined(separator: ";"))
        .font(.system(size: 1))
        .opacity(0.02)
        .allowsHitTesting(false)
        .accessibilityIdentifier("state")
        .frame(maxHeight: .infinity, alignment: .top)
    }
}
#endif
