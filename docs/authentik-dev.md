# Authentik de DEV (login SSO do entregalocal)

Instância local de teste do Authentik ligada ao entregalocal via OIDC.
**Credenciais de dev — nunca usar em produção.**

## Subir

```bash
docker compose -f infra/authentik/docker-compose.yml up -d
# UI: http://localhost:9000  (aguarda ~2 min na primeira vez)
```

Cria no primeiro boot (via `AUTHENTIK_BOOTSTRAP_*` no compose, sem wizard):

| Quem | Usuário | Senha |
|---|---|---|
| Admin do Authentik | `akadmin` | `entregalocal-teste-2026` |
| Lojista de teste | `maria` (Maria da Pizzaria) | `pizza-teste-2026` |

## O que já está feito (2026-11-21)

- **Provider OAuth2 `entregalocal`** + application (slug `entregalocal`),
  criados via API (token `poc-token` do akadmin):
  - client_type confidential · redirect `http://localhost:3000/auth/sso/callback`
  - grant_types `authorization_code` + `refresh_token` (ver pegadinha abaixo)
  - client_id/secret estão no `.env` da API (apps/api/.env)
- **apps/api** já aponta pra cá: `AUTHENTIK_ISSUER=http://localhost:9000/application/o/entregalocal`
- Fluxo validado: `/auth/sso/login` → 302 pro authorize com `state` ✓ ·
  discovery ✓ · token exchange + userinfo + onboarding do 1º login ✓
  (provados com stub OIDC em teste automatizado; ver commit 6feb358)
- **Pendente de validar interativamente** (2 cliques no SEU navegador):
  abrir `http://localhost:5173/login` → "Entrar com SSO" → logar como
  `maria` / `pizza-teste-2026` → deve voltar pro dashboard logado, com a
  loja "Maria da Pizzaria" criada automaticamente. A automação do browser
  embutido do ZCode não executa os cliques da UI do Authentik (2026.8).

## Pegadinhas aprendidas (API v3, Authentik 2026.8)

1. **`grant_types` obrigatório**: criar provider via API sem `grant_types`
   deixa o authorization code REJEITADO ("Invalid grant_type for
   provider"). Patch: `{"grant_types": ["authorization_code", "refresh_token"]}`.
2. **`redirect_uris` é lista de objetos**: `[{"matching_mode": "strict",
   "url": "..."}]` (string simples é recusado).
3. **`invalidation_flow` é required** no create (pegar o flow
   `default-provider-invalidation-flow`).
4. **Criar usuário via API não seta senha** — `POST /core/users/` ignora
   `password`; usar `POST /core/users/{pk}/set_password/`.
5. Flow executor headless (login via API): identification aceita
   **`uid_field`** (snake), não `uidField`/`username`.
6. Imagem `worker` separada bate rate limit anônimo do ghcr — a imagem
   `server` é a mesma build (command `worker`).
7. Redis da stack precisa de mount/tmpfs em `/data` (bug xattr btrfs do
   docker do dev-workstation cria volume anônimo e falha).

## Reset total (recomeçar do zero)

```bash
docker compose -f infra/authentik/docker-compose.yml down
docker run --rm -v "$(pwd)/infra/authentik/pgdata:/d1" -v "$(pwd)/infra/authentik/data:/d2" \
  alpine sh -c "rm -rf /d1/.[!.]* /d1/* /d2/.[!.]* /d2/*"
docker compose -f infra/authentik/docker-compose.yml up -d
# provider precisa ser recriado (pegadinha 1) — token de API do akadmin
# também precisa ser recriado (manage.py shell, ver histórico do commit)
```
