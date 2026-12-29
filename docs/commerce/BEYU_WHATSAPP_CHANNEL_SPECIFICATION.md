# BEYU OS — Official WhatsApp Business Channel Specification

Status: `IMPLEMENTED` / `SIMULATED` (authenticated webhook/command adapter implemented; no external Meta/WhatsApp BSP credentials connected)

## Reuse Principle
Conversational commerce reuses BEYU OS's canonical Communications Platform (`src/lib/communications/` — `types.ts`, `channel-registry.ts`, `provider-registry.ts`) for consent posture, template governance, provider neutrality, and simulated adapters. No unofficial WhatsApp scraping, Web JS session automation, or Meta secrets exist in this codebase.

## Surface
- Endpoint: `POST /api/v1/commerce/whatsapp/webhook` (protected by `guarded()`, requires `commerce:order.create`, returns `adapterMode: "SIMULATED_NO_EXTERNAL_SEND"`).
- Pure command parser & renderer: `src/lib/commerce/whatsapp-commands.ts`.

## Supported Bilingual Commands (Swahili & English)
| Command | Swahili Alias | English Alias | Action | Consent Gate |
|---|---|---|---|---|
| `/menu` | `/orodha`, `habari`, `mambo` | `menu`, `start`, `hi`, `hello` | Display command directory | Public menu |
| `/price` | `/bei` | `price`, `prices` | List up to 10 approved active SKUs | Public catalogue |
| `/order <SKU> [msisdn]` | `/agiza`, `nunua` | `order`, `buy` | Validate SKU & masked recipient, return `CREATE_ORDER_DRAFT` | **Required** (`transactionalConsent = true`) |
| `/pay <orderNumber>` | `/lipa` | `pay` | Official provider instructions; **explicitly rejects screenshots as proof** | **Required** |
| `/status <orderNumber>` | `/hali` | `status` | Read 3-axis status (`order`, `payment`, `fulfilment`) | Tenant-scoped lookup |
| `/help` | `/msaada` | `help` | Help instructions | None |
| `/complaint <details>` | `/malalamiko`, `tatizo` | `complaint`, `support` | Trigger `OPEN_SUPPORT_CASE` | None |

## Security & Privacy Controls
- Input truncated at `1000` characters to bound processing.
- Caller phone number (`fromMsisdn`) and recipient phone numbers are normalized, **masked** (`+255 *** *** 678`), and **hashed** with tenant-scoped SHA-256 / HMAC-SHA-256 before DB lookup or logging.
- Logs record only `sanitizedLogSummary` (never raw message PII or unmasked MSISDNs).
- Promotional messaging remains opt-in (`promotional_consent = false` by default).
- Every simulated reply appends `[MAJARIBIO / SIMULATED]` or `[SIMULATED MODE]`.
