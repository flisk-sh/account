# Sign in with Flisk: use Flisk Account as SSO

Any site can let people sign in with their Flisk Account. You write no OAuth app and hold no secret. Three steps.

> Today a Flisk Account is a GitHub sign-in underneath. The token tells you the person's GitHub `login` and numeric `id`, nothing else (no email). Email and passkey sign-in are not built yet; when they are, the same token will carry them.

## 0. Register your site

Send a pull request to [`flisk-sh/login`](https://github.com/flisk-sh/login) that adds your exact origin to `CLIENT_ORIGINS` in `wrangler.toml`, for example `https://app.acme.com`. `https` only, no port, no wildcard. Sites on `*.flisk.si` need no registration.

## 1. Add the button

```html
<script src="https://account.flisk.si/button.js" defer></script>
<a data-flisk-signin data-return="https://app.acme.com/auth"></a>
```

Or without the script: link to `https://login.flisk.si/start?return=<your https page, URL-encoded>`. `return` must be on a registered origin.

## 2. Receive the token

The visitor signs in and comes back to `https://app.acme.com/auth?flisk_token=...`. The token is `payload.signature`: Ed25519, valid 60 seconds, payload `{ login, id, aud, iat, exp }`. `aud` is your origin, so a token made for another site is refused.

## 3. Check it on your server

```js
const key = await (await fetch('https://login.flisk.si/key')).text(); // public, cache it for a few minutes
const [payload, sig] = token.split('.');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const k = await crypto.subtle.importKey('raw', unb64u(key.trim()), 'Ed25519', false, ['verify']);
const good = await crypto.subtle.verify('Ed25519', k, unb64u(sig), new TextEncoder().encode(payload));
const p = good && JSON.parse(new TextDecoder().decode(unb64u(payload)));
if (!p || p.aud !== 'https://app.acme.com' || p.exp * 1000 < Date.now()) throw new Error('not signed in');
// p.login and p.id are who they are. Start your own session now.
```

A complete version is [`flisk-session.js`](https://github.com/flisk-sh/gel/blob/main/templates/shared/flisk-session/flisk-session.js) in `flisk-sh/gel`.

## Rules
- Check `aud` and `exp` every time. Never trust a token you did not verify.
- The token is for one sign-in. Make your own session cookie from it (HttpOnly, Secure) and drop the token from the URL.
- Use `id`, not `login`, as the account key: a GitHub name can change.
- Flisk stores nothing about your users. It cannot tell you who signed in to your site, and cannot revoke your sessions.
