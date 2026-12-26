import { createContext, useContext, type ReactNode } from 'react';

/** True inside a read-only view of somebody's account: buttons that change something and the fields they send are not drawn. */
export const ReadOnlyCtx = createContext(false);
export const useReadOnly = (): boolean => useContext(ReadOnlyCtx);
/** What only the person themselves can do. */
export function Acts({ children }: { children: ReactNode }) { return useReadOnly() ? null : <>{children}</>; }
