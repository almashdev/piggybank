import { words } from '../../integrations/llm/index.ts';

/** Plain code for a form or an email: a question answers only a message that holds every one of its own words. */
export const asks = (question: string) => new RegExp([...words(question)].map((w) => `(?=[^]*\\b${w}\\b)`).join(''), 'i');
