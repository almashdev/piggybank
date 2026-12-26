# December 26, 2026: an app form shows what was just saved (REQ-084, platform REQ-135)

- **App, Admin and Team:** a form that opens with saved values went back to the values from before the save. On Staff alerts, Telegram was
  switched on and saved, the form then said Off, and a second press on Save switched it off again. Each field nobody typed in now follows
  the saved value (`useSavedFields`, kit 0.99.10, once in each of the two shared forms).
- **Refusals:** when one of our own database functions refuses because something exists ("That email already belongs to an investor."), the
  person reads those words, not "That already exists." (`dbMessage`).
- **Kit 0.99.10:** the same refusal twice in a row keeps what was typed, and a save no longer loads the page anew.

Tried in the web render of the app on a local copy: the fault seen before the change, gone after it, saved twice and opened again.

No database change.
