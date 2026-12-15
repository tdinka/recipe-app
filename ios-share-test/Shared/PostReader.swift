import Foundation
import WebKit

/// What came back from reading one post.
struct PostResult {
    var caption: String
    /// The creator's handle, when the page says who posted it. Helps find the written recipe.
    var creator: String?
    /// The post's cover picture, when the page offers one.
    var image: URL?
    var method: String
    var notes: [String]
}

enum ReadState {
    case idle
    case loading(String)
    case done(PostResult)
    case failed(String)
}

/// Reads a social post's caption on the phone itself, the way a browser would,
/// so the request comes from the phone and not from the Recipe Box server.
@MainActor
final class PostReader: NSObject, ObservableObject, WKNavigationDelegate {
    @Published var state: ReadState = .idle

    private var webView: WKWebView?

    private static let safariUA =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"

    /// The post that was last read, without tracking tags.
    private(set) var source: URL?

    func read(_ url: URL) {
        let clean = Self.withoutTracking(url)
        source = clean
        Task { await run(clean) }
    }

    private func run(_ url: URL) async {
        var notes: [String] = []
        var best = ""
        var method = ""

        // 1. The post's normal page: the caption sits in a page tag.
        state = .loading("Reading the post…")
        let tags = await poll(url, script: Self.metaScript)
        let creator = Self.creator(in: tags, url: url)
        let meta = Self.stripInstagramPrefix(tags)
        notes.append("Page tags: \(meta.count) characters")
        if meta.count > best.count { best = meta; method = "Page tags" }
        let picture = await js(Self.imageScript)
        var image = URL(string: picture).flatMap { $0.scheme == "https" ? $0 : nil }
        // The same picture also sits on the page as a small square with no play
        // button on it. It shows up a moment after the tags, so ask a few times.
        var square: URL?
        if image != nil {
            for _ in 0..<6 {
                let found = await js(Self.squareImageScript)
                if let link = URL(string: found), link.scheme == "https" { square = link; break }
                try? await Task.sleep(nanoseconds: 500_000_000)
            }
        }
        if await js("(location.pathname.indexOf('/accounts/login')===0)?'yes':'no'") == "yes" {
            notes.append("The page redirected to a login screen")
        }

        // 2. Instagram's "embed" view of the post, which does not ask for a login.
        //    Its picture is full size and has no play button drawn on it, unlike
        //    the cover in the page tags. It is also the fallback for the caption.
        if let embed = Self.instagramEmbedURL(for: url) {
            state = .loading(best.count < 80 ? "Trying another way…" : "Getting the picture…")
            let clean = await poll(embed, script: Self.embedImageScript)
            if let found = URL(string: clean), found.scheme == "https" {
                image = found
                notes.append("Picture: full size, from the embed view")
            } else if let square {
                // Many posts have no embed view. The small square is soft but clean,
                // which beats the cover with a play button drawn on it.
                image = square
                notes.append("Picture: small square from the page (no embed view for this post)")
            } else {
                notes.append(image == nil ? "Picture: none found" : "Picture: cover from the page tags")
            }
            if best.count < 80 {
                var text = ""
                for _ in 0..<6 {
                    text = await js(Self.embedScript)
                    if !text.isEmpty { break }
                    try? await Task.sleep(nanoseconds: 600_000_000)
                }
                notes.append("Embed view: \(text.count) characters")
                if text.count > best.count { best = text; method = "Instagram embed view" }
            }
        } else {
            notes.append(image == nil ? "Picture: none found" : "Picture: found")
        }

        webView?.stopLoading()
        webView = nil
        let cleaned = best.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.isEmpty {
            state = .failed("Couldn't find any text on this post. It may be private, or the recipe may only be spoken in the video.\n" + notes.joined(separator: "\n"))
        } else {
            state = .done(PostResult(caption: cleaned, creator: creator, image: image, method: method, notes: notes))
        }
    }

    // MARK: - Web view plumbing

