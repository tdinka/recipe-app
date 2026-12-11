import SwiftUI

/// Shows progress, then the caption that was read, with a copy button.
struct ResultView: View {
    @ObservedObject var reader: PostReader
    /// Opens a web address; the app and the share menu each do this their own way.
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
                Text("Caption found (\(result.caption.count) characters)")
                    .font(.headline)
                Text("How: \(result.method)\n" + result.notes.joined(separator: "\n"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                HStack {
                    Button("Open in Recipe Box") {
                        if let url = PostReader.recipeBoxURL(caption: result.caption, source: reader.source, image: result.image) { open(url) }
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
            }
        }
    }
}
