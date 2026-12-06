# @almash/kit/ui
The staff portal shell and primitives (tables, tabs, tiles, cards, filters, `Act` forms, toasts, door provider). Import styles once: `@almash/kit/ui/tokens.css` and `@almash/kit/ui/ui-kit.css`; override only the CSS variables in tokens.css for the brand. Wire up: `DoorProvider` with the business's server actions; `registerTones` for its status words.


## Button motion (REQ-075)
Import `@almash/kit/ui/button-motion.css` after the brand's button CSS and mount `<ButtonMotion />` (from `@almash/kit/ui/button-motion`) once in the root layout. It adds a pointer spotlight, a magnetic pull and a 3D ledge on the primary button, a progress bar on `aria-busy`, and a drawn-in underline on `.btn--quiet`. Mouse and full motion only. A brand whose buttons use other class names adds `data-bm="primary|ghost|quiet|sm"` to them. Set `--bm-ledge`, `--bm-glow`, `--bm-glow-ghost` on `:root` in the brand's own colours.

On/off settings use `<input type="checkbox" role="switch" class="switch">` (same CSS file): the knob springs across and stretches while pressed. Colours: `--bm-switch-on`, `--bm-switch-off`, `--bm-focus`.
