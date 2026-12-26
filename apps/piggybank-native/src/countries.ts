import NAMES from './country-names.json';

// A country's name from its two letters. The phone's own engine has no Intl.DisplayNames, so the names (Canadian English,
// the same as the website's) are kept here; countries.test.ts compares them.
export const countryName = (code: string): string => (NAMES as Record<string, string>)[code.toUpperCase()] ?? code;
