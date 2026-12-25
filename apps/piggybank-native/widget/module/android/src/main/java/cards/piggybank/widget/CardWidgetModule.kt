package cards.piggybank.widget

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Takes the widget's snapshot from the app (src/widget.ts), keeps it in the app's private storage and redraws every widget. */
class CardWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CardWidget")
    Function("set") { json: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(KEY, json).commit()
      CardWidgetProvider.redraw(context)
    }
  }
}
internal const val STORE = "cards.piggybank.widget"
internal const val KEY = "card"
