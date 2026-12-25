# 0068: stricter rules for the agents (REQ-050)

Every agent is still off. These rules hold in the database, whatever an agent is told.

- **Who it writes to.** A message goes only to the person the item is about, or, in a request from staff, to at most three people whose conversation it opened. A round or a To do writes to nobody. In a request from staff, a person who unsubscribed, switched support notices off or blocked our bot gets no message; a person who waits for an answer still gets one.
- **Whose record it opens.** While it answers one conversation, only the record of that person opens: a Telegram person their linked account, a cardholder their own, a contact form the account with the same email address, a website visitor and a social account none. The search and the list of leads are closed then.
- **What it says.** Links go only to piggybank.cards; the link that opens our bot is piggybank.cards/go/telegram. No other Telegram name. An amount, a percentage or a minimum must stand in the published facts at that moment. A post text and its picture text are checked like a message.
- **What it changes.** The support agent no longer closes To dos: the work of a person closes each kind it sees. The admin agent prepares closing only a crash To do or an incident that has not come back for 48 hours, never one about money. A lead becomes spam only from new. A blocked chat is never opened again by closing it. At most 3 To dos (due within 90 days, no duplicate, no names) and 2 bug reports for one item, 10 changes in all.
- **What it sees.** Private keys and long codes in an answer show as `(hidden)`. The record keeps them, and no read of an agent has a field an Admin needs that this removes: transfer references are not in any of them, only in what people write themselves.
- An empty To do list now counts as read; before, a To do could not be added when the list was empty.
- Backward compatible: two new columns with a default and changed functions. The previous image runs on this schema.
- Test: db/tests/66_role_agents.sql. Schema marker 0069 (`0069_learn_content.sql` carries the guides).
