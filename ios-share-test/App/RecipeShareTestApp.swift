import SwiftUI

@main
struct RecipeShareTestApp: App {
    @StateObject private var browser = Browser()

    var body: some Scene {
        WindowGroup {
            RootView(browser: browser)
                // The share menu hands a post over with a recipebox:// link.
                .onOpenURL { browser.open(appLink: $0) }
        }
    }
}

/// The whole app: the Recipe Box website, full screen, with a few native helpers on top.
struct RootView: View {
    @ObservedObject var browser: Browser

    private static let paper = Color(red: 0xED / 255, green: 0xF2 / 255, blue: 0xF3 / 255)
    private static let brick = Color(red: 0xC6 / 255, green: 0x34 / 255, blue: 0x26 / 255)

    var body: some View {
        ZStack {
            Self.paper.ignoresSafeArea()
            // The site draws its own bottom bar down to the screen edge, so only the
            // top (clock and battery) is kept clear.
            WebViewHost(webView: browser.webView)
                .ignoresSafeArea(.container, edges: .bottom)
                .ignoresSafeArea(.keyboard)

            if let problem = browser.loadProblem {
                VStack(spacing: 12) {
                    Text("Can't reach Recipe Box").font(.headline)
                    Text(problem).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Try again") { browser.retry() }.buttonStyle(.borderedProminent)
                }
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Self.paper)
                .accessibilityIdentifier("offline")
            }

            if let message = browser.readingMessage {
                VStack(spacing: 12) {
                    ProgressView()
                    Text(message).foregroundStyle(.secondary)
                }
                .padding(24)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .accessibilityIdentifier("reading")
            }
        }
        .tint(Self.brick)
        .alert("Couldn't read that post", isPresented: Binding(
            get: { browser.readProblem != nil },
            set: { if !$0 { browser.readProblem = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(browser.readProblem ?? "")
        }
    }
}
