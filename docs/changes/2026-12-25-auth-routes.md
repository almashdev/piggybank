# The site template no longer passes a whole sign-in service to the public (REQ-112)

- `infra/caddy/sites/biz.caddy.tmpl` passed every `/auth/v1` route on. It now opens `GET /auth/v1/health` only; every other route answers 404.
- Nothing changes on the live site: PiggyBank runs no sign-in service, and `infra/site.caddy` has no api address. The template is used only when a release brings no site file.
- Test: `src/server/auth-routes.test.ts`.
