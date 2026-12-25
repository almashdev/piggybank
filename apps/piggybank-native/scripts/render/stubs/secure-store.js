const m = (k) => 'ss.' + k;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
export async function getItemAsync(k) { return localStorage.getItem(m(k)); }
export async function setItemAsync(k, v) { localStorage.setItem(m(k), v); }
export async function deleteItemAsync(k) { localStorage.removeItem(m(k)); }
