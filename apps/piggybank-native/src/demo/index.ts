import recorded from './answers.json';
import { demoFetch, type Recorded } from './demo';

const all = recorded as Recorded;
/** The sample build's stand-in for the network, null in every real build (metro.config.js gives an empty module there). */
export const demo = (base: string) => (Object.keys(all).length ? demoFetch(base, all) : null);
