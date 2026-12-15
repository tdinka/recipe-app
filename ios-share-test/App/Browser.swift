import Combine
import SwiftUI
import WebKit

/// Puts the web view on screen.
struct WebViewHost: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

/// Owns the web view that shows Recipe Box, and the pieces the website can't do
/// on its own: reading Instagram posts, opening outside links in Safari, and
/// showing the site's "Are you sure?" questions.
@MainActor
final class Browser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let webView: WKWebView
    /// Set when the site can't be loaded (no connection, server down).
    @Published var loadProblem: String?
    /// Shown while an Instagram post is being read.
    @Published var readingMessage: String?
    @Published var readProblem: String?

    private let reader = PostReader()
    private var watching: AnyCancellable?
    private var lastRequested: URL?

    private var origin: URL { URL(string: PostReader.recipeBoxOrigin)! }

    override init() {
        let config = WKWebViewConfiguration()
        // The default store keeps the sign-in between launches.
        config.websiteDataStore = .default()
        // Lets the website tell it is running inside the app.
        config.applicationNameForUserAgent = "RecipeBoxApp/1.0"
        config.allowsInlineMediaPlayback = true
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()

        config.userContentController.add(self, name: "recipeBox")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0xFC / 255, green: 0xFC / 255, blue: 0xFA / 255, alpha: 1)
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(pulledToRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        // The reader reports progress, then either the post or a reason it failed.
        watching = reader.$state.sink { [weak self] state in
            guard let self else { return }
            switch state {
            case .idle:
                break
            case .loading(let message):
                self.readingMessage = message
            case .failed(let message):
                self.readingMessage = nil
                self.readProblem = message.components(separatedBy: "\n").first ?? message
            case .done(let result):
                self.readingMessage = nil
                if let url = PostReader.recipeBoxURL(caption: result.caption, source: self.reader.source, image: result.image, creator: result.creator) {
                    self.load(url)
                }
            }
        }

        load(origin)
    }

    func load(_ url: URL) {
        lastRequested = url
        loadProblem = nil
        webView.load(URLRequest(url: url))
    }

    func retry() { load(lastRequested ?? origin) }

    @objc private func pulledToRefresh(_ sender: UIRefreshControl) {
        webView.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { sender.endRefreshing() }
    }

    /// recipebox://add?sharedUrl=…&sharedText=…  ->  the site's Add a recipe page.
    func open(appLink: URL) {
        guard appLink.scheme == "recipebox",
              let parts = URLComponents(url: appLink, resolvingAgainstBaseURL: false) else { return }
        var address = PostReader.recipeBoxOrigin + "/recipes/new"
        if let query = parts.percentEncodedQuery, !query.isEmpty { address += "?" + query }
        if let url = URL(string: address) { load(url) }
    }

    // MARK: - Messages from the website

    /// The Add a recipe page sends {type: "readPost", url: "https://www.instagram.com/…"}
    /// when an Instagram link is pasted, because only the phone can read the post.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.host == origin.host,
              let body = message.body as? [String: Any],
              body["type"] as? String == "readPost",
              let text = body["url"] as? String,
              let url = PostReader.firstURL(in: text) else { return }
        reader.read(url)
    }

    // MARK: - Where links go

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.allow); return }
        let scheme = url.scheme?.lowercased() ?? ""
        // Email, phone and other app links leave the app.
        if !["http", "https", "about", "blob", "data"].contains(scheme) {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        // A tapped link to another website opens in Safari; Recipe Box stays here.
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        if mainFrame, action.navigationType == .linkActivated, scheme.hasPrefix("http"), url.host != origin.host {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    /// Links that ask for a new tab ("View original", photo credits).
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if url.host == origin.host { webView.load(action.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loadProblem = nil }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // -999 is a load replaced by a newer one; 102 is a link handed to Safari.
        if code == NSURLErrorCancelled || code == 102 { return }
        loadProblem = error.localizedDescription
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // MARK: - The site's pop-up questions

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert) { completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        present(alert) { completionHandler(nil) }
    }

    /// Shows a pop-up; if there is nowhere to show it, answers "no" so the page isn't left waiting.
    private func present(_ alert: UIAlertController, otherwise: () -> Void) {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        var top = scene?.windows.first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        if let top { top.present(alert, animated: true) } else { otherwise() }
    }
}
