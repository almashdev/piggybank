import { CardArt } from './hero/CardArt';

/** The controls to try: switches and a card that answers them. Checkboxes and CSS only (:has), so it works with scripts off. */
export function ControlsDemo() {
  return (
    <div className="ctl" role="group" aria-label="Try the card controls">
      <span className="pc pc--still" aria-hidden="true"><span className="pc-body"><CardArt tier="piglet" name="Piglet" /><span className="pc-ice">Frozen</span></span></span>
      {([['freeze', 'Freeze the card', 'New payments stop at once', false], ['online', 'Online payments', 'Shops, apps and subscriptions', true], ['atm', 'Cash machines', 'Withdrawals', false], ['abroad', 'Foreign shops', 'Payments outside the United States', true]] as const).map(([k, t, d, on]) =>
        <label key={k} className={`ctl-row ctl-${k}`}><span><b>{t}</b><small>{d}</small></span><input type="checkbox" role="switch" className="switch" defaultChecked={on} /></label>)}
      <p className="ctl-say"><span className="ctl-on">Ready to pay</span><span className="ctl-off">Frozen. Your balance is safe.</span></p>
    </div>
  );
}
