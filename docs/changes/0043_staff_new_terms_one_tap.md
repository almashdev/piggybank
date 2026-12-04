# 0043 Drawn signature for the staff agreement, and one tap to accept a new version

Almash REQ-049, REQ-056, REQ-046; CarmaCars REQ-178 (c5819ba7, 936d6d5b, de5a91bb), REQ-186 and REQ-671 (the staff agreement only).

- **REQ-186, REQ-671.** The staff agreement is signed by drawing a signature (`src/components/signature-pad.tsx`) beside the typed full name; a typed name alone is refused ("Draw your signature in the box to sign."). The drawing is a PNG data address of at most about 100 KB, kept in `pb.staff_agreement.drawn_png` and shown on the signed page. The name and the drawing go in one form post, so nothing waits for a field to be left. `app._drawn_ok` checks the drawing; `app._agreement_sign` is patched with `patch_fn`.
- **REQ-178.** When the staff agreement version changes, a team member who signed an earlier version is sent to the Staff agreement page at their next sign-in (`src/app/staff/layout.tsx`) and presses **Accept new terms**; nothing else is asked. The acceptance is a new `pb.staff_agreement` row (version, time, person) that carries the signature already on file (`again: true`; refused when no drawing is on file, then the full form shows). `app._agreement_state` returns `signed_before`, `can_tap` and the drawing.
- Cardholders already had one tap: the terms gate on the account home (`src/app/account/page.tsx`) shows once per terms version with one button.
- Not applicable here: owner agreements, renter terms and investor documents (PiggyBank has none of them; the investor portal documents come from the kit), and licensee licence agreements, which need a real signature of their own.
- Not ported: the ID comparison of the drawing (a non-KYC brand holds no ID image, and CLAUDE.md forbids asking for one), and the signed PDF job.
- Tests: `db/tests/22_notify_agreement.sql` (a typed name alone is refused, the drawing is kept) and the end of `db/tests/39_self_heal.sql` (the one-tap path).
