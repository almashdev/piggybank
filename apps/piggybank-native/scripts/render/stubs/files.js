// A small file store in memory, with the parts of expo-file-system the app uses.
const mem = new Map();
const uri = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/').replace(/([^:])\/+/g, '$1/');
export class Directory { constructor(...p) { this.uri = uri(p); } get exists() { return [...mem.keys()].some((k) => k.startsWith(this.uri)); } create() {} delete() { for (const k of [...mem.keys()]) if (k.startsWith(this.uri)) mem.delete(k); } list() { return [...mem.keys()].filter((k) => k.startsWith(this.uri)).map((k) => new File(k)); } }
export class File { constructor(...p) { this.uri = uri(p); } get exists() { return mem.has(this.uri); } create() { mem.set(this.uri, new Uint8Array()); } async write(b) { this.writeSync(b); } writeSync(b) { mem.set(this.uri, typeof b === 'string' ? new TextEncoder().encode(b) : b); } bytesSync() { return mem.get(this.uri); } async bytes() { return mem.get(this.uri); } textSync() { return new TextDecoder().decode(mem.get(this.uri)); } async text() { return this.textSync(); } delete() { mem.delete(this.uri); } }
export const Paths = { document: new Directory('mem://doc'), cache: new Directory('mem://cache') };
