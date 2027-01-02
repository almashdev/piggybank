# Put piggybank.cards live

One list, in order. "Owner" steps need your identity, payment or password. "Claude" steps run by themselves once the owner step before them is done, and each has a check. Nothing has been bought, created or deployed yet: today is step 1.

Never paste a password, key or token into chat, a commit or a document. "Paste on the server" means: open the server's console at https://console.hetzner.cloud (your server, the `>_` button), type the command, press Enter, paste the value when it asks (it stays hidden), press Enter.

## What you click

| # | Page | Do this | Where the value goes |
|---|---|---|---|
| 1 | https://github.com/account/organizations/new | Make a free organisation for PiggyBank. Then open https://github.com/apps/claude and install the app on it | Tell Claude the organisation's name |
| 2 | https://console.hetzner.cloud | Make an account and a project for PiggyBank. Add a server: Ubuntu 24.04, 8 GB memory and 4 processors (sizes below), and under "SSH keys" add the public key Claude gives you | Tell Claude the server's address |
| 3 | https://dash.cloudflare.com/sign-up | Make a separate account, press "Add a domain", type `piggybank.cards`, choose Free. Copy the two nameservers it shows into the domain's settings at the company you bought it from | Nothing to send |
| 4 | https://dash.cloudflare.com/profile/api-tokens | Create a custom token: Zone DNS edit, Zone settings edit, Account Turnstile edit, only for `piggybank.cards` | Paste on the server: `pb secret set ops/CLOUDFLARE_API_TOKEN` |
| 5 | https://portal.aws.amazon.com/billing/signup | Make a separate AWS account. Then open https://console.aws.amazon.com/ses/home#/account, press "Request production access" and send the form with the text Claude gives you | Make one access key as Claude shows, then paste on the server: `pb secret set piggybank/AWS_SES_ACCESS_KEY_ID` and `pb secret set piggybank/AWS_SES_SECRET_ACCESS_KEY` |
| 6 | https://www.backblaze.com/sign-up/cloud-storage | Make an account, a private bucket, and an application key limited to that bucket. This is the copy of your data away from the server | Paste on the server when Claude starts `pb backup configure` |
| 6b | A storage company other than the one of step 6, for example https://dash.cloudflare.com (R2) or https://console.wasabisys.com | Make a private bucket and a key limited to that bucket. This is the second copy: a closed account never takes the only one along | Paste on the server when Claude starts `pb backup configure-second` |
| 7 | The server's console | Save the two backup keys it shows once in your password manager. Without them a lost server cannot be rebuilt | Your password manager. The first one also goes into GitHub (step 9) |
| 8 | https://t.me/BotFather | Send `/token`, choose the PiggyBank bot | Paste on the server: `pb secret set piggybank/TELEGRAM_BOT_TOKEN` |
| 9 | https://github.com, your repository, Settings, Environments | Paste the three deploy values the server printed into `production`, and the backup values into `restore-test` (names in the table "GitHub" below) | GitHub |
| 10 | https://piggybank.cards/sign-in | Sign in with the first password from the server's console, scan the code with your authenticator app, save the ten recovery codes | Your password manager |
| 11 | https://piggybank.cards/admin/settings | Type the legal name, the postal address (emails must show one), the support email and the bot's username. Type your receiving wallet addresses yourself: Claude never handles wallet keys | Saved on that page |
| 12 | https://piggybank.cards/admin/seo | Switch on the coins and networks the card issuer accepts and enter its fees, each with its source. Press Connect for Search Console | Saved on that page |
| 13 | Your lawyer and accountant | Read the privacy, terms and cookie pages and the staff agreement. Ask how concierge sales are taxed and in which currency the books run | Tell Claude; tax rules go into https://piggybank.cards/admin/money |
| 13b | https://piggybank.cards/admin/staff | Invite a second Admin. Large corrections, refunds, prizes and money settings need two people, so with one Admin they wait | Nothing to send |

Can wait until after the site is up:

