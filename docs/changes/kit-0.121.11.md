# Change record: a chat message with two questions gets two answers (kit 0.121.11, no migration)

- A visitor who asks two things in one message gets an answer to each. Before, the first ready answer that fitted was sent and the rest was dropped. What the site can't answer itself goes on to the team and the visitor is told so (platform REQ-142, REQ-145).
- `src/features/chat/guardrails.ts` and `src/server/site-ai.ts` ask each question on its own with the kit's `answerEach`.
- Test: src/features/chat/guardrails.test.ts, and the kit's `src/chat/parts.test.ts`.
