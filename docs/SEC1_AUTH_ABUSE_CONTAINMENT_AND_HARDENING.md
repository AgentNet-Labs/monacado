# SEC-1 — Authentication Abuse Containment and Hardening

Status: **implemented locally, not deployed.** Branch `sec-1/auth-abuse-remediation`,
based on Production commit `affd0fb`. Nothing in this document has been applied
to Production. Every Production step below requires explicit approval.

Governing: `MONACADO_PROJECT_CONTRACT.md` (interim D21 ruling, 2026-11-30, recorded on
the governance branch — see §9). This document is an implementation record; it
does not override the Contract.

## 1. Incident summary (Nov 24–30, 2026)

Confirmed abuse; no compromise established. 42 script-registered accounts (40
unverified, 2 "verified" 18 s / 67 s after send — consistent with a mail
scanner following a GET link), 85 emails sent (8 permanently rejected), 138
failed sign-ins, 0 reset completions, 0 sessions since Nov 3, the single
operator account untouched. Pattern: sign-up → 3 sign-ins 5 s apart → reset
request, every 1–5 h, 47 episodes, a new address each cycle — so the existing
per-email budgets never engaged.

## 2. What changed

| Area | Change |
|---|---|
| Trusted network | `src/server/security/trusted-network.ts`. Vercel platform IP headers are trusted only when `MONACADO_TRUSTED_NETWORK_SOURCE=VERCEL`, `VERCEL=1`, and the headers agree; otherwise the request is UNAVAILABLE and shares one bucket. IPv6 → /64. |
| Admission (`SEC-1.v1`) | Sign-up 3/h per network, 20/h aggregate. Reset request 5/h per network, 20/h aggregate. Sign-in 30/15 min per network, **no aggregate** (no global lockout lever). Runs before, and in addition to, the unchanged per-email budgets (sign-in 8/15 min, sign-up 5/h, reset 5/h). Fails closed (503). Redis keys hold HMACs only; windows ≤ 1 h. |
| Containment switches | `MONACADO_SIGN_UP_MODE`, `MONACADO_PASSWORD_RESET_REQUEST_MODE`: unset/`OPEN` = open; anything else = uniform 503. Sign-in has no switch. |
| Bot challenge | Interface only. `MONACADO_AUTH_CHALLENGE_MODE` accepts only `OFF`; any other value → 503 (never silently unchallenged). |
| Sign-up timing | All post-create mail work deferred via `after()` on both new and duplicate branches; responses cost one Argon2id hash + one INSERT attempt regardless of address state. |
| Reset rule (approved interim) | No reset email for an unverified account < 24 h old. Decided in deferred work; response byte-identical. |
| Verification | GET page renders a confirm button only (no DB access). `POST /api/auth/verify-email/confirm` (JSON, Origin-checked) is the sole consumer; conditional `updateMany` out of PENDING. |
| SMTP suppression | `DESTINATION_REJECTED` now creates a suppression (create-only; keeps a stronger existing reason; re-applies a lifted one). Correction: `npm run email:suppression -- inspect|lift`. |
| Security events | `SecurityEvent` + `SecurityEventAudit` (migration `20261130120000_add_security_events`). Recorded after response from every auth route; 90-day purge cron; audited operator read `npm run security:events`. |
| Inventory | `npm run auth:incident-inventory` — single read-only session, pseudonymised output. |

## 3. Interim D21 implementation map

