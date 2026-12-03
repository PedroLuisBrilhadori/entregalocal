# Local DEV Authentik (entregalocal SSO login)

Local test instance of Authentik connected to entregalocal via OIDC.
**Dev credentials — never use in production.**

## Startup

```bash
docker compose -f infra/authentik/docker-compose.yml up -d
# UI: http://localhost:9000  (wait ~2 min on first run)
```

Created on first boot (via `AUTHENTIK_BOOTSTRAP_*` in compose, no wizard):

| Who | User | Password |
|---|---|---|
| Authentik Admin | `akadmin` | `entregalocal-dev-2026` |
| Test Merchant | `maria` (Maria's Pizzeria) | `pizza-test-2026` |

## What is already done (2026-11-21)

- **OAuth2 Provider `entregalocal`** + application (slug `entregalocal`),
  created via API (`poc-token` token of akadmin):
  - client_type confidential · redirect `http://localhost:3000/auth/sso/callback`
  - grant_types `authorization_code` + `refresh_token` (see gotcha below)
  - client_id/secret are in API `.env` (`apps/api/.env`)
- **apps/api** already points here: `AUTHENTIK_ISSUER=http://localhost:9000/application/o/entregalocal`
- Validated flow: `/auth/sso/login` → 302 to authorize with `state` ✓ ·
  discovery ✓ · token exchange + userinfo + 1st login onboarding ✓
  (proven with OIDC stub in automated test; see commit 6feb358)
- **Pending interactive validation** (2 clicks in YOUR browser):
  open `http://localhost:5173/login` → "Login with SSO" → log in as
  `maria` / `pizza-test-2026` → should return to dashboard logged in, with
  store "Maria's Pizzeria" created automatically. Built-in browser automation
  does not execute Authentik UI clicks (2026.8).

## Gotchas learned (API v3, Authentik 2026.8)

1. **Mandatory `grant_types`**: creating a provider via API without
   `grant_types` leaves the authorization code REJECTED ("Invalid grant_type
   for provider"). Patch: `{"grant_types": ["authorization_code", "refresh_token"]}`.
2. **`redirect_uris` is a list of objects**: `[{"matching_mode": "strict",
   "url": "..."}]` (simple string is rejected).
3. **`invalidation_flow` is required** on create (grab flow
   `default-provider-invalidation-flow`).
4. **Creating a user via API does not set password** — `POST /core/users/`
   ignores `password`; use `POST /core/users/{pk}/set_password/`.
5. Headless flow executor (API login): identification accepts
   **`uid_field`** (snake), not `uidField`/`username`.
6. Separate `worker` image hits ghcr anonymous rate limit — `server` image
   is the same build (command `worker`).
7. Stack Redis needs mount/tmpfs at `/data` (btrfs xattr bug on local host
   docker creates anonymous volume and fails).

## Total Reset (start from scratch)

```bash
docker compose -f infra/authentik/docker-compose.yml down
docker run --rm -v "$(pwd)/infra/authentik/pgdata:/d1" -v "$(pwd)/infra/authentik/data:/d2" \
  alpine sh -c "rm -rf /d1/.[!.]* /d1/* /d2/.[!.]* /d2/*"
docker compose -f infra/authentik/docker-compose.yml up -d
# provider needs to be recreated (gotcha 1) — akadmin API token
# also needs to be recreated (manage.py shell, see commit history)
```