| # | What | Page |
|---|---|---|
| 13c | Emails people send us arrive in the staff inbox (off until then; after step 5 and row E). In the AWS console, in the region of step 5: **1.** https://console.aws.amazon.com/ses/home#/email-receiving, "Create rule set", name `inbox`. "Create rule", name `support`, TLS "Required" off, **Spam and virus scanning on**. Recipient conditions: `support@piggybank.cards` and `hello@piggybank.cards`. Add action "Deliver to S3 bucket": "Create S3 bucket" with a name such as `piggybank-inbox-` and a few letters, and under "SNS topic" "Create SNS topic" named `piggybank-inbox`. Create the rule, then press **Set as active** on the rule set. **2.** https://console.aws.amazon.com/iam/home#/users, the user of step 5, "Add permissions", "Create inline policy", JSON, paste the policy below this table with your bucket's name. **3.** https://dash.cloudflare.com, `piggybank.cards`, DNS, "Add record": type MX, name `@`, mail server `inbound-smtp.ca-central-1.amazonaws.com` (your region's name in the middle), priority 10. Does the domain receive email somewhere else already (another MX record stands there)? Then do not change it: use the name `reply` in place of `@`, and `support@reply.piggybank.cards` in the rule and in Settings. Never use `mail`: that name sends. Paste on the server the topic's ARN and the bucket's name: `pb secret set piggybank/SES_INBOUND_TOPIC_ARN` and `pb secret set piggybank/SES_INBOUND_BUCKET`, then type the support email at https://piggybank.cards/admin/settings | Tell Claude: row E2 finishes it |
| 14 | Card issuer: ask Blowfish for its API documents, sandbox keys and webhook secret, and send them `docs/product/ISSUER_REQUIREMENTS.md`. Paste on the server: `piggybank/BLOWFISH_API_URL`, `BLOWFISH_API_KEY`, `BLOWFISH_WEBHOOK_SECRET` | Your contact there |
| 15 | Deposit screening: an AMLBot account, paid per check. Paste `piggybank/AMLBOT_ACCESS_ID` and `AMLBOT_ACCESS_KEY` | https://amlbot.com |
| 16 | Apple, Google Play, Expo and Firebase accounts in PiggyBank's own name | docs/apps/native-publish.md |
| 17 | X, Telegram channel, Meta and TikTok accounts for posts | https://piggybank.cards/admin/social shows what is connected |
| 18 | The logo in people's inboxes: a registered trademark and a Verified Mark Certificate for `public/bimi.svg` | A certificate seller such as https://www.digicert.com |
| 19 | The old website's code or an export, so its exact words, look and addresses can be carried over | Share the repository with the organisation of step 1 |

The policy of step 13c (the site reads each email from the bucket, then deletes it there):

```json
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": ["s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::YOUR-BUCKET/*" },
  { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::YOUR-BUCKET" } ] }
```

### Server size

| Memory | Good for | About, a month |
|---|---|---|
| 4 GB, 2 processors | The live site only, at the start | EUR 4 to 6 |
| 8 GB, 4 processors (recommended) | The live site and the test copy | EUR 7 to 11 |
| 16 or 24 GB | Later, when traffic asks for it | EUR 13 and up |

The bucket is free up to 10 GB, then about USD 1 to 6 a month. Prices change: read them on the order page. `pb up pg` sets every limit from the memory it finds (`infra/compose/pg/sizes.conf`).

## What Claude runs

Each line starts when the owner step in brackets is done. Commands run on the server as root unless they say otherwise. Details and the order for a rebuild: docs/runbooks/bootstrap.md.