| Condition | Where |
|---|---|
| Dedicated HMAC-SHA256 secret, separate from throttle credentials | `resolveNetworkPseudonymSecret` (≥ 32 chars, refused if equal to `MONACADO_SIGN_IN_THROTTLE_SECRET`) |
| No raw IP in durable records | No IP column; `networkPseudonym` = HMAC; test asserts row JSON excludes the IP |
| Source, country, proxy/VPN/Tor flags, confidence, policy version | `networkSource`, `networkCountry`, `anonymizer*`, `classificationSource`, `classificationConfidence` (NULL — Vercel states none), `policyVersion` |
| Action, outcome, reason, timestamp, pseudonymous account ref | `action`, `outcome`, `reason` (closed vocabulary), `occurredAt`, `accountRef` (opaque id, no FK) |
| Automatic auditable purge at 90 days | `/api/internal/operations/security-events/purge`, daily `17 4 * * *`, PURGE audit row every run |
| Operator-only audited read-only access | `scripts/security-events.ts`, READ audit row written before reading |
| Privacy disclosures before activation | **Open prerequisite** (§7) |
| Redis counters ephemeral, TTL ≤ 1 h | All windows ≤ 3600 s (tested) |
| Pseudonyms treated as personal data | Stated in schema and here; retention and access controls apply |

## 4. Network eligibility (US-only, deny detected proxy/VPN/Tor)

The approved requirement is preserved and **not claimed as enforced.**

- **Geography:** `x-vercel-ip-country` is available on every plan and is
  recorded. It is not enforced at auth endpoints in this change.
- **Anonymizer classification:** the only platform source is
  `x-vercel-waf-source`, documented for **Priority** projects. The project's
  Priority status is unverified. The code reads it only when the operator sets
  `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE=true`; otherwise the event records NOT
  EVALUATED (NULL), never "clean". Its absence on a non-Priority project is
  indistinguishable from "not an anonymizer", so enforcing on it without
  attestation would be wrong.
- **To complete:** confirm the plan/feature, capture real headers from a
  sanctioned test request, then implement and test enforcement under an
  explicit policy.

## 5. Vercel Firewall containment plan (prepared — NOT applied)

Goal: stop the email-abuse campaign without touching sign-in. The rules target
only `POST` to the sign-up and reset-request endpoints. `/api/auth/sign-in` is
deliberately excluded.

Limits of the firewall plan:

- **Rotating IPs:** the incident's network data was never captured (there is no
  log drain), so per-IP rate limits may not stop an attacker who rotates IPs.
- **Per-region counters:** WAF counters are per region.
- **Challenge actions:** a `challenge` action does not work for JSON `fetch`
  calls, so these rules use `rate_limit` and `deny`, not `challenge`.

### Tier A — rate limit (preferred; keeps registration open)

Stage these in `log` mode first, then review:

```bash
vercel firewall rules add "SEC-1 sign-up rate limit" \
  --condition '{"type":"path","op":"eq","value":"/api/auth/sign-up"}' \
  --condition '{"type":"method","op":"eq","value":"POST"}' \
  --action rate_limit --rate-limit-window 3600 --rate-limit-requests 3 \
  --rate-limit-keys ip --rate-limit-action log --yes

vercel firewall rules add "SEC-1 reset-request rate limit" \
  --condition '{"type":"path","op":"eq","value":"/api/auth/password-reset/request"}' \
  --condition '{"type":"method","op":"eq","value":"POST"}' \
  --action rate_limit --rate-limit-window 3600 --rate-limit-requests 5 \
  --rate-limit-keys ip --rate-limit-action log --yes

vercel firewall diff     # review; the operator publishes
```

After the traffic review, move to enforcement by changing `--rate-limit-action`
from `log` to `rate_limit` (which returns 429).

### Tier B — temporary block of registration (strongest; no deploy needed)

This stops the campaign outright. Sign-in and reset completion are untouched.

```bash
vercel firewall rules add "SEC-1 sign-up hold" \
  --condition '{"type":"path","op":"eq","value":"/api/auth/sign-up"}' \
  --condition '{"type":"method","op":"eq","value":"POST"}' \
  --action deny --yes
```

Reset requests are deliberately left open. The 24-hour hold in the code removes
the reset-email amplification, and a deny rule on reset requests would also
lock out legitimate users who need recovery.

**Rollback:** `vercel firewall rules disable "<name>"` followed by a publish.
Do not use `--duration` on these rules, because persistent actions outlive the
removal of the rule.

