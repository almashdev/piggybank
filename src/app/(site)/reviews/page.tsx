import type { Metadata } from 'next';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { reviews as reviewsLd } from '@almash/kit/src/seo/jsonld.ts';
import { reviewsPublic } from '@/server/seo';

// Reviews are real only: each one was written by a cardholder about an order they paid for, and the database refuses
// any other. Nothing here is written by us. With no review yet the page says so and stays out of search.
const path = '/reviews';
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const r = await reviewsPublic(5_000);
  const m = meta({ title: 'PiggyBank reviews from cardholders', path, description: 'Reviews of PiggyBank concierge orders, each written by a cardholder about an order they paid for. Shown as written, good or bad.' });
  return r.count > 0 ? m : { title: m.title, description: m.description, robots: { index: false, follow: true } };
}
const stars = (n: number) => `${'★'.repeat(n)}${'☆'.repeat(5 - n)}`;
export default async function Page() {
  const r = await reviewsPublic(5_000);
  const ld = reviewsLd(r.items.map((x) => ({ rating: x.rating, body: x.body, date: x.at, name: 'PiggyBank cardholder' })));
  return (
    <Shell path={path} trail={[['Home', '/'], ['Reviews']]} ld={ld ? [{ '@type': 'Product', name: 'PiggyBank concierge', aggregateRating: ld.aggregateRating, review: ld.review }] : []}>
      <div className="wrap narrow page">
        <p className="kicker">Reviews</p><h1>What cardholders wrote</h1>
        <p className="lead">Only a cardholder with a paid order can leave a review, one per order. We show them as written. A person on our team reads each one before it appears.</p>
        {r.count === 0 ? <div className="card"><h2>No reviews yet</h2><p>When cardholders review their orders, the reviews appear here. We never write our own.</p></div>
          : <><p>{`${r.average} out of 5, from ${r.count} ${r.count === 1 ? 'review' : 'reviews'}.`}</p>
            {r.items.map((x) => <article className="card" key={x.id} style={{ marginBottom: 12 }}>
              <p className="stars" aria-label={`${x.rating} out of 5 stars`}>{stars(x.rating)}</p><p>{x.body}</p>
              <p className="muted">{x.offer} at {x.business} · {new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</p>
              {x.reply && <p className="bubble">{x.reply}<small>Reply from PiggyBank</small></p>}</article>)}</>}
        <h2 style={{ marginTop: 32 }}>Questions about the card?</h2>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
