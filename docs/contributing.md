# Contributing

Thanks for helping improve `the-grid-engine`.

## Development

```bash
pnpm install
pnpm run test
pnpm run typecheck
pnpm run build
```

## Workflow

1. Open an issue first for larger changes, so the direction is agreed before you write code.
2. Keep changes focused: one concern per PR when possible.
3. Add or update tests under `src/__tests__/`.
4. Run `pnpm run verify` before opening a PR (tests, build with typecheck, and the built-package check).
5. Use the PR template; describe behavior change and risk.

## Commit style

Prefer conventional, neutral scopes:

- `feat: …`
- `fix: …`
- `docs: …`
- `test: …`
- `chore: …`
- `ci: …`

## Public API changes

- Export only through `src/index.ts` (or documented subpaths)
- Update `docs/api.md` and `CHANGELOG.md`
- Prefer additive changes; document breaking changes clearly

## Code of conduct expectations

Be respectful in issues and reviews. Report security issues privately — see [SECURITY.md](../SECURITY.md).
