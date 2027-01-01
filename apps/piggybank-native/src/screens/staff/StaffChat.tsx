import { StaffInbox } from './StaffInbox';

/** The Chat tab: the one inbox, opened on the website chats (the site sends /staff/chat to the same place). */
export const StaffChat = () => <StaffInbox channel="chat" title="Website chat" purpose="Chats that visitors start on the website. The longest wait is first." />;
