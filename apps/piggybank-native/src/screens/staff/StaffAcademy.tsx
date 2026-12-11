import { Button, Card, H1, H2, Note, P, Row } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { useNav } from '../../nav';
import { staffApi } from './api';
import { Page } from './kit';

const pct = (bps: number | null | undefined) => (bps == null ? '' : `${Math.round(bps / 100)}%`);
const STATUS = { passed: 'Passed', open: 'Open', locked: 'Locked' } as const;

// Short lessons for your role, each section ending with a quiz. Pass a quiz to open the next section.
export function StaffAcademy() {
  const { push } = useNav();
  return (
    <Page load={async () => {
      const [h, a] = await Promise.all([staffApi.home(), door.read<{ required: boolean; signed: boolean }>('staff', 'agreement')]);
      return h.ok ? { ok: true, data: { h: h.data, needAgreement: a.ok && a.data.required && !a.data.signed } } : h;
    }}>
      {({ h, needAgreement }) => {
        const mine = h.paths.filter((p) => p.mine);
        const shown = mine.length ? mine : h.paths;
        return (<>
          <H1>Academy</H1>
          <P quiet>{`Short lessons for your role, each section ending with a quiz. Pass a quiz with ${pct(h.pass_bps)} or more to open the next section. You can retake a quiz as often as you like.`}</P>
          {needAgreement ? <><Note kind="warn">The academy opens as soon as you have signed the staff agreement.</Note><Button title="Read and sign the agreement" onPress={() => push('StaffAgreement')} /></> : null}
          {h.gate && !h.admin ? <Note kind="warn">Finish your path to open the rest of the portal.</Note> : null}
          {shown.length === 0 ? <P quiet>There is no path for your role yet. Lessons show here once they are written.</P> : null}
          {shown.map((p) => (
            <Card key={p.code}>
              <H2>{`${p.title}: ${p.sections.filter((s) => s.status === 'passed').length} of ${p.sections.length} passed`}</H2>
              {p.blurb ? <P quiet>{p.blurb}</P> : null}
              {p.sections.length === 0 ? <P quiet>This path has no sections yet.</P> : p.sections.map((s) => (
                <Row key={s.slug} title={s.title} detail={`${s.lessons} lessons, ${s.questions} questions${s.best_bps != null ? `, best score ${pct(s.best_bps)}` : ''}`} trailing={STATUS[s.status]}
                  onPress={s.status === 'locked' || needAgreement ? undefined : () => push('StaffAcademyItem', { slug: s.slug })} />
              ))}
            </Card>
          ))}
        </>);
      }}
    </Page>
  );
}
