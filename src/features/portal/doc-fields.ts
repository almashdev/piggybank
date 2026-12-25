/** The fields a document's text asks for, in order, without the ones filled in for it (name, email, date). */
export const fieldsOf = (body: string): string[] => [...new Set([...body.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/gi)].map((m) => m[1]!))].filter((f) => !['name', 'email', 'date'].includes(f));
