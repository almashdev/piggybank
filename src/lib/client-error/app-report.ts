// An error report of our own phone app (kit native-app/problem): "App <version> ios: <message>" or the same for android.
export const isAppReport = (b: { kind?: unknown; message?: unknown } | null): boolean =>
  b?.kind === 'client_error' && typeof b.message === 'string' && /^App \S{1,20} (ios|android)\b/.test(b.message);
