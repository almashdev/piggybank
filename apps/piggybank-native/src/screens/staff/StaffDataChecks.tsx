import { stop } from '@almash/kit/time';
import { Button, H1, H2, P } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { Page, Section, useGo } from './kit';
import { DataCheckBlock, type CheckIssue } from './DataCheckBlock';

interface Row { id: string; name: string; issues: CheckIssue[]; reminded_at: string | null; remind: boolean }

// Data checks, as the site's /staff/data-checks: every cardholder and partner business with details to check or fix.
export function StaffDataChecks() {
  const go = useGo();
  return (
    <Page<{ cardholders: Row[]; businesses: Row[] }> load={() => door.read('staff', 'data_checks')} topics={['support']}>
      {(d, reload) => (<>
        <H1>Data checks</H1>
        <P quiet>Details that are missing or need a look. Must fix ones stop the account; the others are warnings: put one off, mark it correct with the reason, or remind the person what to fix (once a day).</P>
        <H2>Cardholders</H2>
        {d.cardholders.length ? d.cardholders.map((r) => (<Section key={r.id} title={r.name} hint={r.reminded_at ? `Last reminder ${stop(when(r.reminded_at))}` : undefined}>
          <DataCheckBlock issues={r.issues} subject="cardholder" id={r.id} onDone={reload} may={r.remind} title={false} />
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${r.id}`)} />
        </Section>)) : <P quiet>Every active cardholder checks out.</P>}
        <H2>Partner businesses</H2>
        {d.businesses.length ? d.businesses.map((r) => (<Section key={r.id} title={r.name} hint={r.reminded_at ? `Last reminder ${stop(when(r.reminded_at))}` : undefined}>
          <DataCheckBlock issues={r.issues} subject="business" id={r.id} onDone={reload} may={r.remind} title={false} />
        </Section>)) : <P quiet>Every partner business checks out.</P>}
      </>)}
    </Page>
  );
}
