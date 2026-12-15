import SwiftUI

/// Shows progress, then what was read from the post, with buttons to carry on.
struct ResultView: View {
    @ObservedObject var reader: PostReader
    /// Opens the Recipe Box app (the share menu has its own way of doing this).
    var open: (URL) -> Void
    @State private var copied = false

    var body: some View {
        switch reader.state {
        case .idle:
            EmptyView()
        case .loading(let message):
            HStack(spacing: 10) { ProgressView(); Text(message).foregroundStyle(.secondary) }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("loading")
        case .failed(let message):
            Text(message)
                .foregroundStyle(.red)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityIdentifier("failed")
        case .done(let result):
            VStack(alignment: .leading, spacing: 10) {
                Text("Post read. Opening Recipe Box…")
                    .font(.headline)
                    .accessibilityIdentifier("done")
                HStack {
                    Button("Open in Recipe Box") {
                        if let url = PostReader.recipeBoxURL(caption: result.caption, source: reader.source, image: result.image, creator: result.creator, inApp: true) { open(url) }
                    }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("open")
                    Button(copied ? "Copied" : "Copy caption") {
                        UIPasteboard.general.string = result.caption
                        copied = true
                    }
                    .buttonStyle(.bordered)
                }
                Text(result.caption)
                    .font(.body)
                    .textSelection(.enabled)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                    .accessibilityIdentifier("caption")
                // How the post was read, for when something looks wrong.
                DisclosureGroup("Details") {
                    Text("Caption: \(result.caption.count) characters, from \(result.method)\n" + result.notes.joined(separator: "\n"))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .font(.caption)
                .accessibilityIdentifier("details")
            }
        }
    }
}
