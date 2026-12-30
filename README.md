# Flisk Account (`account`)

`account.flisk.si`: your Flisk Account page. Who you are on every Flisk site, in one place.

It has no OAuth app, no database and no secret from GitHub. Sign-in is done by [`login.flisk.si`](https://github.com/flisk-sh/login):

1. `/auth/start` sets a short state cookie and sends the visitor to `https://login.flisk.si/start?return=https://account.flisk.si/auth?s=<state>`.
2. After GitHub sign-in the visitor comes back to `/auth?flisk_token=...`, a 60-second Ed25519 token made for this origin.
3. `/auth` checks it with login's public key (`LOGIN_PUBLIC_KEY` in `wrangler.toml`; the code is `src/flisk-session.js`, shared by every Flisk site and changed only in flisk-sh/gel), refuses a state that does not match its cookie, then sets a signed `__Host-flisk_account` cookie (HttpOnly, Secure, 30 days). The signature is the proof; nothing is stored.
   The look of every page is in `src/look.js`: the colours, the grid and the pixel letters of gel.flisk.si, light and dark.
4. `/` shows the name, **Switch account**, the Flisk sites and what Flisk keeps. The sites come from `https://login.flisk.si/sites.json`. `POST /auth/signout` clears the cookie. A page opened before a switch cannot change anything: its forms carry the GitHub id they were drawn for (`?as=`), and another id gets 409.

Sign-in is GitHub only for now. Email or passkey sign-in, and an appeal process, are not built and not claimed.

5. Signed-in visitors also see **Your connections** on `/`: the list from `connectors.flisk.si` (`GET /api/connections`), with a Connect button for each OAuth or user-key connector that is not connected yet. This Worker calls connectors server to server with an `fa1` app token (scope `read` and `manage`, valid 120 seconds) and never puts that token in a URL or in a script. The home page holds no token: Connect posts to `POST /connect/<name>` here, which checks the session and mints a fresh manage token at click time, then shows a short page whose hidden field carries it to connectors. Without the secret the section is not shown.

6. **Disconnect all** (under the list, when there are connections) is two steps. `POST /disconnect` checks the session and lists what goes, with a confirmation button and no change yet. `POST /disconnect/confirm` then calls connectors `POST /api/revoke-all` with a fresh `fa1` token (scope `manage` only, no body) and redirects to `/?revoked=N`, which shows the count. A failure shows a retry page (502). Both steps need the session cookie; signed out they redirect to `/`.

7. **Agents and waiting changes** (connectors ADR 0128). `/` lists the outside agents the visitor signed in on `connectors.flisk.si` (name, connectors ticked, when last used, calls today, what they did in the last 30 days without arguments) with a Disconnect button each; `POST /agents/disconnect` calls `POST /api/agents/disconnect` with a `manage` token. `/waiting` lists the changes an agent asked for (`GET /api/pending`, scope `approve`) and `POST /waiting/approve` approves one (`POST /api/pending/<id>/approve`) with an `approve` token minted at click time. `POST /waiting/refuse` refuses one the same way (`POST /api/pending/<id>/refuse`, connectors ADR 0156): it never runs, and the agent is told. A change expires 10 minutes after it was asked for. Disconnect all also ends every agent.

   **One connector more or less for an agent** (connectors ADR 0165). An agent that may not use a connector gives the visitor a link: `/agents/add?agent=<id>&connector=<name>`. The link gives no right. The page asks "Let Claude also use Ship?" (`GET /api/agents/connectors`, scope `read`), and only Allow adds it (`POST /api/agents/connectors`, scope `manage`), with a sign-in from the last 24 hours. Other people's data has its own box that is never ticked. `POST /agents/remove` takes a connector away; the last one is Disconnect.

8. **Your data** (connectors ADR 0136, step 1). `/your-data` lists which services keep something and links to a GitHub issue to ask for a copy or a deletion. How to answer one: [docs/your-data-runbook.md](docs/your-data-runbook.md).

Secrets and variables:

- `SESSION_SECRET` (a long random string, `bunx wrangler@4 secret put SESSION_SECRET`).
- `CONNECTORS_APP_SECRET`: the shared secret for the `account` app. Set the same value as `account` in `APP_SECRETS` on the connectors Worker (`bunx wrangler@4 secret put CONNECTORS_APP_SECRET`). Optional: unset it and the connections section is hidden.
- `CONNECTORS_ORIGIN` (optional var, default `https://connectors.flisk.si`).

Deploy by hand: `bun run deploy`. Tests: `bun test`.

## Teams

`/teams` shows a person's teams and invitations, and lets an admin invite, change roles and remove ([connectors ADR 0176](https://github.com/flisk-sh/connectors/blob/main/docs/adr/0176-a-team-can-own-things.md)). Login keeps the teams; this Worker asks it with a signed call and keeps nothing. There is no public API, SDK part or MCP server here, on purpose (`/api/teams` serves only the page's own signed-in browser): who is in a team decides who sees what, so only a press in a browser changes it, and the list of people is shown only to the person signed in. A service that needs to know a person's teams asks Login.

The page is an app made with the Flisk portal kit and Astryx, in `web/` (`web/kit/` comes from [flisk-sh/portal-template](https://github.com/flisk-sh/portal-template) and is not edited here; `bun run kit update` takes a new one). `bun run build` puts it in `public/app/`; `wrangler deploy` runs that by itself. `bun run check` runs the lint, the types, the tests and the build.