    private func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = .all
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        view.customUserAgent = Self.safariUA
        view.navigationDelegate = self
        return view
    }

    /// Opens the page and keeps asking it for the text, without waiting for the
    /// whole page (videos and all) to finish. Stops once the same text comes back
    /// twice, the load fails, or time runs out.
    private func poll(_ url: URL, script: String) async -> String {
        let view = makeWebView()
        webView = view
        loadEnded = nil
        view.load(URLRequest(url: url))
        var last = ""
        var quietAfterEnd = 0
        for _ in 0..<30 {
            try? await Task.sleep(nanoseconds: 600_000_000)
            let text = await js(script)
            if !text.isEmpty && text == last { return text }
            last = text
            if loadEnded == false { break }
            if loadEnded == true { quietAfterEnd += 1; if quietAfterEnd > 6 { break } }
        }
        return last
    }

    private var loadEnded: Bool?

    private func js(_ script: String) async -> String {
        guard let view = webView else { return "" }
        return await withCheckedContinuation { c in
            view.evaluateJavaScript(script) { value, _ in
                c.resume(returning: (value as? String) ?? "")
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loadEnded = true }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loadEnded = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loadEnded = false }

    // MARK: - Helpers

    /// Same idea as the Safari shortcut: the caption moves between tags, so take the longest.
    private static let metaScript = """
    (function(){var a='';['meta[property="og:description"]','meta[name="description"]','meta[property="og:title"]'].forEach(function(s){var m=document.querySelector(s);if(m&&m.content&&m.content.length>a.length)a=m.content;});return a;})()
    """

    private static let imageScript = "(function(){var m=document.querySelector('meta[property=\"og:image\"]');return (m&&m.content)||'';})()"

    /// The cover's file shown elsewhere on the page without the play button
    /// (Instagram marks the play-button version with "cmp1" in the link).
    private static let squareImageScript = #"""
    (function(){var m=document.querySelector('meta[property="og:image"]');if(!m||!m.content)return '';var f=m.content.split('?')[0].split('/').pop();if(!f)return '';var best='',w=0;Array.prototype.forEach.call(document.images,function(i){var u=i.currentSrc||i.src||'';if(u.indexOf('https://')!==0||u.indexOf(f)<0||/cmp1/.test(u))return;var n=i.naturalWidth||1;if(n>w){w=n;best=u;}});return best;})()
    """#

    /// The post's picture in the embed view: the largest uncropped version on offer.
    private static let embedImageScript = #"""
    (function(){var i=document.querySelector('img.EmbeddedMediaImage');if(!i)return '';var best='',score=0;(i.getAttribute('srcset')||'').split(',').forEach(function(p){var b=p.trim().split(/\s+/);if(b.length<2)return;var u=b[0],w=parseInt(b[1],10)||0;if(/[?&]stp=c\d/.test(u))return;var sc=w+(/_e35_/.test(u)?100000:0);if(sc>score){score=sc;best=u;}});return best||i.currentSrc||i.src||'';})()
    """#

    private static let embedScript = "(function(){var c=document.querySelector('.Caption');if(!c)return '';var t=c.cloneNode(true);t.querySelectorAll('.CaptionUsername,.CaptionComments').forEach(function(n){n.remove()});return t.innerText||'';})()"

    /// https://www.instagram.com/reel/ABC123/?x=y  ->  https://www.instagram.com/p/ABC123/embed/captioned/
    static func instagramEmbedURL(for url: URL) -> URL? {
        guard let host = url.host?.lowercased(), host == "instagram.com" || host.hasSuffix(".instagram.com") else { return nil }
        let parts = url.path.split(separator: "/").map(String.init)
        guard let i = parts.firstIndex(where: { ["p", "reel", "reels", "tv"].contains($0) }), i + 1 < parts.count else { return nil }
        return URL(string: "https://www.instagram.com/p/\(parts[i + 1])/embed/captioned/")
    }

    /// Who posted it: the handle in a TikTok link, or the name in front of Instagram's
    /// page tag ("12 likes, 3 comments - someone on May 1, 2026: ...").
    static func creator(in text: String, url: URL) -> String? {
        if let handle = url.path.split(separator: "/").first(where: { $0.hasPrefix("@") }) { return String(handle.dropFirst()) }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let pattern = #"^(?:[\d.,KMkm]+ likes?, [\d.,KMkm]+ comments? - )?(.{1,80}?) on (?:Instagram|[A-Z][a-z]+ \d{1,2}, \d{4}): ""#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed)),
              let range = Range(match.range(at: 1), in: trimmed) else { return nil }
        return String(trimmed[range])
    }

    /// Page tags read like: someone on May 1, 2026: "caption". (sometimes with like counts in front).
    static func stripInstagramPrefix(_ text: String) -> String {
        let pattern = #"^(?:[\d.,KMkm]+ likes?, [\d.,KMkm]+ comments? - )?.{1,120}? on (?:Instagram|[A-Z][a-z]+ \d{1,2}, \d{4}): ""#
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let range = trimmed.range(of: pattern, options: .regularExpression) else { return trimmed }
        var rest = String(trimmed[range.upperBound...])
        if rest.hasSuffix("\".") { rest.removeLast(2) } else if rest.hasSuffix("\"") { rest.removeLast() }
        return rest
    }

    /// Share links carry a tag (?igsh=…, ?cnvx=…) that identifies who shared them.
    /// The post loads without it, so drop it before going anywhere.
    static func withoutTracking(_ url: URL) -> URL {
        guard let host = url.host?.lowercased(),
              host == "instagram.com" || host.hasSuffix(".instagram.com") || host.hasSuffix("tiktok.com"),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return url }
        parts.query = nil
        parts.fragment = nil
        return parts.url ?? url
    }

    /// Where Recipe Box lives. Set per build (RECIPE_BOX_ORIGIN); the live site by default.
    static var recipeBoxOrigin: String {
        let value = (Bundle.main.object(forInfoDictionaryKey: "RecipeBoxOrigin") as? String) ?? ""
        return value.isEmpty ? "https://recipes.tsegadinka.com" : value
    }

    /// The Add a recipe page with the caption handed over, the same way the Safari
    /// shortcut does it. The caption is trimmed so the address stays short enough
    /// for the server to accept.
    ///
    /// With `inApp`, the address is a recipebox:// link instead, which opens the
    /// Recipe Box app on that same page (used by the share menu).
    static func recipeBoxURL(caption: String, source: URL?, image: URL? = nil, creator: String? = nil, inApp: Bool = false) -> URL? {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        var address = inApp ? "recipebox://add?" : recipeBoxOrigin + "/recipes/new?"
        if let source, let link = source.absoluteString.addingPercentEncoding(withAllowedCharacters: allowed) {
            address += "sharedUrl=" + link + "&"
        }
        if let image, let link = image.absoluteString.addingPercentEncoding(withAllowedCharacters: allowed), link.count < 3000 {
            address += "sharedImage=" + link + "&"
        }
        if let creator, let name = creator.addingPercentEncoding(withAllowedCharacters: allowed) {
            address += "sharedBy=" + name + "&"
        }
        var chars = Array(caption)
        var encoded = ""
        repeat {
            encoded = String(chars).addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
            chars = Array(chars.dropLast(200))
        } while address.count + encoded.count > 11000
        return URL(string: address + "sharedText=" + encoded)
    }

    /// Finds the first web link in shared text.
    static func firstURL(in text: String) -> URL? {
        let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
        let match = detector?.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))
        guard let url = match?.url, let scheme = url.scheme, scheme.hasPrefix("http") else { return nil }
        return url
    }
}
