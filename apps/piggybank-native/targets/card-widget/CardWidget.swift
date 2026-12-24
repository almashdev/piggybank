import SwiftUI
import WidgetKit

/// What the app wrote (src/widget-data.ts). Every field has a value of its own, so the widget always has words to show.
struct Snap: Codable {
  var state = "none", title = "PiggyBank", line = "Open the app to see your card here", last4 = "", balance = "", recent = ""
  init() {}
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    let d = Snap()
    state = try c.decodeIfPresent(String.self, forKey: .state) ?? d.state
    title = try c.decodeIfPresent(String.self, forKey: .title) ?? d.title
    line = try c.decodeIfPresent(String.self, forKey: .line) ?? d.line
    last4 = try c.decodeIfPresent(String.self, forKey: .last4) ?? ""
    balance = try c.decodeIfPresent(String.self, forKey: .balance) ?? ""
    recent = try c.decodeIfPresent(String.self, forKey: .recent) ?? ""
  }
  /// No snapshot, no shared storage or a snapshot that cannot be read: the default words, never "signed out" and never nothing.
  static func read() -> Snap {
    guard let json = UserDefaults(suiteName: "group.cards.piggybank.app")?.string(forKey: "card"), let data = json.data(using: .utf8) else { return Snap() }
    return (try? JSONDecoder().decode(Snap.self, from: data)) ?? Snap()
  }
}
struct Entry: TimelineEntry { let date: Date; let snap: Snap }
struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: Date(), snap: Snap()) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(Entry(date: Date(), snap: Snap.read())) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) { completion(Timeline(entries: [Entry(date: Date(), snap: Snap.read())], policy: .after(Date().addingTimeInterval(3600)))) }
}
struct CardView: View {
  let snap: Snap
  private var words: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(snap.title).font(.headline).lineLimit(1)
      Text(snap.last4.isEmpty ? snap.line : "\(snap.line), ending \(snap.last4)").font(.caption).lineLimit(2)
      if !snap.balance.isEmpty { Text(snap.balance).font(.title3.bold()).lineLimit(1).minimumScaleFactor(0.7).privacySensitive() }
      if !snap.recent.isEmpty { Text(snap.recent).font(.caption2).lineLimit(1).privacySensitive() }
    }
    .foregroundColor(.white)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
  private var back: LinearGradient { LinearGradient(colors: [Color(red: 0.76, green: 0.09, blue: 0.42), Color(red: 0.48, green: 0.12, blue: 0.46)], startPoint: .topLeading, endPoint: .bottomTrailing) }
  var body: some View {
    if #available(iOS 17.0, *) { words.containerBackground(for: .widget) { back } } else { words.padding().background(back) }
  }
}
@main
struct CardWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "CardWidget", provider: Provider()) { CardView(snap: $0.snap).widgetURL(URL(string: "piggybank://account")) }
      .configurationDisplayName("PiggyBank card")
      .description("Your card and its state at a glance.")
      .supportedFamilies([.systemSmall, .systemMedium])
  }
}
