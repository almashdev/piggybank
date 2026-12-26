# 0124: an agent always answers, and never promises money (REQ-050)

- **Nobody is left without a word.** When an agent stops on a question in Telegram, the website chat or the support messages, the person gets one short fixed text: we have your message, a person on our team will reply. It is sent once in 12 hours, names no record and promises nothing. A contact form gets a to-do alone.
- **They still wait for a person.** The to-do stays open, a lead stays new, and the alerts of 0120 (one hour, four hours) keep counting from their own message.
- **"A person will reply" ends nothing.** When the last message of an agent leaves it to a person, the work is handed over and the to-do opens, whatever the agent calls it.
- **One clock.** A person who writes again keeps the time of their first message that nobody answered.
- **The rest is answered.** A sentence that is refused is left out or written again, and the answer goes. "Done" is refused while somebody waits.
- **Money and promises.** No agent promises a refund, a credit, a waived fee or free time, in any wording. None tells a person to hold off paying.
- **Paused work goes back in the queue** instead of to a person, unless a person wrote meanwhile.
- **Only a person writes to them:** the Agents page sets and takes off the mark of 0120 for the conversation. The fixed text obeys it too.

The rules come from the shared kit (0.104.0, `sql/agents-always-answer.sql.tmpl`). Test: `db/tests/99_zzzz_agents_always.sql`. After a rollback the older image still works: no column or argument was removed.
