# R2A prep: iOS and Android apps

Prepared 2026-11-13. Nothing is built or submitted: that needs PiggyBank's own developer accounts, signing keys and
a Mac build runner. See docs/apps/README.md for what is in place and the numbered list of what is left.

In this release: the app config and plugin list copied from the platform's store app and re-branded
(`apps/piggybank`), the offline screen, store listing drafts written for PiggyBank, `/app`, the universal link and
app link files (served once the ids are set), and the user agent check, with unit tests that keep the site and the
app config in step.

Decision: the app asks for no camera and no location permission.
