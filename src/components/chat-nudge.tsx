'use client';
import '@almash/kit/chat/chat.css';
import { ChatNudge } from '@almash/kit/chat/nudge';
import { chatLines } from '@/features/site/chat-lines';

/** One line about the page beside the chat button, four at most in a visit (kit chat/nudge). Loaded after the page. */
export function PiggyNudge({ path, open, onChat }: { path: string; open: boolean; onChat: (line: string) => void }) {
  return <ChatNudge name="PiggyBank" path={path} lines={chatLines(path)} off={open} onChat={onChat} />;
}
