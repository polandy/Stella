# 07 — Deployment Guide

How to self-host **Stella** with Docker, behind your existing reverse proxy, using
**Authelia** as the OIDC single-sign-on provider.

## 7.1 Overview

```
                        ┌────────────────────────────────────────┐
  Browser ──HTTPS──▶    │  Reverse proxy (Traefik/Caddy/Nginx)    │
                        │   ├── auth.example.home  → Authelia      │
                        │   └── stella.example.home → Stella :3000 │
                        └────────────────────────────────────────┘
                                        │
                             OIDC (auth code + PKCE)
                                        │
                        Stella (Bun) ──▶ Authelia  (issues ID token)
                             │
                        /data volume  (kith… → stella.db + media/)
```

Stella is a single container. It keeps its state in one mounted volume (`/data`):
the SQLite database file and the media directory. It expects to sit **behind** a
reverse proxy that terminates TLS and also fronts Authelia.

## 7.1.1 Quick local trial (no proxy, no SSO)

To run the current build on your own machine for testing/review — no reverse proxy, no
Authelia — use the committed `Dockerfile` + `docker-compose.yml`:

```bash
cp .env.example .env                 # then set SESSION_SECRET and STELLA_URL=http://localhost:3000
openssl rand -hex 32                 # paste into SESSION_SECRET
./deploy.sh                          # build image + start; waits until healthy
```

`./deploy.sh` (also `bun run deploy`) rebuilds the image from the working tree and
restarts the container, so re-running it redeploys the latest code. `./deploy.sh logs`
follows logs, `./deploy.sh down` stops it. Open `http://localhost:3000` (the compose file binds `127.0.0.1` unless `STELLA_BIND` says otherwise; the container is `read_only` with `/tmp` as tmpfs, all capabilities dropped, `no-new-privileges`) — the first visit
lands on `/setup` to create the local admin. State lives in `./data` (SQLite + media);
delete it to start clean.

> `docker-compose.yml` sets `ORIGIN=${STELLA_URL}`. adapter-node checks the browser's
> `Origin` header against `ORIGIN` on every POST, so if it doesn't match the URL you open,
> **all form submissions fail with 403**. Keep `STELLA_URL` equal to the address you browse to.

## 7.1.2 Trying an unreleased branch/PR on the real family instance

