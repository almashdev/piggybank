import { conciergeExample, usd, type SiteData } from './figures.ts';

/** The marked example of a concierge price. */
export function Ticket({ d }: { d: SiteData }) {
  const ex = conciergeExample(d); if (!ex) return null;
  return <div className="ticket" role="img" aria-label={`Example: a hotel stay with a public price of ${usd(ex.retail)} costs ${usd(ex.price)} through the concierge.`}><span className="ticket-tag">Example</span><p><b>Hotel, 3 nights</b><small>Two guests, breakfast included</small></p><dl><dt>Public price</dt><dd><s>{usd(ex.retail)}</s></dd><dt>Your price</dt><dd>{usd(ex.price)}</dd></dl><p className="ticket-foot">Nothing is charged until you accept.</p></div>;
}
