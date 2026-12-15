import Combine
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// The screen that appears when "Recipe Box" is picked in the share menu.
final class ShareViewController: UIViewController {
    private let reader = PostReader()
    private var watching: AnyCancellable?

    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(
            reader: reader,
            open: { [weak self] url in self?.openRecipeBox(url) },
            onDone: { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }
        ))
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)

        // As soon as the caption is in, open the Recipe Box app on its review screen.
        watching = reader.$state.sink { [weak self] state in
            guard let self, case .done(let result) = state,
                  let url = PostReader.recipeBoxURL(caption: result.caption, source: self.reader.source, image: result.image, creator: result.creator, inApp: true) else { return }
            self.watching = nil
            self.openRecipeBox(url)
        }

        Task { @MainActor in
            if let url = await sharedURL() {
                reader.read(url)
            } else {
                reader.state = .failed("Nothing with a web link was shared.")
            }
        }
    }

    /// A share menu screen can't open links the normal way, so ask the app that is
    /// showing it to do so, then close. If that fails the caption stays on screen
    /// with its buttons.
    private func openRecipeBox(_ url: URL) {
        var responder: UIResponder? = self
        while let current = responder {
            if let app = current as? UIApplication {
                // Share menu code isn't allowed to call "open" directly, so the call
                // is made by name.
                let selector = NSSelectorFromString("openURL:options:completionHandler:")
                guard app.responds(to: selector) else { return }
                typealias Open = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, (@convention(block) (Bool) -> Void)?) -> Void
                let call = unsafeBitCast(app.method(for: selector), to: Open.self)
                call(app, selector, url as NSURL, NSDictionary(), { [weak self] opened in
                    if opened { self?.extensionContext?.completeRequest(returningItems: nil) }
                })
                return
            }
            responder = current.next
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
    var open: (URL) -> Void
    var onDone: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView { ResultView(reader: reader, open: open).padding() }
                .navigationTitle("Recipe Box")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", action: onDone) } }
        }
    }
}
