# SEC-1 — Authentication Abuse Containment and Hardening

Status: **implemented and validated locally (including DB integration), not
deployed.** Branch `sec-1/auth-abuse-remediation`, based on Production commit
`affd0fb`. Production is behind Vercel Authentication for all domains
(`ssoProtection.deploymentType = "all"`, verified 2026-12-01). Nothing in this document has been applied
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
| Disclosure | `/privacy/security`, plus a notice on every auth form (interim D21). |
| Network eligibility | Deterministic US-only / no-anonymizer decision; **OFF** pending ruling and Priority (§4). |
| Local validation env | `dev/local-mysql/`: persistent MySQL 8.4 + Upstash-protocol Redis. |

## 3. Interim D21 implementation map

| Condition | Where |
|---|---|
| Dedicated HMAC-SHA256 secret, separate from throttle credentials | `resolveNetworkPseudonymSecret` (≥ 32 chars, refused if equal to `MONACADO_SIGN_IN_THROTTLE_SECRET`) |
| No raw IP in durable records | No IP column; `networkPseudonym` = HMAC; test asserts row JSON excludes the IP |
| Source, country, proxy/VPN/Tor flags, confidence, policy version | `networkSource`, `networkCountry`, `anonymizer*`, `classificationSource`, `classificationConfidence` (NULL — Vercel states none), `policyVersion` |
| Action, outcome, reason, timestamp, pseudonymous account ref | `action`, `outcome`, `reason` (closed vocabulary), `occurredAt`, `accountRef` (opaque id, no FK) |
| Automatic auditable purge at 90 days | `/api/internal/operations/security-events/purge`, daily `17 4 * * *`, PURGE audit row every run |
| Operator-only audited read-only access | `scripts/security-events.ts`, READ audit row written before reading |
| Privacy disclosures before activation | `/privacy/security`, linked from every auth form; numbers pinned to the governing constants by test. The full privacy notice remains LEGAL (register F10/F12) |
| Redis counters ephemeral, TTL ≤ 1 h | All windows ≤ 3600 s (tested) |
| Pseudonyms treated as personal data | Stated in schema and here; retention and access controls apply |

## 4. Network eligibility (US-only, deny detected proxy/VPN/Tor)

`src/server/security/network-eligibility.ts` implements the rule as a pure,
deterministic decision over the trusted observation and a versioned policy
passed as data. It denies when:
- the network is untrusted;
- country evidence is missing;
- the country is not in the allowed list;
- anonymizer classification is unavailable;
- a VPN, Tor, proxy, or residential proxy is detected.

Wiring and recording:
- **Where it runs.** It is wired before admission into sign-up, sign-in, and
  reset request.
- **What the caller sees.** A denial returns a neutral 403
  (`REQUEST_NOT_PERMITTED`).
- **What is recorded.** The SecurityEvent records the specific reason.
- **What it never reads.** Forwarding headers are never treated as proxy
  evidence.
- **What it never touches.** Machine-to-machine routes (cron, internal operator
  routes) never call it.

**It is OFF** (`MONACADO_NETWORK_ELIGIBILITY_MODE` unset). It is not claimed as
enforced, for two independent reasons:

1. **Authority conflict, awaiting a ruling.**
   - Contract §8.1 requires eligibility from a versioned, *database-backed*
     Market Eligibility Policy, with "no value compiled into code as the
     authority".
   - The per-action Risk Policy content is open decision D20.
   - The policy object in code is therefore labelled DRAFT
     (`SEC-1-NE.draft-1`).
2. **External dependency.**
   - **Proxy/VPN/Tor signals.** Vercel provides anonymizer classification
     (`x-vercel-waf-source`, the `traffic_source` WAF condition, the Traffic
     Sources managed ruleset) only on **Priority projects** (Beta, $200/month
     per project on Pro).
   - **This project:** the team is on **Pro** and the project is **not
     Priority**.
   - **Why the header can't be used now:** on a non-Priority project the
     header is absent for every request. Absence is indistinguishable from "no
     anonymizer", so the code treats classification as unavailable unless
     `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE=true` attests Priority.
   - **Consequence:** enabling ENFORCE today would refuse every request,
     including the operator's sign-in.
   - **Country:** `x-vercel-ip-country` is available on all plans. It is IP
     geolocation, not proof of location (§8.2).

**To complete:**
1. A ruling on the policy's authority and storage (§8.1, D20).
2. Upgrading the project to Priority, or approving another classification
   provider.
3. Capturing real headers from a sanctioned request.
4. Then setting `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE=true` and
   `MONACADO_NETWORK_ELIGIBILITY_MODE=ENFORCE`.

Separately: Contract §8.1 also leaves US territories unauthorized (D19). The
draft therefore allows `US` only, so `PR`, `GU` and the other territory codes
are denied.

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

**Production configuration (names only; checked 2026-12-01):**

| Variable | Production | Needed for |
|---|---|---|
| `MONACADO_NETWORK_PSEUDONYM_SECRET` | **absent** | Admission. Without it, sign-up, sign-in, and reset request **all fail closed with 503**. |
| `MONACADO_TRUSTED_NETWORK_SOURCE=VERCEL` | **absent** | Per-network attribution. Without it, every request shares the single "unattributed" bucket, so the per-network limits become **global** caps (sign-in: 30 per 15 min for everyone). Must be set. |
| `MONACADO_REDIS_REST_URL`, `MONACADO_REDIS_REST_TOKEN` | set | Existing throttles and admission |
| `MONACADO_SIGN_IN_THROTTLE_SECRET` | set | Existing per-email throttle keys. Must differ from the pseudonym secret. |
| `CRON_SECRET` | set | Dispatcher and the new purge cron |
| `MONACADO_APP_ORIGIN` | set | Origin checks, including the verification POST |
| `MONACADO_SIGN_UP_MODE`, `MONACADO_PASSWORD_RESET_REQUEST_MODE` | absent (= OPEN) | Optional containment |
| `MONACADO_AUTH_CHALLENGE_MODE` | absent (= OFF) | Must stay unset or `OFF` |
| `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE`, `MONACADO_NETWORK_ELIGIBILITY_MODE` | absent | Leave unset until §4 is resolved |

