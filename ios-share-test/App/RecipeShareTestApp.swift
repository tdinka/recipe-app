import SwiftUI

@main
struct RecipeShareTestApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}

struct ContentView: View {
    @StateObject private var reader = PostReader()
    @State private var link = ""
    @Environment(\.openURL) private var openURL

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Test build. Share a post to **Recipe Box Test** from Instagram or Safari, or paste a post link here.")
                        .foregroundStyle(.secondary)
                    TextField("https://www.instagram.com/reel/…", text: $link, axis: .vertical)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("link")
                    HStack {
                        Button("Read this post") {
                            if let url = PostReader.firstURL(in: link) { reader.read(url) }
                        }
                        .buttonStyle(.bordered)
                        .disabled(PostReader.firstURL(in: link) == nil)
                        Button("Paste") { link = UIPasteboard.general.string ?? "" }
                            .buttonStyle(.bordered)
                    }
                    ResultView(reader: reader) { openURL($0) }
                }
                .padding()
            }
            .navigationTitle("Recipe Box Test")
        }
    }
}
