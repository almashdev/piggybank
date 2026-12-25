import ExpoModulesCore
import WidgetKit

/// Takes the widget's snapshot from the app (src/widget.ts), keeps it in the shared app group and redraws the widget.
public class CardWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CardWidget")
    Function("set") { (json: String) in
      UserDefaults(suiteName: "group.cards.piggybank.app")?.set(json, forKey: "card")
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
