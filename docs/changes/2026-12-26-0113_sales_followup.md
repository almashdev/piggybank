# 0113: a form left unfinished is a lead (REQ-112)

- **Unfinished forms.** A person who types an email address or a phone number in one of our forms and leaves is a lead after ten minutes, with one To do for Sales. Kit `sql/leads.sql.tmpl` and `leads` (0.93.1). The contact is kept for 90 days at most, nothing is kept after "Decline" on the cookie notice, and the form sent later becomes the one open lead.
- Nobody and nothing writes to such a lead by itself: no email, no text, no agent. A person reaches out once. The privacy policy says what is kept and for how long.
- Switch: setting `unfinished_forms_on` (1 on, 0 off).
- Tests: `db/tests/99_zz_unfinished_forms.sql`.
- Rollback: put the previous site version back; the table and the functions may stay.
