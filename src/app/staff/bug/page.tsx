import { Do, Head } from '@/features/portal/ui';

export default function Page() {
  return (<>
    <Head title="Report a bug" purpose="Something broken or confusing? Say what you did and what happened. An admin gets it at once." />
    <div className="panel"><Do name="bug_report" guide="bug-send" path="/staff/bug" submit="Send report" done="Thanks. An admin has it." inline={false}>
      <div className="field"><label className="label" htmlFor="b-path">Page address (optional)</label><input className="input" id="b-path" name="path" maxLength={300} /></div>
      <div className="field"><label className="label" htmlFor="b-what">What happened</label><textarea className="input" id="b-what" name="what" data-guide="bug-what" required minLength={3} maxLength={2000} /></div>
    </Do></div>
  </>);
}
