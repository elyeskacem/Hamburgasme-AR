import SwiftUI

@main
struct HamburgasmeCardsApp: App {
    @StateObject private var table = TableController()

    var body: some Scene {
        WindowGroup {
            TableScreen(table: table)
                .preferredColorScheme(.dark)
                .statusBarHidden()
        }
    }
}
