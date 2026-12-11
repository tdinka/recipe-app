import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The screen that appears when "Recipe Box Test" is picked in the share menu.
final class ShareViewController: UIViewController {
    private let reader = PostReader()

    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(reader: reader) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)

        Task { @MainActor in
            if let url = await sharedURL() {
                reader.read(url)
            } else {
                reader.state = .failed("Nothing with a web link was shared.")
            }
        }
    }

    /// Apps share either a link or text with a link inside it.
    private func sharedURL() async -> URL? {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            if let url = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL,
               url.scheme?.hasPrefix("http") == true { return url }
        }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            if let text = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String,
               let url = PostReader.firstURL(in: text) { return url }
        }
        for item in items {
            if let text = item.attributedContentText?.string, let url = PostReader.firstURL(in: text) { return url }
        }
        return nil
    }
}

struct ShareView: View {
    @ObservedObject var reader: PostReader
    var onDone: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView { ResultView(reader: reader).padding() }
                .navigationTitle("Recipe Box Test")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: onDone) } }
        }
    }
}
