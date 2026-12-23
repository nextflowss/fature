# Base44 Project

> **SDA — PRIORIDADE EM TODA PROGRAMAÇÃO:** antes de criar, corrigir, otimizar, refatorar ou publicar, ler a [Skill SDA — Desenvolvimento Seguro](.agents/skills/sda-desenvolvimento-seguro/SKILL.md) e o [AGENTS.md](AGENTS.md). Preservar os fluxos operantes; mapear impactos e permissões; aplicar a menor mudança reversível; testar a correção e regressões; relatar GO/NO-GO e o status real de publicação. Pedidos somente de auditoria ou planejamento não autorizam alterações. Regras mais restritivas continuam válidas.


Use this repository to run and edit the app locally, then publish changes back through Base44.

Any change pushed to the repo will also be reflected in the Base44 Builder.

## Prerequisites

1. Clone the repository using the project's Git URL.
2. Navigate to the project directory.
3. Install dependencies: `npm install`.
4. Install the Base44 CLI: `npm install -g base44@latest`.
5. Install [Deno](https://docs.deno.com/runtime/getting_started/installation/) — the local Base44 backend runs on it.

Run `base44 --help` (or see the [CLI reference](https://docs.base44.com/developers/references/cli/commands/introduction)) for the full command surface.

## Run Locally

Three commands, from the project root:

```bash
base44 login   # one-time per machine
base44 link    # one-time per clone
base44 dev     # local backend + frontend together
```

Open the frontend URL that `base44 dev` prints (typically `http://localhost:5173`).

Notes:

- **Every fresh clone needs `base44 link`.** It writes `base44/.app.jsonc` (the app-id pointer), which is deliberately gitignored. Your app id is in the Builder URL (`app.base44.com/apps/<id>/...`); `base44 link --help` shows the non-interactive flags.
- **`base44 dev` runs the frontend for you** (via `site.serveCommand` in this repo's `base44/config.jsonc`) — never run `npm run dev` yourself: alone it serves a UI with no backend behind it (`[base44] Proxy not enabled`, every `/api` call fails), and alongside `base44 dev` the second Vite silently takes the next port and you end up looking at the wrong one.
- **The app must be published at least once for the UI to load under `base44 dev`.** The frontend boots by fetching app settings from the hosted app; before the first publish that fails and every page redirects to login. The local API works regardless.
- Entities, functions, and auth run locally — entity data is **in-memory only**, wiped when `base44 dev` restarts. Everything else (Core integrations, OAuth login) is forwarded to your deployed app. Full breakdown: [Local development overview](https://docs.base44.com/developers/backend/overview/local-dev/local-development-overview).

## Frontend Only, Hosted Backend

To work on just the frontend against your app's live hosted backend:

```bash
base44 dev --remote
```

⚠️ In this mode writes go to your app's **production data** — plain `base44 dev` keeps everything local.

## Publish Your Changes

After pushing your changes to git, open the Base44 dashboard and publish the app:

```bash
base44 dashboard open
```

This repo syncs to Base44 through git, so publish from the dashboard rather than `base44 deploy` — a CLI deploy ships your local tree directly, bypassing the sync, and the deployed state silently diverges from the repo.

## Shared rules and compatibility copies

The repository keeps independent Base44 function directories and schema aliases intact. Identical files are registered in `scripts/shared-contracts.json`, with one canonical source per group. Edit the canonical source, inspect the diff, synchronize the registered copies, and run the regressions before committing. The quality gate checks both declared copies and new identical source-file groups.

```bash
node scripts/shared-contracts.mjs --check
node scripts/shared-contracts.mjs --write
node --test tests/*.test.mjs
```

`--check` is read-only and the default. `--write` updates only existing registered copies, never creates or deletes files and never changes the source. Review the resulting diff; it is not a deploy command. The Linux CI is authoritative for case-sensitive schema aliases. The two different catalog rule contracts (checkout and agent) are deliberately separate until their behavior is proven equivalent. No dependency or environment variable is required.

## Docs & Support

GitHub integration: [https://docs.base44.com/developers/app-code/local-development/github](https://docs.base44.com/developers/app-code/local-development/github)

Local development: [https://docs.base44.com/developers/backend/overview/local-dev/local-development-overview](https://docs.base44.com/developers/backend/overview/local-dev/local-development-overview)

Support: [https://app.base44.com/support](https://app.base44.com/support)
