import { useState } from 'react';
import { H1, H2, P, Card } from '@almash/kit/native-app/ui';
import { staffApi } from './api';
import { Page, Tabs } from './kit';
import { GuideBody } from './learn';

// The guide for your portal: contents, then each section.
export function StaffGuide({ portal }: { portal?: string }) {
  const [pick, setPick] = useState(portal ?? '');
  return (
    <Page load={staffApi.guides}>
      {(guides) => {
        if (!guides.length) return <><H1>Guide</H1><P quiet>The guide for your portal is being written. It shows here once it is ready.</P></>;
        const g = guides.find((x) => x.portal === pick) ?? guides[0]!;
        return (<>
          <H1>{g.title}</H1>
          {g.blurb ? <P quiet>{g.blurb}</P> : null}
          {guides.length > 1 ? <Tabs value={g.portal} options={guides.map((x) => [x.portal, x.title] as [string, string])} onChange={setPick} /> : null}
          {g.sections.length ? g.sections.map((s) => (
            <Card key={s.slug}><H2>{s.title}</H2>{s.blurb ? <P quiet>{s.blurb}</P> : null}<GuideBody html={s.html} /></Card>
          )) : <P quiet>This guide has no sections yet.</P>}
        </>);
      }}
    </Page>
  );
}
