import { useState } from 'react';
import { Image } from 'react-native';
import { Button, Field, H2, Note, P, success } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { Choice, Head, Page, Section } from './kit';
import { staffApi, type Clause } from './api';
import { SignaturePad } from './SignaturePad';
import { useNav } from '../../nav';

interface A { version: string; required: boolean; engagement: 'employee' | 'contractor'; signed: boolean; signed_before?: boolean; can_tap?: boolean; drawn_png?: string | null; signed_at: string | null }

// Signed once per version. The first signature types the name, draws it and ticks the box; a new version after that is one tap.
export function StaffAgreement({ onSigned }: { onSigned?: () => void }) {
  const { push } = useNav();
  return (
    <Page<{ a: A; clauses: Clause[] }> load={async () => {
      const [a, c] = await Promise.all([door.read<A>('staff', 'agreement'), staffApi.clauses()]);
      return a.ok ? (c.ok ? { ok: true, data: { a: a.data, clauses: c.data.clauses } } : c) : a;
    }}>
      {({ a, clauses }, reload) => (<>
        <Head title="Staff agreement" purpose="Read this, then sign. The academy opens as soon as you have signed." />
        {a.signed ? <Note kind="ok">{`You signed version ${a.version}.`}</Note> : null}
        {a.signed ? <Button title="Go to the academy" kind="quiet" onPress={() => { onSigned?.(); push('StaffAcademy'); }} /> : null}
        {clauses.map((c) => <Section key={c.id} title={c.title}><P>{c.body}</P></Section>)}
        {!a.signed && a.signed_before && a.can_tap ? <>
          <P quiet>{`A new version of the agreement is out (version ${a.version}). Read it, then accept it. Nothing else is asked.`}</P>
          <Sign tap version={a.version} onDone={() => { reload(); onSigned?.(); }} />
        </> : null}
        {a.signed || (a.signed_before && a.can_tap) ? null : <Sign version={a.version} onDone={() => { reload(); onSigned?.(); }} />}
        {a.signed && a.drawn_png ? <><H2>Your signature</H2><Image source={{ uri: a.drawn_png }} accessibilityLabel="Your signature" resizeMode="contain" style={{ width: 300, height: 90, backgroundColor: '#fff' }} /><P quiet>{`Signed on ${a.signed_at ? new Date(a.signed_at).toLocaleDateString('en-CA') : ''}`}</P></> : null}
        {a.signed ? null : <P quiet>{`Version ${a.version}. Not signed yet.`}</P>}
      </>)}
    </Page>
  );
}

function Sign({ tap, version, onDone }: { tap?: boolean; version: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [drawn, setDrawn] = useState<string | null>(null);
  const [agree, setAgree] = useState('false');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    if (!tap) {
      if (name.trim().length < 2) return setErr('Type your full name to sign.');
      if (!drawn) return setErr('Draw your signature in the box to sign.');
      if (agree !== 'true') return setErr('Tick the box to confirm you read and agree.');
    }
    setBusy(true); setErr('');
    const r = await door.do('staff', 'agreement_sign', tap ? { again: true } : { typed_name: name.trim(), drawn, agree: true });
    setBusy(false);
    if (r.ok) { success(); onDone(); } else setErr(r.error);
  };
  return (<>
    {tap ? null : <>
      <Field label="Your full name, as on your account (typed, as well as the drawing)" value={name} onChangeText={setName} maxLength={120} autoComplete="name" />
      <SignaturePad onChange={setDrawn} />
      <Choice label="I have read the agreement and I agree to it." value={agree} options={[['true', 'I agree'], ['false', 'Not yet']]} onChange={setAgree} />
    </>}
    <Button title={tap ? 'Accept new terms' : `Sign the agreement (version ${version})`} busy={busy} onPress={go} />
    {err ? <Note kind="bad">{err}</Note> : null}
  </>);
}
