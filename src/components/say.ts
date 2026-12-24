// How long a confirmation stays: long enough to read it (about 60 ms a letter), never under the usual time, never over 12 seconds.
export const sayMs = (text: string): number => Math.min(12_000, Math.max(4200, 1500 + text.length * 60));
