# RB-016: Noelia Kill Switch

**Severity:** P0 (activation)  
**Trigger:** AI system behaving unsafely or outside governance boundaries  
**Last Tested:** NOT_TESTED  
**Owner:** Chief Risk & Compliance Officer

## 1. Activation

A person holding `ai:killswitch.manage` (Chief Risk & Compliance Officer or
Chief Governance Officer), signed in with MFA:

```
POST /api/v1/ai/noelia/control
{ "command": "STOP", "targetType": "ALL", "targetRef": "*",
  "targetTenantId": null, "reason": "<at least 10 characters>" }
```

- Platform-wide stops (`targetTenantId: null`) need an unscoped grant.
- A tenant stop names its tenant in `targetTenantId`.
- `targetType`: ALL, AI_IDENTITY, TENANT, TOOL, CAPABILITY, MODEL, PROVIDER, OS.
- `expiresAt` is optional. An expired stop no longer blocks.

## 2. Effects

Matching stops block registered tool execution, model routing, governed model
execution, fallback selection and the HIVE execution boundary. A stop does not
cancel records already written and deletes no evidence.

## 3. Verification

```sql
SELECT target_type, target_ref, tenant_id, enabled, expires_at
FROM noelia_kill_switch WHERE enabled;
```

Each command is also recorded in the audit log as `ai.noelia.control.stop` or
`ai.noelia.control.resume`.

## 4. Deactivation
Send the same command with `"command": "RESUME"` and the same target and tenant.
Only that owner's stop is lifted. Before resuming:
- Root cause identified and fixed
- Authorization by a holder of `ai:killswitch.manage`
- Verification tests passing
- Audit trail entry

## References
- [RB-015: AI Incident](./RB-015-ai-incident.md)
