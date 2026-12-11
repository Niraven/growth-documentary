# growth-documentary - Agent Instructions

## Authoritative Verification Commands (Run Before Any Commit or PR)

- Full deterministic check: `pnpm run check` (lint + typecheck + vitest + production build)
- Unit/integration tests: `pnpm test`
- Lint: `pnpm lint`
- Production build: `pnpm build`
- Accessibility verification: `pnpm run a11y` (runs against production preview)
- Pre-commit hook: `.githooks/pre-commit` (`git config core.hooksPath .githooks`)

## Boundaries & Trust Pyramid Rules

1. **Deterministic first:** Never bypass lint, typecheck, a11y, or test failures with `// eslint-disable`, `@ts-ignore`, or excuse comments. Fix the root cause.
2. **Compound Engineering:** Every recurring bug or review comment must graduate into a lint rule, type constraint, test case, or feature-map invariant rather than prompt prose.
3. **UI & Motion Craft:** Load Emil Kowalski (`emil-design-eng`, `emil-break-ui`, `emil-review-animations`, `emil-fix-layout-shift`), Meng To (`mengto-no-ai-design-slop`), and `frontend-quality-gate` for UI work. Verify rendered desktop + mobile viewports, zero console errors, and `a11y` = 0 violations before claiming done.
4. **Git safety:** Never commit or push directly to `main`; use isolated worktrees/branches and require an independent cross-model diff review before merging.
