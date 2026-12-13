import SwiftUI

@main
struct RecipeShareTestApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}

/// The app's one screen: paste a post's link, and the recipe opens in Recipe Box.
/// Most of the time the app is used from the share menu instead (see ShareExt).
struct ContentView: View {
    @StateObject private var reader = PostReader()
    @State private var link = ""
    @Environment(\.openURL) private var openURL

    private static let brick = Color(red: 0xC8 / 255, green: 0x40 / 255, blue: 0x2A / 255)

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Save a recipe from Instagram")
                        .font(.title2.bold())
                    Text("In Instagram, tap the share arrow, then **Share to…**, then **Recipe Box**. Or copy the post's link and paste it here.")
                        .foregroundStyle(.secondary)
                    TextField("https://www.instagram.com/reel/…", text: $link, axis: .vertical)
                        .textFieldStyle(.roundedBorder)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("link")
                    HStack {
                        Button("Paste") { link = UIPasteboard.general.string ?? "" }
                            .buttonStyle(.bordered)
                        Button("Get recipe") {
                            if let url = PostReader.firstURL(in: link) { reader.read(url) }
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(PostReader.firstURL(in: link) == nil)
                        .accessibilityIdentifier("read")
                    }
                    ResultView(reader: reader) { openURL($0) }
                    Divider().padding(.top, 8)
                    Button("Open Recipe Box") {
                        if let url = URL(string: PostReader.recipeBoxOrigin) { openURL(url) }
                    }
                }
                .padding()
            }
            .navigationTitle("Recipe Box")
            .navigationBarTitleDisplayMode(.inline)
            .tint(Self.brick)
            // As soon as the post is read, go straight to Recipe Box's review screen.
            .onReceive(reader.$state) { state in
                guard case .done(let result) = state,
                      let url = PostReader.recipeBoxURL(caption: result.caption, source: reader.source, image: result.image) else { return }
                openURL(url)
            }
        }
    }
}
