package cards.piggybank.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * The home screen widget. The layout itself already holds the PiggyBank name and "Open the app to see your card", so before the
 * first snapshot, after a restart and when a snapshot cannot be read, the widget still shows a full card and never an empty box.
 */
class CardWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    ids.forEach { manager.updateAppWidget(it, draw(context)) }
  }

  companion object {
    fun redraw(context: Context) {
      val manager = AppWidgetManager.getInstance(context) ?: return
      val ids = manager.getAppWidgetIds(ComponentName(context, CardWidgetProvider::class.java))
      ids.forEach { manager.updateAppWidget(it, draw(context)) }
    }

    private fun draw(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.card_widget)
      val saved = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(KEY, null)
      val snap = try { saved?.let { JSONObject(it) } } catch (e: Exception) { null }
      if (snap != null) {
        text(views, R.id.card_widget_title, snap.optString("title"))
        text(views, R.id.card_widget_line, listOf(snap.optString("line"), snap.optString("last4").let { if (it.isEmpty()) "" else "ending $it" }).filter { it.isNotEmpty() }.joinToString(", "))
        extra(views, R.id.card_widget_balance, snap.optString("balance"))
        extra(views, R.id.card_widget_recent, snap.optString("recent"))
      }
      val open = Intent(Intent.ACTION_VIEW, Uri.parse("piggybank://account")).setPackage(context.packageName)
      views.setOnClickPendingIntent(R.id.card_widget_root, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
      return views
    }

    /** A line that must always say something keeps the words of the layout when the snapshot has none. */
    private fun text(views: RemoteViews, id: Int, value: String) { if (value.isNotEmpty()) views.setTextViewText(id, value) }
    private fun extra(views: RemoteViews, id: Int, value: String) {
      views.setTextViewText(id, value)
      views.setViewVisibility(id, if (value.isEmpty()) View.GONE else View.VISIBLE)
    }
  }
}
