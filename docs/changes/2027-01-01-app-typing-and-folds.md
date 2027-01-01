# January 1, 2027: typing, folding and the chat on the last films (REQ-093)

The 218 new pictures of the iPhone Duo (visitor, partner, cardholder, business, investor and owner, folded and open) show no fault. On the
iPhone and the iPad the keyboard leaves every field in sight, and a photo picked on the iPhone reached the test site.

- **App, kit 0.121.18:** letters typed fast stay in order in a field of one line. The app no longer closes when an iPhone Duo is opened a
  second time with a page on screen. A field that asks for an email address offers the person's own.
- **App, open iPhone Duo:** the first tap on a button in the bar of the right half did nothing, because the bar changed under the finger. It
  changes after the tap now. A test refuses the old way.
- **App, one tap:** with the keyboard up, the first tap on a button only closed the keyboard. One tap works now, in every list and page.
- **Amounts with a comma:** a phone set to a region that writes 12,50 has a comma key and no point. The website's calculator read that as
  1,250, and the app's top-up read a pasted "1,250" as 1.25. Site and app use one rule now (`shared/sums.ts`): 12,50 is 12.50, $1,250 is
  1250 and 0,005 is 0.005. In the app the box keeps what was typed and the page
  gets the number with a point, so 1,250 typed by hand stays 1250 (kit 0.121.21).
- **Website forms, amounts:** a phone with only a comma key could not enter 12.50 at all, because the form asked for a point. When a person
  leaves the field or sends the form, the comma is put right first, on every page (`src/components/amounts.tsx`).
- **Correct the balance:** an iPhone's decimal keys have no minus, so staff could not take money off a card from a phone. Site and app show
  keys with a minus for that field.
- **App, no signal:** a saved public page said "6:03 p.m." where every other page says "18:03". One way now, with a test.
- **App, Admin:** the title "Health and owner steps" was cut off in the bar. The bar says "Health"; the page keeps its full name.
- **Site, kit 0.121.18:** the chat's first line gives way to a button under it, and Brave's search crawler is welcome.
- **Simulator look:** after Apple's test tool ran, the other tool reads an empty screen, so good pages counted as faults. The phone now starts
  again between the two. New proofs: whole sentences compared, the website chat with its answer, and a half-filled form on the iPhone Duo that
  is opened and folded five times. A crash report of the app makes the run fail.
- **Go live list:** step M3 turns the automatic chat answers on. They are off until then, and a visitor would wait for a person.

No database change.
