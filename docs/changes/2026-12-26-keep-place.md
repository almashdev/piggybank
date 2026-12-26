# December 26, 2026: a page stays where you are after a save (REQ-084, platform REQ-135)

- **Team, Admin and cardholder pages:** after a press on a form the page stays where the person is. A refused form keeps what was typed,
  in memory for ten seconds, never a password, a PIN or a file (`KeepPlace` of kit 0.99.5, once in the portal shell and once in the
  account layout).
- **Phone:** the Chat button steps aside while a person types, and the Report a bug tab stands clear of a pop-up.
- **iPad app:** a tab's large title stands over its column and no longer touches the side menu (kit 0.99.4). `PullActionsList` draws it for
  its own lists.

No database change.