| # | Do | Check |
|---|---|---|
| A | (1) Move the repository into the organisation, put the kit inside it, make the environments `production`, `staging` and `restore-test` (docs/runbooks/move-org.md) | The `ci` run on the new address is green |
| B | (2) Copy `infra/` to the server, `sudo bash infra/bootstrap.sh --up` | A second run ends with "0 changes"; `docker ps` shows `postgres` and `caddy` healthy |
| C | `pb db create piggybank`, then `pb up piggybank --domain piggybank.cards` | `pb env piggybank` lists the server-made settings as "set" |
| D | (3, 4) DNS records `@` and `www` to the server, first without the proxy. Turnstile widget for `piggybank.cards`; `pb secret set piggybank/TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` | `dig +short piggybank.cards` shows the server |
| E | (5) SES: the domain with DKIM and `mail.piggybank.cards` as MAIL FROM, SPF, DMARC and BIMI records, a user that may only send, a bounce topic to `https://piggybank.cards/api/webhooks/ses`; `pb secret set piggybank/SES_SNS_TOPIC_ARN` and, if it is not ca-central-1, `piggybank/AWS_SES_REGION` | SES shows the domain as verified |
| E2 | (13c) Restart the app so that it reads the two settings. In the SNS console, topic `piggybank-inbox`, add the HTTPS subscription `https://piggybank.cards/api/webhooks/ses-inbound`, raw message delivery off: the site confirms it by itself | The subscription shows "Confirmed". An email from a private address to support@piggybank.cards stands in https://piggybank.cards/staff/inbox within a minute; the answer from there arrives under it, and the bucket is empty |
| F | (6, 7) `pb backup configure` with the bucket's settings | It ends with "backups configured"; `pb backup report` shows sizes |
| F2 | (6b) `pb backup configure-second` with the second bucket's settings | It ends with "second copy configured"; `pb health` shows "second copy 0h" |
| G | (8) `pb env piggybank` | "0 needed settings missing" |
| H | (9) `pb deploy-key piggybank --host <address>` prints the three GitHub values. In the repository's variables set `SERVER_READY` to `true`, then run the `ci` workflow on `main` with target `production` | The `deploy` job is green; its last step reads `https://piggybank.cards/api/health` |
| I | `pb admin create piggybank <owner's email> "<name>"` in the owner's console, so that only the owner sees the password | It refuses to run a second time |
| J | Switch the two DNS records to proxied, SSL mode Full (strict), "Always Use HTTPS" off. Under Rules, Settings, Managed Transforms, turn on "Add visitor location headers": the live map needs it to place a visitor | `curl -I https://piggybank.cards` shows `server: cloudflare` and 200; `https://www.piggybank.cards` goes to the bare name |
| K | (10) Bot: nothing to run. Within 15 minutes the site sets the bot's commands and address by itself | Send `/start` to the bot: a lead appears at https://piggybank.cards/staff/leads |
| L | `pb backup run`, `pb backup files`, `pb health`; then the GitHub workflow `restore-test` | `pb health` ends without a FAULT; the workflow restores every database from the bucket |
| M | (12) Submit the sitemap in Search Console and Bing | Search Console shows the sitemap as read |
| M2 | Voice on the website and in the phone app: a Cloudflare token that may only use Workers AI; `pb secret set piggybank/AI_API_KEY` and `piggybank/AI_API_BASE` (`.env.example` shows the form) | Signed in on a phone, **Speak instead of typing** stands under the support box. On the website it stands in the box under Help, once you press in it |
| M3 | In Admin, Settings, Chat: turn on **AI answers first and hands over to a person**. Without it every website chat waits for a person, also "What does a top-up cost?" | Ask that in the chat of the live site: the answer names the fee within seconds |
| M4 | Calls about the licence, when the team wants them: in Admin, Settings, Licensing, enter the hours (Toronto time, like `Mon-Fri 10:00-12:00`) and the link of the video room. Without both, nobody can book | **Book a call** stands on https://piggybank.cards/licensing. Book one with your own address, then cancel it with the link in the email |
| N | A free outside monitor on `https://piggybank.cards/api/health` | A test alert arrives |
| O | A full look at every page on a phone and a computer, signed in as each role | A list with what was looked at; anything wrong is fixed first |

After this, every merge to `main` that passes all checks goes live by itself. To stop that, set `SERVER_READY` to `false`.

## GitHub

| Environment | Secrets |
|---|---|
| `production` | `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_KEY` (all three from `pb deploy-key piggybank`) |
| `staging` | The same three from `pb deploy-key staging`, and the variable `SITE_URL` (docs/runbooks/staging.md) |
| `restore-test` | `BACKUP_AGE_IDENTITY` (the first backup key), `BACKUP_WALG_KEY` (the second one, for the uploaded files), `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` |

Repository variables: `SERVER_READY`, `STAGING_READY`.

## Settings of the app

`.env.example` names every one and says who makes it. Never set on the live server: `PB_DEV_INSECURE_COOKIE`, `PB_FAKE_INTEGRATIONS`.

## What is proven, and what is not

Proven on every change by the `server` job (`infra/tests/server.test.sh`): the database with its real roles, all migrations, deploy, a bad version that never replaces a good one, the first account, the test copy beside the live one, backup and restore with and without a bucket, and the health check. Not proven until a real server exists: `bootstrap.sh` itself, certificates, Cloudflare in front, email delivery, the bot's token.
