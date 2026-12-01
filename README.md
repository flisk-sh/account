# Flisk Account (`account`)

`account.flisk.si`: your Flisk Account page. Who you are on every Flisk site, in one place.

It has no OAuth app, no database and no secret from GitHub. Sign-in is done by [`login.flisk.si`](https://github.com/flisk-sh/login):

1. The page sends the visitor to `https://login.flisk.si/start?return=https://account.flisk.si/auth`.
2. After GitHub sign-in the visitor comes back to `/auth?flisk_token=...`, a 60-second Ed25519 token made for this origin.
3. `/auth` checks it with `GET https://login.flisk.si/key`, then sets a signed `flisk_account` cookie (HttpOnly, Secure, 30 days). The signature is the proof; nothing is stored.
4. `/` shows the name, the Flisk sites and what Flisk keeps. `POST /signout` clears the cookie.

Sign-in is GitHub only for now. Email or passkey sign-in, and an appeal process, are not built and not claimed.

5. Signed-in visitors also see **Your connections** on `/`: the list from `connectors.flisk.si` (`GET /api/connections`), with a Connect button for each OAuth or user-key connector that is not connected yet. This Worker calls connectors server to server with an `fa1` app token (scope `read` and `manage`, valid 120 seconds) and never puts that token in a URL or in a script; the Connect form carries it in a hidden field. Without the secret the section is not shown.

Secrets and variables:

- `SESSION_SECRET` (a long random string, `bunx wrangler@4 secret put SESSION_SECRET`).
- `CONNECTORS_APP_SECRET`: the shared secret for the `account` app. Set the same value as `account` in `APP_SECRETS` on the connectors Worker (`bunx wrangler@4 secret put CONNECTORS_APP_SECRET`). Optional: unset it and the connections section is hidden.
- `CONNECTORS_ORIGIN` (optional var, default `https://connectors.flisk.si`).

Deploy by hand: `bun run deploy`. Tests: `bun test`.
