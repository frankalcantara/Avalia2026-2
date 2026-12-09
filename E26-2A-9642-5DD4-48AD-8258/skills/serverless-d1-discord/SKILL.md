---
name: serverless-d1-discord
description: Implement and review Cloudflare Pages Functions with D1, Discord OAuth, signed sessions, and server-validated appointment booking.
---

# Serverless D1 and OAuth implementation notes

## Scope used in this project

- Keep the browser on HTML, CSS, and vanilla JavaScript; put authorization and booking rules in Pages Functions.
- Persist users, the service catalogue, and bookings in D1. Store appointment instants as Unix seconds and convert them to the salon's configured timezone only at the API boundary.
- Use parameterized D1 statements for values. Identity is keyed by the Discord user ID returned by the server-side OAuth profile request.
- Do not accept price, duration, owner, end time, or booking status from the browser. Resolve the service and duration from D1 and calculate the appointment end time on the server.
- Check availability again while inserting. The booking insert is one conditional SQL statement that refuses to add a confirmed reservation when any confirmed reservation overlaps it.
- Generate and accept appointment times only Tuesday through Saturday, between 09:00 and 19:00 in the configured salon timezone; enforce this in both slot listing and booking creation.
- A client can cancel only their own future confirmed booking. Keep cancelled rows so the account history remains useful.

## OAuth and session handling applied

- Discord uses an authorization-code redirect with a random signed state cookie and PKCE S256. The callback requires matching state, provider, expiry, and HMAC signature before exchanging the code.
- Client secrets stay in Cloudflare environment secrets. OAuth access tokens are used only to fetch the profile and are not stored.
- Session cookies are signed with HMAC-SHA-256, `HttpOnly`, `Secure`, and `SameSite=Lax`; the session payload contains an internal user ID and a seven-day expiry.
- Return generic client-facing errors and do not include provider tokens or secrets in logs.

## Deployment configuration still required

- Replace the local placeholder D1 `database_id` after creating the real database and apply `migrations/0001_initial.sql`.
- Set `SESSION_SECRET` to at least 32 random characters, provide `DISCORD_CLIENT_ID` as an environment variable, and keep `DISCORD_CLIENT_SECRET` in Cloudflare's secret store.
- Register the exact `/api/auth/discord/callback` URL under the deployed site's origin in the Discord Developer Portal.
- Discord application configuration, D1 bindings, migrations, and the public deployment must be completed and checked in the target Cloudflare account before the service is live.

## Manual review points

- Recheck OAuth scopes and callback URLs whenever the public domain changes.
- Keep booking availability and overlap checks on the server; the browser's slot list is only a convenience and can become stale.
