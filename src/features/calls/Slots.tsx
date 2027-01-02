'use client';
import { useState } from 'react';
import { useMounted } from '@/components/client';
import { OUR_ZONE, ownZone, slotDays, zoneWord } from './times';

/** The day and the time of a call, in the visitor's own time zone. The server's HTML has one list in Toronto time, so the form works before any script runs. */
export function CallSlots({ slots }: { slots: string[] }) {
  const own = useMounted(), tz = own ? ownZone() : OUR_ZONE, days = slotDays(slots, tz);
  const [day, setDay] = useState(''), open = days.find((d) => d.day === day) ?? days[0];
  return (<>
    {own ? <div className="call-slots">
      <div className="field"><label className="label" htmlFor="call-day">Day</label><select className="input" id="call-day" value={open?.day ?? ''} onChange={(e) => setDay(e.target.value)}>{days.map((d) => <option key={d.day}>{d.day}</option>)}</select></div>
      <div className="field"><label className="label" htmlFor="call-at">Time</label><select className="input" id="call-at" name="at" key={open?.day} required>{open?.slots.map(([iso, time]) => <option key={iso} value={iso}>{time}</option>)}</select></div>
    </div>
      : <div className="field"><label className="label" htmlFor="call-at">Day and time</label><select className="input" id="call-at" name="at" required>{days.map((d) => <optgroup key={d.day} label={d.day}>{d.slots.map(([iso, time]) => <option key={iso} value={iso}>{time}</option>)}</optgroup>)}</select></div>}
    <p className="hint">{zoneWord(tz)}{own && tz !== OUR_ZONE ? ', the time zone of your device' : ''}.</p>
    <input type="hidden" name="tz" value={tz} />
  </>);
}
