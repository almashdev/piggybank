let cb = null;
export const setNotificationHandler = () => {}, setNotificationChannelAsync = async () => {}, setNotificationCategoryAsync = async () => {}, dismissAllNotificationsAsync = async () => {}, setBadgeCountAsync = async () => {}, scheduleNotificationAsync = async () => '', clearLastNotificationResponseAsync = async () => {};
export const AndroidImportance = { HIGH: 4, DEFAULT: 3 }, AndroidNotificationVisibility = { PRIVATE: 0 };
export const getPermissionsAsync = async () => ({ granted: true, canAskAgain: true }), requestPermissionsAsync = getPermissionsAsync;
export const getLastNotificationResponseAsync = async () => null;
export const addNotificationResponseReceivedListener = (f) => { cb = f; return { remove() { cb = null; } }; };
// a tapped alert: window.__tap('/staff/leads', 'not_me')
if (typeof window !== 'undefined') window.__tap = (url, action) => cb && cb({ actionIdentifier: action, notification: { request: { content: { data: { url } } } } });
