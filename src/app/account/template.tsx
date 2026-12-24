import '@/styles/bot.css';
import { TgShell } from '@/features/card/TgApp';

// Around every account page: what it needs when it is opened inside Telegram (nothing anywhere else).
export default function Template({ children }: { children: React.ReactNode }) { return <><TgShell />{children}</>; }
