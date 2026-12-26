# Hosting invariants

Two rules this repository holds itself to, both enforced by
`scripts/ci/check-platform-boundaries.sh` as the **Platform Boundaries** CI job,
plus how secrets are handled here.

None of this requires anything hosted. StewardVBS runs standalone.

## 1. No hardcoded production domain

A deployment domain is configuration, never a source constant. It has changed
once already and cost one line, which is only true because nothing hardcodes it.

Today that means `docker-compose.traefik.yml`'s `Host()` rule and anything else
that would otherwise name a real hostname. If you add something that needs to
know where it is deployed, read it from the environment.

The demo banner follows the same rule: it reads `VITE_DEMO_ADMIN_EMAIL` and
`VITE_DEMO_ADMIN_PASSWORD` rather than naming values in source, so the demo
credentials and the demo seed cannot drift apart.

## 2. No hosted-billing credentials

If this app is ever run as part of a hosted subscription, the billing for that
subscription is not this app's business. Credentials named `STRIPE_PLATFORM_*`
must never appear in this repository, and this app never imports a billing
client belonging to whoever hosts it.

That is a separate concern from any Stripe integration VBS itself might use for
a church's own money, which is ordinary application configuration.

## Secrets

Credentials belong in `.env`, which is gitignored — never in a script, a test
fixture, or a comment. `scripts/*.mjs` read `REDIS_PASSWORD` and container names
from the environment and take the target account from argv.

The Redis password that was previously inlined in `scripts/clear-lockout.mjs`
and `scripts/fix-admin.mjs` has been rotated. Any running stack must be
restarted to pick up the new value:

```sh
docker compose -f docker-compose.prod.yml up -d --force-recreate redis app
```

## Sign-in with Google, Microsoft and Steward ID

These providers return only to addresses registered with them. A host serving many
churches must set `NEXTAUTH_URL` to a main address of its own, never a church's, and
registers that one callback with each provider it uses:

| Provider | Callback to register | Where |
| --- | --- | --- |
| Google | `<NEXTAUTH_URL>/api/auth/callback/google` | OAuth client, Authorised redirect URIs |
| Microsoft | `<NEXTAUTH_URL>/api/auth/callback/microsoft-entra-id` | App registration, Web redirect URIs |
| Steward ID (OIDC) | `<NEXTAUTH_URL>/api/auth/callback/auth0` | Application, Allowed Callback URLs |

The main address is never treated as a church, even when it is shaped like one
(`www-stewardvbs.app.<root>`).

A sign-in begun on a church's address comes back to the main address, which passes
it to that church to finish. No church needs registering. The main address and the
church addresses must use the same scheme (https).

Unset, the standalone server (the Docker image) sends
`https://0.0.0.0:<port>/...`, which no provider can return to. Set to a church's
address, sign-ins begun at the other churches are not passed on.

## Not yet: multi-tenancy

StewardVBS is single-organization today. `AppSettings` is a singleton row and
nothing carries an organization id.

Two things have to happen before that changes, in this order. Profile images
move out of base64 columns and into object storage — base64 photographs of
minors in a shared database is simultaneously a bloat problem, a backup problem
and the most sensitive data here. Then the schema gains an organization and the
data-layer guard that enforces it.

Until that work lands, run one instance per organization.
