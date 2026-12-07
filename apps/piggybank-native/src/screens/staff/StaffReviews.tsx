import { Button, H1, Note, P } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { stars, when } from '../../staff';
import { useNav } from '../../nav';
import { Bubble, DoForm, Page, Section, StaffList, Status, Tap, useGo } from './kit';

interface R { id: string; rating: number; body: string; status: string; created_at: string; reply: string | null; business: string; cardholder_id: string; is_test: boolean }

// Reviews from cardholders with a paid order. Publish or hide each one; the words and the stars cannot be changed.
export function StaffReviews({ id }: { id?: string }) {
  const { push } = useNav();
  if (id) return <ReviewCard id={id} />;
  return (
    <StaffList title="Reviews" purpose="Reviews from cardholders with a paid order. Read each one, then publish or hide it. The words and the stars cannot be changed by anyone, and a review cannot be added from here. A review from a test account never shows on the site."
      topics={['reviews']} load={() => door.read<R[]>('staff', 'reviews')} empty="No reviews yet. Cardholders are asked by email a few days after an order is paid."
      rows={(rows) => rows.map((r) => ({ id: r.id, title: `${stars(r.rating)} ${r.business}`, detail: r.body, trailing: `${r.status}${r.is_test ? ' test' : ''}`, onPress: () => push('StaffReviews', { id: r.id }) }))} />
  );
}

function ReviewCard({ id }: { id: string }) {
  const go = useGo();
  return (
    <Page<R[]> load={() => door.read<R[]>('staff', 'reviews')} topics={['reviews']}>
      {(rows, reload) => {
        const r = rows.find((x) => x.id === id);
        if (!r) return <Note kind="bad">That review was not found.</Note>;
        return (<>
          <H1>{`${stars(r.rating)} ${r.business}`}</H1>
          <Status s={r.status === 'published' ? 'ok' : r.status === 'hidden' ? 'off' : 'new'} />
          <P quiet>{`${r.status}${r.is_test ? ' · test account' : ''} · ${when(r.created_at)}`}</P>
          <P>{r.body}</P>
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${r.cardholder_id}`)} />
          {r.reply ? <Bubble out body={r.reply} meta="Public reply" /> : null}
          {r.status !== 'published' ? <Tap title="Publish" name="review_set" set={{ id: r.id, status: 'published' }} done="Published." kind="primary" onDone={reload} /> : null}
          {r.status !== 'hidden' ? <Tap title="Hide" name="review_set" set={{ id: r.id, status: 'hidden' }} done="Hidden." onDone={reload} /> : null}
          <Section title="Public reply"><DoForm name="review_set" set={{ id: r.id }} fields={[{ name: 'reply', label: 'Public reply (optional)', required: true, max: 1000 }]} submit="Save public reply" done="Saved." onDone={reload} /></Section>
        </>);
      }}
    </Page>
  );
}
