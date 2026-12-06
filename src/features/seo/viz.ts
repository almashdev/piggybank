import type { VizSection, VizStat } from '@almash/kit/seo-viz';
import type { Fact } from './page';

// REQ-081: maps a page's own facts and text to the kit's visual board. Every tile is a sourced fact of the page; nothing is made up here.
const iconOf = (label: string) => (/fee|cost|price|rate|charge/i.test(label) ? 'dollar' : /limit|max|min|cap/i.test(label) ? 'gauge' : /time|minute|hour|day|speed|confirm/i.test(label) ? 'clock' : 'coin');
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export function factsSection(heading: string, facts: Fact[]): VizSection {
  const short = facts.filter((f) => f.value.length <= 26);
  const stats: VizStat[] = short.map((f, i) => ({ value: f.value, label: f.label, icon: iconOf(f.label), key: i < 6 }));
  return { id: 'numbers', heading, icon: 'chart', paras: [], stats, table: { head: ['Fact', 'Value', 'Source and date'], rows: facts.map((f) => [f.label, f.value, `${f.source}, ${day(f.as_of)}`]) } };
}
export const textSection = (id: string, heading: string, paras: string[], icon = 'sparkle'): VizSection => ({ id, heading, icon, paras });
export const stepsSection = (steps: string[]): VizSection => ({ id: 'steps', heading: 'Step by step', icon: 'route', paras: [], timeline: steps.map((t, i) => ({ when: `Step ${i + 1}`, title: t })) });
export const linkSection = (id: string, heading: string, items: Array<{ href: string; label: string }>, icon = 'route'): VizSection => ({ id, heading, icon, paras: [], links: items });
