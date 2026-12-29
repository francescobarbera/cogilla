import Foundation

/// The texts. `it.json` is the site's own catalogue (design/i18n/it.json), so the two always say the same thing;
/// `app-strings.json` adds the few that only the app needs.
enum Catalogue {
    static let table: [String: String] = {
        ["it", "app-strings"].reduce(into: [:]) { all, name in
            guard let url = Bundle.main.url(forResource: name, withExtension: "json"),
                  let data = try? Data(contentsOf: url),
                  let part = try? JSONDecoder().decode([String: String].self, from: data) else { return }
            all.merge(part) { $1 }
        }
    }()
    static let locale = Locale(identifier: "it_IT")
}

/// Looks up a text and fills its {placeholders}. An unknown key comes back as it is, so gaps are visible.
func t(_ key: String, _ values: [String: any CustomStringConvertible] = [:]) -> String {
    guard var text = Catalogue.table[key] else { return key }
    for (name, value) in values { text = text.replacingOccurrences(of: "{\(name)}", with: value.description) }
    return text
}

/// `key.one` or `key.many`, with {n} filled in.
func plural(_ key: String, _ n: Double, _ values: [String: any CustomStringConvertible] = [:]) -> String {
    t(n == 1 ? "\(key).one" : "\(key).many", values.merging(["n": number(n)]) { $1 })
}

/// A score in the Italian style: "1,5".
func number(_ n: Double) -> String {
    n.formatted(.number.precision(.fractionLength(0...1)).locale(Catalogue.locale))
}

func percent(_ v: Double) -> String { "\(Int((v * 100).rounded()))%" }

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    /// Cuts to the server's limit, which counts UTF-16 units.
    func limited(to max: Int) -> String {
        var s = self
        while s.utf16.count > max { s.removeLast() }
        return s
    }
    var capitalizedFirst: String { prefix(1).uppercased(with: Catalogue.locale) + dropFirst() }
}
