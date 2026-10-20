# AGENTS.md

## SDA — regra obrigatória de engenharia

**Antes de programar, corrigir bugs, otimizar, refatorar ou publicar**, ler e aplicar a Skill [SDA — Desenvolvimento Seguro](.agents/skills/sda-desenvolvimento-seguro/SKILL.md). Primeiro preservar dados, permissões, integrações, isolamento por organização/loja e funcionalidades existentes; depois corrigir a causa raiz e só então otimizar. Documentar dependências, baseline, testes de regressão, evidências e GO/NO-GO; não publicar com regressão crítica nem declarar testes não realizados como aprovados. Se for pedido apenas diagnóstico, não alterar nada. Prevalecem as instruções mais restritivas.


## Project Context

This is a Base44 app repository. Treat it as user-owned application code, keep changes focused on the user's request, and preserve existing project conventions.

Start with `README.md` for local setup, environment variables, and publish workflow.

## Base44 References

- CLI overview: https://docs.base44.com/developers/references/cli/get-started/overview.md
- Agent skills: https://docs.base44.com/developers/backend/overview/skills.md

If your agent supports Agent Skills, install or update Base44 skills before Base44-specific work:

```bash
npx skills add base44/skills
```

## Key Files

- `src/`: frontend application source.
- `src/api/base44Client.js`: frontend Base44 SDK client.
- `vite.config.js`: Vite config and Base44 Vite plugin setup.
- `.env.local`: local-only environment values; never commit secrets.

## Next Delivery access invariant

- Next Delivery uses tenant-scoped access. Registered users must resolve their `organization_id` and `store_id` through `TenantMembership` / `ensureDeliveryAccess` before operational data is read.
- Operational entity reads must remain scoped to `user.data.organization_id` (admin remains allowed). Do not restore broad `role: user` read rules.
- Keep writes protected: normal `user` accounts are read-only for operational entities; `admin` may create/update/delete, while webhook backend writes continue through service role.
- PascalCase schema files are canonical. Slug/lowercase compatibility copies currently exist for several entities; while they remain, keep them semantically identical to the canonical schema so a later schema sync cannot restore stale permissions.

## Working Notes

- Use `base44 dev` as the default local development command when you need the local Base44 backend. It can run the backend and frontend together.
- When docs or code mention the frontend being started automatically, that usually means the Base44 project config includes `site.serveCommand`, for example `"serveCommand": "npm run dev"` in `base44/config.jsonc`.
- Use `npm run dev` only for frontend-only work against the hosted Base44 backend.
- Prefer the existing Base44 CLI workflow over adding new npm scripts for Base44-specific tasks.
- Reuse the existing SDK client and Vite plugin patterns before adding new Base44 integration paths.
- Run the relevant checks from `package.json` before finishing code changes.
