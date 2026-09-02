# AGENTS.md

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

- This app is currently a single-store/single-tenant Next Delivery deployment. Every registered app user (`role: user` or `role: admin`) must be able to READ Store, InstaOrder, Customer, OrderItem, OrderPayment, WebhookEvent, OrderStatusHistory, and OrderStateSnapshot.
- Never make dashboard read access depend on `user.organization_id`, `user.store_id`, `user.data.organization_id`, or `user.data.store_id`. The Dgustar user record may not contain those custom fields, and restoring tenant-field RLS causes the entire dashboard to render zero values for non-admin users.
- Keep writes protected: normal `user` accounts are read-only for operational entities; `admin` may create/update/delete, while webhook backend writes continue through service role.
- There are both PascalCase and slug/lowercase entity schema files for several entities. If an entity RLS rule is changed, keep both copies semantically identical so a later schema sync cannot restore stale permissions.

## Working Notes

- Use `base44 dev` as the default local development command when you need the local Base44 backend. It can run the backend and frontend together.
- When docs or code mention the frontend being started automatically, that usually means the Base44 project config includes `site.serveCommand`, for example `"serveCommand": "npm run dev"` in `base44/config.jsonc`.
- Use `npm run dev` only for frontend-only work against the hosted Base44 backend.
- Prefer the existing Base44 CLI workflow over adding new npm scripts for Base44-specific tasks.
- Reuse the existing SDK client and Vite plugin patterns before adding new Base44 integration paths.
- Run the relevant checks from `package.json` before finishing code changes.
