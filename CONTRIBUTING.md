# Contributing to BEYU OS

## Architectural Rules (non-negotiable)

1. **One GlobalUserID** — never create competing identity models.
2. **Tenant isolation** — every query must use the canonical `tenantScopeIds()` helper.
3. **Audit atomicity** — domain mutations and audit records share a transaction.
4. **HCM is inside BEYU OS** — never a separate HCM OS.
5. **Family Office is inside BEYU OS** — never a separate Family Office OS.
6. **Tax Intelligence is inside Finance OS** — never a separate Tax OS.
7. **Noelia is the single AI identity** — AI never bypasses authorization.
8. **Migrations only** — never use `drizzle-kit push` for production schema changes.
9. **No secrets in source** — all credentials come from environment variables.
10. **Family Office is parallel oversight, not executive control.** It oversees all family and business matters
    across the business structure and oversees the independent Foundation within lawful mandate
    and agreed reporting. The Holding Company runs all commercial business matters. Foundation governance,
    charitable decisions, assets and fiduciary duties remain independent. Oversight does not confer
    blanket data access or authority to direct, approve, block or execute another body's decisions.

## Development Workflow

```bash
git checkout -b feature/your-feature main
npm ci                # reproducible install from the committed lockfile
cp .env.example .env  # fill in local values
npm run migrate
BEYU_BOOTSTRAP_PASSWORD=your-local-pw npm run seed
npm run dev
npm test
npm run build
```

## Pull Request Requirements

- [ ] TypeScript clean (`npm run typecheck`)
- [ ] Tests pass (`npm test`)
- [ ] Production build passes (`npm run build`)
- [ ] No credential literals in source
- [ ] Tenant-scoped queries use `tenantScopeIds()`
- [ ] Domain mutations use `withAuditTransaction()` or `recordAuditTx()`
- [ ] New schema changes have a migration file
- [ ] Architecture changes have an ADR
