import ExpoModulesCore

// Under the scene life cycle a shortcut that starts the app is no longer in the launch options: it arrives as an event before
// JavaScript runs, and the shortcuts library sends that on to nobody. This keeps the last one until the app asks for it once.
private var last: String?

public class StartShortcutDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    last = shortcutItem.userInfo?["href"] as? String
    completionHandler(true)
  }
}

public class StartShortcutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StartShortcut")
    Function("take") { () -> String? in
      let href = last
      last = nil
      return href
    }
  }
}