Sometimes the fastest way to sign off on a feature is to try it where it's actually used,
before it's merged/released — as opposed to the local trial above, which needs no special
care. The procedure (host layout, safe steps, guardrails) is the **`prod-trial` skill**
(`.claude/commands/prod-trial.md`) — that file is the single source of truth for it, kept
there rather than here so an agent session finds it by intent ("test this on prod/the
family instance") without needing a pointer into this doc first.

## 7.2 Prerequisites

- A host with Docker + Docker Compose.
- A reverse proxy already terminating TLS for your domains.
- A running **Authelia** instance reachable at a public issuer URL
  (e.g. `https://auth.example.home`).
- A DNS name for Stella (e.g. `https://stella.example.home`).

## 7.3 Directory layout on the host

```
/opt/stella/
├── docker-compose.yml
├── .env
└── data/                 # persistent volume (created on first run)
    ├── stella.db         # + stella.db-wal / stella.db-shm
    └── media/            # originals + thumbnails
```

## 7.4 `.env`

Copy `.env.example` (shipped in the repo) to `.env` and fill in secrets. Never commit
`.env`.

```dotenv
# --- Core ---
STELLA_URL=https://stella.example.home       # public base URL (used to build redirect URIs)
DATABASE_PATH=/data/stella.db
MEDIA_DIR=/data/media
SESSION_SECRET=<64 hex chars>                # `openssl rand -hex 32`; production refuses < 32 chars and `change-me` values
TZ=Europe/Zurich                             # the household's time zone; the compose file passes it on, and Stella warns at start when it runs in UTC
BODY_SIZE_LIMIT=250M                          # request cap (uploads: restored archive, Monica dump, photos); the image sets it; a request without a session is held to 64 KiB by Stella itself
SETUP_TOKEN=                                  # optional: when set, /setup asks for it before creating the first admin
# ADDRESS_HEADER=X-Forwarded-For              # behind a proxy: where adapter-node reads the client address (login throttle keys on it)
# XFF_DEPTH=1                                 # how many proxies append to that header

# --- Auth toggles ---
AUTH_LOCAL_ENABLED=true                       # keep true for a break-glass admin
AUTH_OIDC_ENABLED=true

# --- Diagnostics (off by default) ---
LOG_FORMAT=text                               # `json` or `text`: one line per event, and one access-log line per request, on stdout/stderr.
LOG_LEVEL=info                                # `error`, `warn` or `info`; lines below it are dropped.
                                              # JSON: {"level":"info","msg":"request","requestId","method","path" (no query; a secret link's token is masked: `/cal/***.ics`, `/invite/***`, `/media/immich/***`),"status","durationMs"};
                                              # text: `[info] request requestId=… method=GET path=/ status=200 durationMs=1.2`.
                                              # The id is the proxy's X-Request-Id or a fresh one, and is the one
                                              # an error's log line and the page's "quote this id" carry.
DEBUG_PAGES=false                             # serves the workbench pages under /settings/debug from a build.
                                              # Development has them anyway; a household's instance never needs
                                              # them (they are diagnostics and untranslated), and with this off
                                              # the routes answer 404 (docs/dev/05 §5.7).

# --- Gifts ---
GIFT_CURRENCY=CHF                             # what a gift's value (docs/dev/02 §2.25.16) is counted in: one plain
                                              # string appended to the amount. Empty shows the number alone. Changing
                                              # it renames every amount; nothing is converted.

# --- Release check (on by default) ---
UPDATE_CHECK=true                             # Settings → About says when a newer Stella has been released;
                                              # the server asks GitHub at most once a day, sends nothing about the
                                              # household, and never installs anything (docs/dev/02 §2.17.1). Set to
                                              # false to keep the instance from making that request at all.
UPDATE_FEED_URL=                              # leave empty: Stella's own releases. A fork points this at its own
                                              # `releases/latest`; the e2e suite points it at a local stub

# --- Looking product codes up (off by default; docs/dev/02 §2.25.17) ---
PRODUCT_LOOKUP=false                          # true: a code for the gift stock is sent to the German National
                                              # Library and UPCitemdb, and the server loads the product picture
                                              # from the address they name. Nothing about the household is sent.

# --- Immich (optional; docs/dev/02 §2.24, install.md) ---
IMMICH_URL=                                   # empty: no Immich, and the feature appears nowhere. Otherwise how the
                                              # server reaches Immich — best its internal address on a shared
                                              # network, e.g. http://immich-server:2283. Set together with the key;
                                              # one without the other stops the server at start.
IMMICH_PUBLIC_URL=                            # what "Open in Immich" links point at, e.g. https://immich.example.com;
                                              # empty: the same as IMMICH_URL
IMMICH_API_KEY=                               # created in the admin's own Immich account, read scopes only:
                                              # user.read, person.read, person.statistics, asset.read,
                                              # asset.view. Never logged.
IMMICH_DEMO=false                             # true → an in-memory Immich for the demo household (needs SEED_DEMO=true;
                                              # the e2e server uses it). Never beside IMMICH_URL.

# --- Nextcloud address book (optional; docs/dev/02 §2.16.3, install.md) ---
NEXTCLOUD_ADDRESS_BOOK_URL=                   # empty: no link, and it appears nowhere. Otherwise the household
                                              # book's CardDAV address, e.g.
                                              # https://cloud.example.com/remote.php/dav/addressbooks/users/family/contacts/
NEXTCLOUD_USER=                               # the Nextcloud user that owns (or was shared) that book
NEXTCLOUD_APP_PASSWORD=                       # an app password of that user (Settings → Security in Nextcloud).
                                              # Never logged, never in the database or the archive. The three are
                                              # set together; one or two alone stop the server at start.
NEXTCLOUD_DEMO=false                          # true → an in-memory book for the demo household (needs SEED_DEMO=true;
                                              # the e2e server uses it). Once Stella has written Markus's card, the
                                              # next sync finds it changed by a "phone": a new email, a birthday a
                                              # day off — one fill-in, one difference. Never beside a real book.

# --- Assistant (optional; docs/dev/02 §2.28, using-stella.md) ---
STELLA_ASSISTANT_URL=                         # empty: no assistant, and it appears nowhere. Otherwise any OpenAI-compatible
                                              # base: the household's own model, e.g. http://coolermaster:11434/v1 (Ollama),
                                              # or a hosted one — https://openrouter.ai/api/v1, https://api.openai.com/v1,
                                              # https://api.anthropic.com/v1 — and then the text leaves the house.
                                              # The composer's text goes there and nowhere else; nothing of it is logged.
STELLA_ASSISTANT_MODEL=                       # empty: gemma4:26b-a4b. Any model the endpoint serves with structured
                                              # output (json_schema), e.g. openai/gpt-5.5 on OpenRouter.
STELLA_ASSISTANT_API_KEY=                     # sent as `Authorization: Bearer`; Ollama needs none. Never logged; Settings
                                              # shows it masked (at most four characters at each end).
STELLA_ASSISTANT_TEMPERATURE=                 # empty: 0. A number 0–2, or `default` to send none — Claude through
                                              # Anthropic's endpoint refuses anything below 1.
STELLA_ASSISTANT_REASONING_EFFORT=            # empty: none (a thinking model answers at once). none, minimal, low, medium,
                                              # high, xhigh, max, or `default` to send none — for a model that refuses it.
                                              # A refusal is logged as `Assistant: <model> at <url> answered HTTP 400.`
STELLA_ASSISTANT_TIMEOUT=                     # empty: 60. Seconds for one whole answer, however often the model is
                                              # asked for it; whole, 1–600. A timeout reads *The assistant took too long to answer.*
                                              # Any of these without the URL stops the server at start.
STELLA_ASSISTANT_DEMO=false                   # true → a scripted stand-in for the demo household (needs SEED_DEMO=true;
                                              # the e2e server uses it). Never beside STELLA_ASSISTANT_URL.

# --- Test phase (leave off for real use) ---
SEED_DEMO=false                               # true → seed the Brunner demo dataset on startup (idempotent);
                                              # on a fresh DB also creates admin demo@stella.local / stella-demo-1234
                                              # plus a second member, nina@stella.local (same password), who wrote part of the story
                                              # and shows a one-click "Sign in as demo user" button on /login

# --- OIDC / Authelia ---
OIDC_ISSUER=https://auth.example.home         # discovery: {issuer}/.well-known/openid-configuration
OIDC_CLIENT_ID=stella
OIDC_CLIENT_SECRET=change-me                  # must match Authelia's stored hash (see 7.7)
OIDC_REDIRECT_URI=https://stella.example.home/login/sso/callback
OIDC_SCOPES=openid profile email groups
OIDC_PROVIDER_NAME=authelia

# --- OIDC authorization & mapping ---
OIDC_ALLOWED_GROUPS=stella-users              # only members of this group may sign in
OIDC_ADMIN_GROUPS=stella-admins               # these groups become Stella admins
OIDC_ALLOWED_EMAILS=                          # optional explicit allowlist (comma list)
OIDC_JIT_PROVISION=true                       # auto-create users on first SSO login
OIDC_LINK_BY_EMAIL=true                       # link to an existing local user by verified email (first login only);
                                              # removes that account's password, sessions and tokens (7.4.1)
OIDC_SYNC_ROLES=true                          # re-apply group→role each login, never to a `role_locked` account
OIDC_SYNC_PROFILE=true                        # refresh name/email each login
OIDC_RP_LOGOUT=true                           # also end the Authelia session on logout (needs the post-logout URI below)
```

Generate secrets:

```bash
openssl rand -hex 32   # SESSION_SECRET
openssl rand -hex 32   # OIDC_CLIENT_SECRET (plaintext; Authelia stores its hash)
```

### 7.4.1 What `OIDC_LINK_BY_EMAIL` does to an existing account

With `true` (the default), the first SSO sign-in whose verified email matches an existing account
takes that account over. In the same step Stella removes the account's password, signs out
all its devices and deletes its API tokens and its calendar link, so whoever used the account
before is out (docs/dev/02 §2.1.2). What to know before you turn SSO on:

- **It cannot be undone.** Stella has no way to set a password on an existing account, so a
  linked account signs in through the provider only. Scripts and subscribed calendars of that
  member need a new token and a new calendar link from *Settings*.
- **Keep the break-glass admin apart.** The admin made at `/setup` is linked like any other
  account and loses its password, `role_locked` or not. Give it an email address that no account
  at the provider has, or nobody can sign in while the provider is down.
- **An address that changed hands.** An SSO identity the account already had stays linked. If
  you give someone's address to another person at the provider, remove the first person's
  provider account or take it out of `OIDC_ALLOWED_GROUPS`.
- With `false` no account is linked: a first SSO sign-in is provisioned as a new account (with
  `OIDC_JIT_PROVISION=true`), and fails when an account already has its email.

The log names each link once: `sso account linked`, with the user id and how many passwords,
sessions, API tokens and calendar links were removed.

## 7.5 `docker-compose.yml`

### 7.5.0 Where the image comes from

Releases are cut by release-please. When it publishes a release, the same workflow run
calls `publish`, which builds the image and pushes it to `ghcr.io/polandy/stella` as
`X.Y.Z`, `X.Y` and `latest`. The run's summary prints the line to pin. (The build is called
from the release run rather than triggered by the tag, so it runs once whichever token
release-please pushed the tag with.)

Every build upgrades the base image's Debian packages and is scanned with Trivy
(`scripts/scan-image.sh`) before anything is pushed: a CRITICAL vulnerability that has a fix
stops the push, a fixable HIGH one raises a warning. The scanner image is fetched in its own
step, pinned by digest, from GitHub's registry first and Docker Hub if that fails (same digest on
both); if neither answers the job fails saying the scanner could not be fetched. The HIGH warning
appears only for the scan's own findings code (10); any other failure of a scan fails the job. The pushed image carries SLSA provenance
and an SBOM and is signed keyless with cosign, bound to the `publish.yml` workflow of this
repository:

```sh
cosign verify ghcr.io/polandy/stella@sha256:<digest> \
  --certificate-identity-regexp '^https://github.com/polandy/stella/\.github/workflows/publish\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

CI runs the same build and scan on every pull request, or once per merge at the merge turn when that is switched on ([08 §8.9](08-coding-guidelines.md)). Each Sunday night the
`rebuild` workflow rebuilds the **latest release** the same way, so its `X.Y.Z` tag moves to
a new digest carrying the current security fixes — same code, same version. A rebuild whose
scan still fails (a fix that needs a dependency bump or a newer Bun) pushes nothing.

`latest` moves only when the tag being published is the newest release, so re-publishing an
old tag by hand cannot roll `latest` back. The base image is pinned by digest (`BUN_DIGEST` in
the `Dockerfile`, bumped together with `BUN_VERSION`; `apt-get upgrade` still refreshes the
Debian packages on every build), and every third-party action runs from a commit SHA with its
version in a trailing comment. `ci.yml` has read-only permissions: `contents: read` by default;
the `plan` job adds `actions: read` and `pull-requests: read` for the reuse verdict, the `full set` job
`actions: read` to read a commit's pull request run, the `pr-check` job
`pull-requests: read`.

Pin the **digest**, not a tag — a tag can be moved, a digest cannot:

```yaml
image: ghcr.io/polandy/stella:0.0.3@sha256:…
```

`latest` is fine for a hobby setup where an unattended restart may pick up a new version;
anywhere the running version matters, pin the digest and bump it deliberately — including
the weekly rebuild's digest, which brings only security updates.

### 7.5.1 The file

Minimal, proxy-agnostic version (expose the port to your proxy network):

```yaml
services:
  stella:
    image: ghcr.io/polandy/stella:latest       # pin the digest — see 7.5.0
    container_name: stella
    restart: unless-stopped
    env_file: .env
    environment:
      - ORIGIN=${STELLA_URL}    # adapter-node CSRF: must equal the public URL (7.6)
    volumes:
      - ./data:/data
    expose:
      - "3000"                # reachable by the reverse proxy on the shared network
    # ports:
    #   - "127.0.0.1:3000:3000"   # uncomment to test locally without a proxy
    healthcheck:             # the image has no wget/curl; Bun itself asks
      test: ["CMD", "bun", "-e", "fetch('http://localhost:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 20s
    networks:
      - proxy

networks:
  proxy:
    external: true            # the network your reverse proxy already uses
```

The server runs as the image's unprivileged `bun` user (uid 1000), not as root, so `/data`
must be writable by uid 1000. A host folder as above is created by Docker as root; create it
yourself first, and hand it over once:

```bash
mkdir -p data && sudo chown -R 1000:1000 data
```

A fresh named volume (the repo's own `docker-compose.yml`) needs nothing: Docker copies the
image's ownership into it on first use.

**The health check.** `GET /healthz` is public and answers `200` with
`{"status":"ok"}` to an anonymous caller (Docker, the PWA probe, a monitor) and
`{"status":"ok","version":"0.1.10","migrations":46}` to a signed-in member, only while the database both reads and
writes: it rewrites `user_version` with its own value inside a rolled-back `BEGIN IMMEDIATE`,
because a plain read, and even `BEGIN IMMEDIATE` alone, pass on a file that lost its write
permission. A database that is read-only, locked past the busy timeout or gone answers `503`
with `{"status":"unavailable"}` (a member also sees `"version"`), so Docker marks the container unhealthy and
`./deploy.sh` reports the failed start. The PWA's reachability probe asks the same endpoint, so
the app counts as offline while Stella cannot save, and the outbox holds what is written meanwhile.
`start_period: 20s` covers the start: migrations, the backup before them (7.10) and a full
search-index rebuild take well under a second for a family (measured: 5,000 people and 50,000
notes rebuild in 0.2 s).

### 7.5.2 Traefik labels (optional)

If you use Traefik, add labels instead of a separate proxy config:

```yaml
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.stella.rule=Host(`stella.example.home`)"
      - "traefik.http.routers.stella.entrypoints=websecure"
      - "traefik.http.routers.stella.tls.certresolver=le"
      - "traefik.http.services.stella.loadbalancer.server.port=3000"
```

> Note: Stella does **not** need Authelia's forward-auth middleware — it authenticates
> via OIDC itself. Do not put a `forwardauth` middleware in front of it, or users would
> be asked to log in twice.

## 7.6 Reverse proxy notes

- Terminate TLS at the proxy; forward plain HTTP to the container on port 3000.
- Pass through the `Host` header and `X-Forwarded-*` headers; Stella builds redirect URIs
  from `STELLA_URL`, so that must match the public URL exactly (scheme + host).
- adapter-node validates the browser `Origin` on POSTs against `ORIGIN` (compose sets it to
  `STELLA_URL`). A mismatch yields 403 on every form submit — keep the two in lockstep.
- **Stella throttles sign-in; the proxy sends HSTS** (docs/dev/04 §4.7). In memory, 5 failures per
  e-mail address and 20 per client address per 15 minutes, then 429 with `Retry-After`; an unknown
  address still costs an Argon2 check, so timing names no account. The address comes from
  adapter-node's `getClientAddress()`: behind a proxy set `ADDRESS_HEADER=X-Forwarded-For` and
  `XFF_DEPTH` (number of proxies), or all visitors share the proxy's address. A proxy limit
  (Traefik `ratelimit`, nginx `limit_req`, Caddy `rate_limit`) on `POST /login` still adds a floor
  before the app. Add `Strict-Transport-Security` once the domain is HTTPS-only.
- **Security headers the proxy must leave alone:** no `Permissions-Policy: camera=()` and no
  `Content-Security-Policy` of its own, or the barcode scanner can stop working
  ([install guide](../user/install.md#running-it-behind-your-own-domain)).
- **Body caps:** adapter-node has one `BODY_SIZE_LIMIT` for all routes, so the app holds requests
  without a session (login, setup) to 64 KiB by `Content-Length` and answers 413 (411 for a chunked
  body; an app form over the cap, told by `x-sveltekit-action`, is answered with the redirect to
  `/login` instead of 413, so it keeps what was typed, docs/dev/02 §2.1); signed-in requests get the large limit. If the proxy can cap per path, give `/login` and
  `/setup` a few KiB there too.
- **Slow assistant:** *Sort it out* and *Ask* hold their request until the answer stands, up to
  `STELLA_ASSISTANT_TIMEOUT` seconds (60 by default) in all, however often the model is asked; the
  proxy's read or idle timeout must be at least that, or the member sees a failed round trip
  instead of "took too long".
- Ensure both `stella.example.home` and `auth.example.home` are reachable from the user's
  browser (OIDC redirects happen in the browser).
- **A login proxy in front (forward auth).** Put `/healthz` behind the login with the rest: the app
  asks it whether a sign-in is needed (docs/dev/02 §2.18), and an exempt one hides that. Docker's own check goes to the
  container and is not affected. Exempt `/api/v1/` and `/cal/` only, whose callers cannot show a
  login page and carry their own token.
- **Installing Stella on a phone needs TLS.** A browser registers a service worker only in a
  secure context, so the home-screen install and the offline pages (docs/dev/02 §2.18) work over
  `https://…` and over `http://localhost`, and nowhere else. Reaching Stella by plain HTTP on
  a LAN address still works as an ordinary site — it simply cannot be installed and keeps
  nothing for later. The quick local trial in §7.1.2 is the one case where this shows up.

## 7.7 Authelia OIDC client configuration

Register Stella as a **confidential** OIDC client in Authelia's configuration.

First, hash the client secret with Authelia's helper (use the **plaintext** you put in
`OIDC_CLIENT_SECRET`):

```bash
docker run --rm authelia/authelia:latest \
  authelia crypto hash generate pbkdf2 --variant sha512 --password 'your-oidc-client-secret'
```

Then add the client under `identity_providers.oidc.clients` in Authelia
(`configuration.yml`):

```yaml
identity_providers:
  oidc:
    # ... hmac_secret, issuer_private_key, etc. already configured ...
    clients:
      - client_id: stella
        client_name: Stella
        client_secret: '$pbkdf2-sha512$310000$...'   # the HASH from the command above
        public: false
        authorization_policy: two_factor              # or one_factor, your choice
        require_pkce: true
        pkce_challenge_method: S256
        redirect_uris:
          - https://stella.example.home/login/sso/callback
        # Only on an Authelia that implements RP-initiated logout. 4.39 does not: it has no
        # end-session endpoint, rejects this key outright ("configuration key not expected")
        # and then refuses to start. Leave it out there — Stella signs out locally anyway.
        # post_logout_redirect_uris:
        #   - https://stella.example.home/login?signedOut=1
        scopes:
          - openid
          - profile
          - email
          - groups
        grant_types:
          - authorization_code
        response_types:
          - code
        userinfo_signed_response_alg: none
        token_endpoint_auth_method: client_secret_post
```

### 7.7.1 Groups

Create the groups Stella expects and assign your family members. In Authelia's user
database (`users_database.yml`):

```yaml
users:
  andy:
    displayname: "Andy"
    password: "$argon2id$..."
    email: andy@example.home
    groups:
      - stella-users
      - stella-admins        # → Stella admin
  partner:
    displayname: "Partner"
    password: "$argon2id$..."
    email: partner@example.home
    groups:
      - stella-users         # → Stella member
```

- `stella-users` → may sign in (gate).
- `stella-admins` → granted the Stella **admin** role (via `OIDC_ADMIN_GROUPS`).
- Users without `stella-users` are rejected by Stella with a clear message.

After editing Authelia config, restart/reload Authelia.

## 7.8 First run

1. `cd /opt/stella`, create `.env` (7.4) and `docker-compose.yml` (7.5).
2. `docker compose up -d`.
3. Watch logs: `docker compose logs -f stella`. Migrations run automatically on boot.
4. Open `https://stella.example.home`.
   - **With SSO:** click **“Sign in with SSO”**, authenticate at Authelia. The first
     user in `stella-admins` becomes the household admin; the household is created on
     first admin login.
   - **Break-glass / local:** if `AUTH_LOCAL_ENABLED=true`, the very first run also lets
     you create a local admin account (kept as `role_locked` so IdP sync can't demote it).
5. Invite the rest of the family (Settings → Household → Members), or just have them sign
   in via SSO if `OIDC_JIT_PROVISION=true` and they’re in `stella-users`.

## 7.9 Backups

State is entirely in `/data`.

- **Database and media, online:** `scripts/backup.sh [--container stella] [--keep 14] <out-dir>`
  runs `VACUUM INTO` inside the running container (consistent under WAL, unlike a file copy),
  checks the copy with `PRAGMA integrity_check`, and streams it with `/data/media` out as
  `stella-backup-<UTC stamp>.tar.gz`, laid out like `/data`. It keeps the newest `--keep`
  archives and deletes older ones only after the new one is written. It expects the image's
  layout (`DATABASE_PATH=/data/stella.db`, `MEDIA_DIR=/data/media`) and stops otherwise. It leaves
  out `backups/` (the pre-migration copies) and `import/` (uploads waiting for review). The
  nightly timer and the restore steps are in `docs/user/install.md`, *Backups*. This is the
  point-in-time backup, and the one to restore from.

  The admin button **Settings → Data → Download the archive** is a different thing: a portable
  `.tar` of `household.yaml` plus the images, readable by anything (docs/dev/02 §2.15). Keep it for
  taking the data elsewhere, or for moving a household to another Stella — **Settings → Restore
  from an archive** reads one back in. Note what that restore is: it *adds* what the household
  no longer has and never overwrites what it does have, so it brings deleted records back but
  does not undo edits. Rolling the whole installation back to a point in time is what the
  SQLite snapshot above is for. The upload goes through `BODY_SIZE_LIMIT` (250M in the image)
  and the importer's own 200 MB ceiling; a household bigger than that restores from the snapshot.
- **An external backup is required.** `/data` on the same disk is no backup: a volume snapshot
  (ZFS, LVM, the hypervisor's) or a nightly `scripts/backup.sh` archive copied to a second place.
  `docs/user/install.md`, *Backups* says so and carries the file-swap restore runbook.
- **Whole volume:** stopping the container and copying `./data` is always safe.
- **Before migrations:** a start that is about to migrate copies the database first (7.10)
  to `/data/backups/pre-<version>.db`. That covers a failed update, not a lost disk.
- **Restore:** stop the container, `scripts/restore.sh <archive> <volume-or-host-dir>`, start it.
  The script refuses while a container runs on the volume. It deletes `stella.db`, its `-wal`
  and `-shm` and `media/` first, because a stale WAL would be replayed onto the restored file. It
  then hands `/data` to uid 1000.
- **Proven in CI:** the `image` job runs `scripts/backup-restore-check.sh` on the image it built.
  The check backs up a running demo-seeded container, restores the archive into a fresh volume
  and starts a fresh container on it. It then requires `/healthz` to answer 200 and every
  table's row count and every photo's checksum to match. SQLite's own `sqlite_*` tables are
  left out, because the planner statistics are rebuilt at start.

### 7.9.1 Logging, write order and the media reconcile

Every line goes through the logger port (`src/lib/server/log/`): level, message and the request
id as fields, in `LOG_FORMAT`. `handleError` and the access log use it, so an error's line and the
request's line share the id the member is shown; both show the path with a secret link's token
masked, as in the access-log line (7.4).

**Write order.** An upload writes its files first and its row second; a delete removes the row
first and the file second. A crash in between leaves an orphan file, never a row pointing at
nothing. Each file is written under a temporary name of its own in the same folder
(`<name>.<random>.partial`) and renamed once complete; a failed write removes it, and what a killed
server leaves behind is an orphan like any other. So a failed or killed write never leaves a cut-off
photo under its real name. The one exception to the order is the archive import (docs/dev/02 §2.15),
which writes its rows first and the images after; a failed image write leaves rows without a file,
which the reconcile reports.
When a file cannot be deleted after its rows are gone (a removed or replaced photo or picture, a
deleted contact, entry, circle or stock item, an undo, a pruned change set), the failure is logged
with the file and its cause, the change stands, and the file is left to the reconcile.

**Reconcile** (`src/lib/server/domain/media/reconcile.ts`) runs at every start and as the admin
button **Settings → Data → Tidy the photo files**. It deletes files under `MEDIA_DIR` that no
photo row names (full size, thumbnail, rendition) and that are older than one day (a younger one
may belong to an upload still writing its row); one it cannot delete is logged, left out of the
count, and it goes on with the rest. It also reports rows whose file is missing,
logged as a warning at start and listed in the button's answer; it deletes nothing for them, the
file comes back from a backup.

**The guard.** When no photo row names any file at all but files exist, the reconcile deletes
nothing and says so: that is a fresh or wrong `DATABASE_PATH`, and the photos are the
household's only copy. It does *not* catch an older database with some photos restored beside a
newer `media/`: the newer photos are removed at the next start, accepted, with the one-day grace
and restoring database and `media/` from the same moment as the only protection. Every deleted key is
logged at start. The button asks for no confirmation: it only removes files no entry points to,
the guard covers the wrong-database case, and a file a backup holds comes back with a restore.

**Receipts.** At start, command receipts claimed more than 90 days ago are deleted
(`RECEIPT_RETENTION_MS`, docs/dev/03 §3.3).

**Change sets.** At start and whenever a set is written, change sets created more than 24 hours ago are deleted
(`CHANGE_SET_RETENTION_MS`, docs/dev/03 §3.3), with the files of photos a moment's edit took off.

## 7.10 Updates

```bash
cd /opt/stella
docker compose pull
docker compose up -d
```

**Once, when updating from 0.1.0 or earlier:** those images ran as root, so the existing
`/data` belongs to root and the new non-root server cannot write to it — the container stops
at start-up with `SQLiteError: attempt to write a readonly database`. Hand it to uid 1000 before starting:

```bash
docker compose down
sudo chown -R 1000:1000 ./data                       # a host folder, as in 7.5.1
# or, for a named volume:
docker run --rm -v <volume>:/data alpine chown -R 1000:1000 /data
docker compose up -d
```

Migrations run automatically on startup and are forward-only. Before a start applies any, it
copies the database with `VACUUM INTO` (consistent while the file is open) to
`/data/backups/pre-<version>.db`, named after the version about to migrate, and keeps the newest
three such copies; other files in `backups/` are left alone. A fresh database gets no copy, and a
retried start keeps the copy of its first attempt. The copy is written as
`pre-<version>.db.partial` and renamed once it is complete, so a start that fails or is killed
while copying (a full disk, say) migrates nothing, and the next start of that version copies
afresh. Never roll back with a `.partial` file; it can be deleted while Stella is stopped. To roll back a failed update, stop the
container, put that file in place of `stella.db` (removing `stella.db-wal` and `stella.db-shm`),
and start the previous image. Still take a regular backup (7.9): this copy sits on the same disk.

An older image never starts on a database a newer one migrated: when `__drizzle_migrations`
holds a migration the image's journal does not know, the start stops with
`The database was migrated by a newer Stella`. Run the newer version again, or restore a backup
taken before it.

After the migrations, a start may convert data the new version reads differently, and says so
in the server log (`docker compose logs stella`). The gift records (docs/dev/02 §2.25.4) are such a
step: the first start of a version with them turns Monica gift notes and gift touchpoints into
gifts and logs one line —

```
gifts: converted 41 Monica gift notes and 3 gift touchpoints into 45 gifts; 2 notes left as they are
```

— plus one line per note it leaves alone, naming the note and the person
(`gifts: left the Monica gift note monica:gift:17 on /contacts/<id> as it is (edited)`). Those
notes stay notes; the reason is `edited` (written in since the import), `unparseable` (its first
line no longer reads as the import wrote it), `noDay` (given or received without a day),
`unknownStatus` or `noTitle`. They are named again at each start until somebody moves them onto
the Gifts card by hand or removes them. Check `docs/dev/06-roadmap.md` / release notes for breaking
changes.

## 7.11 Running without SSO (local-only)

For a quick trial or an environment without Authelia:

```dotenv
AUTH_LOCAL_ENABLED=true
AUTH_OIDC_ENABLED=false
```

The login page then shows only the email/password form; the first account created is the
admin. Everything else works identically.

## 7.12 Troubleshooting

| Symptom | Likely cause |
|---|---|
| Redirect loop / "invalid redirect_uri" | `OIDC_REDIRECT_URI` ≠ the URI registered in Authelia, or `STELLA_URL` mismatch. |
| "You are not authorized" after SSO login | User not in `OIDC_ALLOWED_GROUPS` (`stella-users`). |
| Logged in but not admin | User missing from `OIDC_ADMIN_GROUPS`, or `OIDC_SYNC_ROLES=false`. |
| The local admin made at `/setup` is a member after an SSO sign-in | A release before the `role_locked` fix let role sync demote it; sync now leaves it alone, but the role is not restored by itself: set `role = 'admin'` on that row of `user` by hand, with Stella stopped. |
| A local password, API token or calendar link stopped working after the first SSO sign-in | The sign-in linked the account by email and removed them (7.4.1): sign in through SSO and make new tokens in *Settings*. |
| Asked to log in twice | A `forwardauth` middleware is wrongly in front of Stella (7.5.2). |
| "invalid_client" at token exchange | `OIDC_CLIENT_SECRET` plaintext ≠ the hash stored in Authelia. |
| Signed out of Stella but still signed in to Authelia | `OIDC_RP_LOGOUT=false`, or the provider advertises no `end_session_endpoint` — Authelia 4.39 advertises none, so this is expected there. |
| Authelia will not start after adding the client | `post_logout_redirect_uris` on a version that does not know it (4.39): remove the key. |
| Logout ends on a provider error page | `post_logout_redirect_uris` set but missing the `https://…/login?signedOut=1` entry. |
| Images 404 / not persisted | `/data` volume not mounted, or `MEDIA_DIR` misconfigured. |
| Exits at start-up: `attempt to write a readonly database` (`SQLITE_READONLY`) | `/data` not writable by uid 1000 (the server is not root) — `chown -R 1000:1000` it once (7.5.1, 7.10). |
| Exits at start-up: `The database was migrated by a newer Stella` | An older image on a newer database, e.g. after `:latest` moved back — run the newer version, or restore `backups/pre-<version>.db` (7.10). |
| Exits at start-up: `Failed to run the query 'UPDATE …'` with `CHECK constraint failed: <rule>` | The database holds a row that breaks a rule an update added (docs/dev/03 §3.1); nothing was changed. The `WHERE` of the logged query selects the row; fix it (or restore an older backup), then start again. |
| Container `unhealthy`, `/healthz` answers 503 | The database cannot be written: permissions, a full disk or a lock held from outside (7.5.1). |
| Locked out (IdP misconfig) | Sign in with the local break-glass admin (7.11 / `AUTH_LOCAL_ENABLED`); it still has its password only if it was never linked by email (7.4.1). |