**Order:**

1. **Set the secrets.** Set `MONACADO_NETWORK_PSEUDONYM_SECRET` (at least 32
   random characters, unique) and `MONACADO_TRUSTED_NETWORK_SOURCE=VERCEL`.
2. **Apply the migration.** Apply `20261130120000_add_security_events` through
   the approved Production migration path, then verify the schema.
   - It is additive: two `CREATE TABLE`s with primary keys, no FKs, no DROP.
   - It was validated locally as a user holding exactly the Production
     migration grants.
3. **Release the branch.** Fast-forward `origin/main` from `affd0fb` to the
   security branch head. That is a single push and deploys **only** SEC-1.
   - Local `main`'s nine undeployed commits are not in that history.
   - Local `main` must then merge the release (§12).
4. **Verify Production, while Vercel Authentication is still on.** As an
   authenticated operator:
   - A legitimate sign-in works.
   - The verify link renders a button and does not verify on load.
   - `SecurityEvent` rows appear with no IP and no address.
   - The real Vercel headers pass the trust checks.
   - The purge cron answers 200.

**Rollback:**
- **Code:** redeploy `affd0fb`. The new tables are inert to the old code.
- **Edge containment:** disable the firewall rules in §5.

**Vercel Cron and protection.** Vercel Cron still reaches the functions under
`deploymentType: "all"`. Dispatcher invocations returned 200 at 23:55, 00:00,
and 00:05 UTC, after the configuration change at 23:54:22 UTC.

## 8. Known limitations

- Per-hour limits alone do not stop a campaign that runs about 7 times a day.
  The reset hold, suppression, verification POST, and containment are what
  matter.
- Event recording is best-effort: if an instance dies between the response and
  the write, that event is lost.
- `SecurityEvent` retention uses the runtime user's existing DELETE grant. A
  dedicated least-privilege reader for the operator script is recommended
  before routine use.
- Proxy/VPN/Tor classification is unavailable on this project (not Priority);
  network eligibility is implemented but OFF (§4).

## 9. Governance

The interim D21 ruling is recorded in the Contract and the requirements
register on the separate branch `sec-1/governance-d21`, which is based on local
`main`. Keeping it there keeps the security release free of the undeployed
development commits.

## 10. Validation status (2026-12-01)

**Local database.** The former `monacado_phase0e2` database was unrecoverable,
for two reasons:
- The Docker Desktop VM had been reset, and holds only an unrelated image.
- The Time Machine destination failed to mount.

It was replaced by the persistent definition in `dev/local-mysql/`:
- MySQL 8.4 with `sql_require_primary_key=ON`.
- A named volume.
- The Production-equivalent migration user.

Persistence was demonstrated across a container restart and a container
recreation.

**Results:**
- **`npm run validate`:** passes.
- **`npm run db:test`:** all suites pass, including the new
  `sec1-security.integration.test.ts`.
  - It runs against real MySQL plus an Upstash-protocol Redis.
  - It covers the real Lua admission, no partial state on refusal,
    SecurityEvent persistence, the real purge SQL, audited reads, concurrent
    verification POST, and transaction rollback.

**Merge rehearsal.** A local trial merge into development main
(`sec-1/integration-trial`) also validates:
- Main's `20261103120000_add_participant_readiness_act` was applied **after**
  `20261130120000_add_security_events`, as the restricted user.
- No schema drift resulted.

## 11. Access restriction (verified 2026-12-01, read-only)

**Project configuration:**
- `ssoProtection.deploymentType = "all"`.
- No password protection, trusted IPs, or OPTIONS allowlist.
- No firewall configuration.

**Anonymous requests:** every anonymous GET, HEAD, and OPTIONS answered **302
to `vercel.com/sso-api`** before reaching the application. This covered:
- `monacado.com`, `www.monacado.com`, `monacado.vercel.app`, and the team and
  git-branch aliases;
- the six most recent immutable deployment URLs;
- `/sign-up`, `/verify-account-email`, and every `/api/auth/*` path;
- the internal scheduled route.

**Not tested:** POST was deliberately not sent.

**Standing exception:** one **Protection Bypass for Automation** secret
(scope `automation-bypass`, created 2026-09) lets any holder skip Vercel
Authentication. Confirm who holds it, or rotate or revoke it.

## 12. Reconciliation plan

1. **Release.** Release SEC-1 alone (§7), from `sec-1/auth-abuse-remediation`.
2. **Merge into local main.** Merge the release into local `main` with
   `--no-ff`. The rehearsal on `sec-1/integration-trial` merged cleanly with no
   conflicts.
3. **Merge governance.** Merge `sec-1/governance-d21` (the interim D21 Contract
   and register record).
4. **Deploy main later as usual.** When main is next deployed, its
   `20261103120000` migration applies after `20261130120000`. Prisma
   `migrate deploy` applies unapplied migrations regardless of name order
   (rehearsed). The two migrations are disjoint and additive, so no ordering
   constraint exists between them.