**Application-level equivalent:** after deployment, set
`MONACADO_SIGN_UP_MODE=CLOSED`. It requires a redeploy to take effect.

## 6. Quarantine proposal (no action taken)

**Inventory source:** Phase 1, reproducible with
`npm run auth:incident-inventory -- --target=production`. The command is
read-only and was not run as part of this change.

The proposal is governed, staged, and reversible:

1. **Owner review.** The owner reviews the 42 accounts. Candidates have no
   sessions, no entitlements, and were created Nov 24–30. The operator account
   is excluded by construction.
2. **Mark the accounts.** Each account is marked non-destructively. This
   requires a reviewed status value (e.g. `QUARANTINED`) or a separate
   `AccountRestriction` record; neither exists today, so this needs its own
   phase and Contract review. **Nothing is deleted.**
3. **Retain evidence.** The rows remain as incident evidence. Deletion, if it
   ever happens, is a separate governed decision.
4. **Release path.** A legitimate owner who completes POST verification can be
   released by the operator.

## 7. Deployment order (requires approval at each step)

1. **Generate the secret.** Generate `MONACADO_NETWORK_PSEUDONYM_SECRET` (≥ 32
   random chars, distinct from every other secret). Set it in Vercel Production
   together with `MONACADO_TRUSTED_NETWORK_SOURCE=VERCEL`.
   - **Without these, every sign-up, sign-in, and reset request returns 503**
     (fail closed).
   - `CRON_SECRET` already exists for the dispatcher.
2. **Update the privacy disclosures** (an interim D21 condition).
3. **Apply the migration.** Apply `20261130120000_add_security_events` through
   the approved Production migration path.
   - It is additive: two `CREATE TABLE`s with PKs, no `DROP`, and no FK.
   - Then verify the schema.
4. **Push the release.** Push the security-release commit to `main`. Note that
   local `main` (d830a41) holds nine undeployed commits that are **not** part of
   this release. The release must be the security branch, either fast-forwarded
   from `affd0fb` or promoted by an explicitly approved method, and local `main`
   must later be reconciled by a merge.
5. **Verify Production.** Do the following:
   - Check that a legitimate sign-in works.
   - Check that the verify link renders a button and does not verify on its own.
   - Check that `SecurityEvent` rows appear with no IP and no address.
   - Confirm the real Vercel headers satisfy the trust checks (from a sanctioned
     request).

**Rollback:**

- **Code:** redeploy `affd0fb`. The new tables are inert to the old code.
- **Containment:** use the firewall rule disable commands in §5.

## 8. Known limitations

- Per-hour limits alone do not stop a campaign that runs about 7 times a day.
  The reset hold, suppression, verification POST, and containment are what
  matter.
- Event recording is best-effort: if an instance dies between the response and
  the write, that event is lost.
- `SecurityEvent` retention uses the runtime user's existing DELETE grant. A
  dedicated least-privilege reader for the operator script is recommended
  before routine use.
- The purge SQL (`DELETE … ORDER BY … LIMIT ?`) and the migration were not run
  against MySQL locally, because the local database is unavailable (§10).

## 9. Governance

The interim D21 ruling is recorded in the Contract and the requirements
register on the separate branch `sec-1/governance-d21`, which is based on local
`main`. Keeping it there keeps the security release free of the undeployed
development commits.

## 10. Validation status

- **Unit tests:** all pass (68 SEC-1 tests plus the full non-DB suite).
- **Lint, typecheck, and build:** see the phase report.
- **DB integration suites:** **not run.** The approved local database
  `monacado_phase0e2` (127.0.0.1:3308) no longer exists on this machine:
  - Docker has no containers, volumes, or MySQL image.
  - There is no datadir.
  - Per instruction, it was not recreated.

  Updated integration cases are in place and must pass before release:
  - reset hold
  - rejection suppression
  - admission injection
