import SwiftUI

/// The controls of the chosen card.
struct CardPanel: View {
    @ObservedObject var table: TableController
    let card: Card

    var body: some View {
        VStack(spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(card.kind.name) card").font(.headline)
                    Text(table.selectionDistance.map { "\(Centimetres.distance(metres: $0)) from the phone" } ?? "—")
                        .font(.subheadline)
                        .monospacedDigit()
                        .foregroundStyle(Color.cream.opacity(0.85))
                        .accessibilityIdentifier("cardDistance")
                }
                Spacer()
                Button("Done") { table.select(nil) }
                    .buttonStyle(PillStyle(isMain: true))
                    .accessibilityIdentifier("done")
            }
            SizeEditor(table: table, size: card.size)
            HStack(spacing: 8) {
                action("Turn", "rotate.left") { table.turnSelected() }
                action("Copy", "plus.square.on.square") { table.copySelected() }
                action("Delete", "trash") { table.deleteSelected() }
                PhotoButton(table: table)
            }
        }
        .modifier(Tray())
    }

    private func action(_ name: String, _ symbol: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) {
            VStack(spacing: 3) {
                Image(systemName: symbol).font(.headline)
                Text(name).font(.caption.weight(.semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 14))
        }
        .accessibilityIdentifier(name.lowercased())
    }
}

/// Width, height and thickness in cm: minus, the value to tap and type, plus.
struct SizeEditor: View {
    @ObservedObject var table: TableController
    let size: CardSize
    @State private var typing: CardSize.Side?
    @State private var typed = ""

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                ForEach(CardSize.Side.allCases) { side in
                    VStack(spacing: 5) {
                        Text(side.name).font(.caption.weight(.semibold))
                        Button {
                            typed = ""
                            typing = side
                        } label: {
                            Text(Centimetres.label(size[side]))
                                .font(.headline)
                                .monospacedDigit()
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                        }
                        .accessibilityLabel("\(side.name), \(Centimetres.label(size[side]))")
                        .accessibilityHint("Type a value")
                        .accessibilityIdentifier("value-\(side.id)")
                        HStack(spacing: 5) {
                            step(side, -1, "minus")
                            step(side, 1, "plus")
                        }
                    }
                }
            }
            HStack(spacing: 8) {
                Button { table.keepsShape.toggle() } label: {
                    Label(table.keepsShape ? "Shape locked" : "Shape free",
                          systemImage: table.keepsShape ? "lock.fill" : "lock.open.fill")
                }
                .buttonStyle(PillStyle())
                .accessibilityIdentifier("lock")
                Spacer()
                if !table.cards.isEmpty {
                    Button("Use for all") { table.useSizeForAll() }
                        .buttonStyle(PillStyle())
                        .accessibilityIdentifier("useForAll")
                }
                Button("Reset") { table.useStandardSize() }
                    .buttonStyle(PillStyle())
                    .accessibilityIdentifier("resetSize")
            }
        }
        .alert("\(typing?.name ?? "Size") in cm", isPresented: Binding(get: { typing != nil }, set: { if !$0 { typing = nil } }),
               presenting: typing) { side in
            TextField(Centimetres.number(size[side]), text: $typed).keyboardType(.decimalPad)
            Button("Cancel", role: .cancel) {}
            Button("Set") {
                if let value = Centimetres.parse(typed) { table.setSize(side, to: value) }
            }
        } message: { side in
            Text("From \(Centimetres.number(side.range.lowerBound)) to \(Centimetres.number(side.range.upperBound)) cm")
        }
    }

    private func step(_ side: CardSize.Side, _ sign: Double, _ symbol: String) -> some View {
        Button { table.setSize(side, to: size[side] + sign * side.step) } label: {
            Image(systemName: symbol)
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(Color.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 10))
        }
        .buttonRepeatBehavior(.enabled)
        .accessibilityLabel("\(sign < 0 ? "Less" : "More") \(side.name.lowercased())")
        .accessibilityIdentifier("\(symbol)-\(side.id)")
    }
}
