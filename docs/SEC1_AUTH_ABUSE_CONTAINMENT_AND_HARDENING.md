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

Confirmed abuse; no compromise established. **Reconciled totals (§16):**

| Fact | Count |
|---|---|
| Incident registrations (accounts created Nov 24 – protection) | **43** (41 unverified; 2 "verified" 17 s / 67 s after send, consistent with a mail scanner following a GET link) |
| Total Production accounts | **45** (2 pre-existing, presumed legitimate, + 43) |
| Successful password resets | **0** (43 challenges issued; none consumed) |
| Incident sessions | **0** (the only session ever created is from Nov 3) |
| Accounts created after protection | **0** |
| Emails queued for incident accounts | 87: 79 accepted, 8 rejected (4 addresses), 0 pending, 0 suppressed |
| Failed sign-ins (request logs) | 138 |

The operator account was untouched. Phase 1 (reported 23:20 UTC Nov 30) counted
42 accounts and 85 emails; the 43rd account and its 2 emails arrived at
23:34:49 UTC, before protection at 23:54:22 UTC. Pattern: sign-up → 3 sign-ins 5 s apart → reset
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
| Network security policy (SEC-1B) | Deny detected VPN / proxy / Tor; fail closed on missing evidence. Version `SEC-1B-NS.v1`. **OFF** until an evidence source is operational and tested (§4). No country logic. |
| Email dispatch hold (SEC-1B, fail closed per SEC-1C-6) | `MONACADO_EMAIL_DISPATCH_MODE`: email is sent **only** when it is exactly `OPEN`; unset or anything else holds every outbound email (scheduler and immediate send). Held deliveries stay durable and due (§13). |
| Purge audit atomicity (SEC-1C) | Each retention-purge batch commits in one transaction with its own PURGE audit row; an audit failure rolls the batch back (§17). |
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

## 4. Network security policy, market eligibility, and D20 (SEC-1B rulings)

Three separate authorities, never merged. **Precedence (owner ruling
SEC-1C-2):** the network security policy and market eligibility are mandatory
floors. A D20 per-action Risk Policy may add restrictions (VERIFY, REVIEW,
DENY) but may never turn a floor's DENY into anything else.

| Concern | Authority | Where | State |
|---|---|---|---|
| **Network security** — refuse detected anonymizers on authentication | SEC-1 security programme (ruling SEC-1B-3) | `src/server/security/network-security-policy.ts`, version `SEC-1B-NS.v1` | Implemented, **OFF** |
| **Commercial market eligibility** — which countries, participant types, shipping origins/destinations, currencies Monacado trades in | Contract §8.1, §28: versioned, database-backed Market Eligibility Policy | Commerce code, not the security release (branch `g1m/market-eligibility-policy`) | Designed and implemented locally; US-only recorded as data; not yet wired into checkout |
| **Per-action risk** — ALLOW / VERIFY / REVIEW / DENY by action (registration, checkout, activation, …) | Contract §8.3, open decision **D20** | Not implemented | Open |

**Network security policy.** It denies when, in order:
- the network is untrusted (`NETWORK_EVIDENCE_UNAVAILABLE`);
- anonymizer classification is unavailable (`ANONYMIZER_EVIDENCE_UNAVAILABLE`);
- a VPN, Tor exit, open proxy, or residential proxy is detected
  (`ANONYMIZER_DETECTED`).

It has one outcome, DENY, for one fact. It reads no country. The `abuse` list is
outside the ruling and is not denied. Wiring and recording:
- **Where it runs.** Before admission in sign-up, sign-in, and reset request,
  so a refused request spends no budget and touches no account.
- **What the caller sees.** A neutral 403 `REQUEST_NOT_PERMITTED`.
- **What is recorded.** The handler returns the specific reason beside the
  response (`securityReason`, never serialized). The SecurityEvent records it
  from a closed vocabulary; anything else is recorded as
  `NETWORK_EVIDENCE_UNAVAILABLE`.
- **What it never reads.** `x-forwarded-for`, `via`, `forwarded`, `x-real-ip`.
- **What it never touches.** Cron and internal operator routes (tested).

**Why it is OFF** (`MONACADO_NETWORK_SECURITY_MODE` unset). The ruling is: do not
enable a control until its evidence source is operational and tested. No source
is operational:
- Vercel's `x-vercel-waf-source` exists only on **Priority** projects (Beta,
  $200/month per project). The project is not Priority, and the ruling is not to
  buy it yet (§14).
- No independent provider is integrated.

Enabling ENFORCE today would refuse every request, including the operator's
sign-in. That is the correct fail-closed answer, and the reason the switch stays
off. A typo in the switch enforces (fails closed).

**Before enabling:**
1. Choose and integrate an evidence source (§14). With Priority, set
   `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE=true`. With another provider, add an
   adapter that fills the same observation fields, with its confidence and
   provenance (interim D21 c).
2. Test it against sanctioned real traffic: a known VPN and a clean network.
3. Decide operator access: the operator's own VPN will be refused at sign-in.
4. Then set `MONACADO_NETWORK_SECURITY_MODE=ENFORCE`.

**Superseded.** The SEC-1 draft `network-eligibility.ts` (`SEC-1-NE.draft-1`),
which compiled `US` into code, is removed. The vocabulary codes
`COUNTRY_EVIDENCE_MISSING` and `COUNTRY_NOT_ELIGIBLE` are removed with it. No
Production row can hold them, because the SecurityEvent table is not yet in
Production.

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

1. **Owner review.** The owner reviews the 43 incident accounts. Candidates have no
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
| `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE`, `MONACADO_NETWORK_SECURITY_MODE` | absent | Leave unset until an evidence source is operational and tested (§4) |
| `MONACADO_EMAIL_DISPATCH_MODE` | absent (= **HOLD** under this release) | **Deploying this release without it stops all outbound email**, including sign-up verification and receipts. Set exactly `OPEN` only when email should flow (§13). |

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
  the network security policy is implemented but OFF (§4).
- The checkout shipping allow-list still defaults to six countries
  (`DEFAULT_SHIPPING_COUNTRIES`), in Production and on main. This is a §8.1 gap
  for commerce, not for this release; it must close before any sale (§4).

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

**DNS (authorized, owner ruling SEC-1B-1).** The apex A record and the `www`
CNAME were deliberately removed for prelaunch isolation (zone SOA serial
1796083593, 2026-12-01T00:06:33Z). `monacado.com` and `www.monacado.com`
therefore do not resolve. The deployment is still protected independently of
DNS. To restore, at the DNS host for the `monacado.com` zone
(`ns1/ns2/ns3.systemdns.com`):

| Name | Type | Value |
|---|---|---|
| `monacado.com` (apex, `@`) | A | `76.76.21.21` |
| `www.monacado.com` | CNAME | `cname.vercel-dns.com` |

Restore only as part of a sanctioned launch step. Then confirm both names
resolve, that Vercel shows the domains as valid, and that anonymous requests
still receive the 302 to Vercel SSO while protection remains on.

**Protection Bypass for Automation (investigated, read-only; secret never
displayed).**

| Fact | Finding |
|---|---|
| Entry | One, scope `automation-bypass`, `isEnvVar: true` |
| Created | 2026-09-12 03:18:59 UTC, by the same Vercel account the operator's CLI uses (the team has 2 members) |
| Exposure | With `isEnvVar`, Vercel exposes it to deployments as the system variable `VERCEL_AUTOMATION_BYPASS_SECRET`. It is not a project environment variable. |
| Repository | No reference to `x-vercel-protection-bypass`, `x-vercel-set-bypass-cookie`, or `VERCEL_AUTOMATION_BYPASS_SECRET` on any local or remote branch. No `.github/workflows`. |
| Integrations | No installed integration configurations |
| Vercel Cron | **Does not use it.** Cron reaches functions under `deploymentType: "all"` natively and authenticates with `CRON_SECRET`. 200s were observed after protection was enabled. |
| Email dispatcher | Depends only on Vercel Cron plus `CRON_SECRET`, so it is **not** a dependency of the bypass |
| Internal routes | No invocation of any non-cron internal route (refund processor, tax recorder, operator dispatcher, tax classification, publication-worker status, purge) in the available log window |
| Limitation | Runtime logs do not record whether a request carried the bypass, and log retention bounds the window. An unknown holder cannot be ruled out from logs alone. |

**Disposition: revoke, do not rotate.** No dependency exists, so rotation would
only mint a new secret that nothing needs. Revocation removes the one standing
way around Vercel Authentication, and the only remaining path by which someone
could reach sign-up or reset, and so generate email, while protection is on.

**External dependency verification (SEC-1C, read-only):**

| Where a dependency could live | Finding |
|---|---|
| Repository, every branch | No reference |
| GitHub Actions | No workflows, no workflow runs, no repository / environment secrets or variables (environments `Production` and a stale `staging` hold none) |
| GitHub webhooks | None |
| GitHub deployments | Created only by `vercel[bot]` |
| Vercel integrations, log drains, team webhooks, deployment checks | None |
| Vercel Cron (dispatcher, purge) | Uses `CRON_SECRET`, passes protection natively |
| Traffic through protection | Since 23:54:22 UTC on Nov 30, Production function logs show **only** scheduled dispatcher calls. Auth routes and pages, which had traffic before, have none after. Anything presenting the bypass would reach the application and appear there. |
| Stripe / Postmark webhook endpoints | Neither webhook route has any logged traffic. A provider endpoint URL could embed the secret as `?x-vercel-protection-bypass=…`; that is only checkable in the Stripe and Postmark dashboards (owner pre-check below). |
| External monitors or third-party tools | Not discoverable from here; the empty post-protection logs show none is reaching the app |

**Controlled revocation runbook (owner executes; not performed):**
1. *Pre-check.* In the Stripe and Postmark dashboards, confirm no webhook
   endpoint URL contains `x-vercel-protection-bypass`. Confirm no monitor or
   tool you operate uses it.
2. *Baseline.* Note the latest dispatcher cron status (200) and that an
   anonymous request to the production URL returns 302 to Vercel SSO.
3. *Revoke.* Vercel → Project → Settings → Deployment Protection → Protection
   Bypass for Automation → Revoke. Do not generate a replacement.
4. *Post-check within 15 minutes.* The next scheduled dispatcher invocations
   answer 200 (`held: true` once this release is deployed). Anonymous requests
   still answer 302. The project's `protectionBypass` is empty.
5. *Rollback.* If something legitimate breaks, generate a new secret for that
   consumer only, and record its holder and purpose.

Effects: nothing in the repository reads it; deployments made after revocation
no longer receive `VERCEL_AUTOMATION_BYPASS_SECRET`.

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

## 13. Email dispatch — prelaunch risk (read-only Production check, 2026-12-01)

**Queue state (single read-only session):**
- 81 DELIVERED, 8 PERMANENTLY_FAILED.
- **0** PENDING, RETRY_PENDING, or IN_PROGRESS.
- The scheduled dispatcher therefore has nothing to send. It drains retries
  only; it never creates mail.

**The incident ran until protection.** The last incident account was created
at 23:34:49 UTC on Nov 30, after the Phase 1 report (23:20 UTC), and protection
was enabled at 23:54:22 UTC. Nothing has been created since. Authoritative
totals are in §16. *Correction:* the SEC-1B report described Nov 30's 7
accounts as additional to Phase 1; six of them were already in Phase 1's 42,
and only one is new.

**Producers are all request-driven:** sign-up and verification, reset request,
policy verification, and Stripe-webhook order, refund, and dispute notices.
All of them sit behind Vercel Authentication. Stripe webhooks to Production are
therefore also refused while protection is on, which is acceptable prelaunch.

**Residual paths and controls:**

| Path | Control |
|---|---|
| A holder of the automation bypass reaches sign-up or reset | Revoke the bypass (§11) |
| A retry of an incident delivery | None is pending. All 8 rejections are terminal. With this release, a rejection also suppresses the address. |
| Abuse resumes after launch | Admission, the reset hold, suppression, containment switches, and now the dispatch hold |

**New safeguard.** `MONACADO_EMAIL_DISPATCH_MODE`, **fail closed** (owner
ruling SEC-1C-6):
- Unless it is set to exactly `OPEN`, the scheduled cycle and the immediate
  enqueue-then-send path claim nothing and send nothing. Unset holds.
- Deliveries stay PENDING and are sent when the hold is lifted.
- The cron answers `held: true`.

It is tested by unit tests (with a database that throws on any access) and by an
integration test (a sign-up under HOLD leaves its email PENDING and unsent; it
sends once the hold is lifted). It is not set in Production, so **this release
holds all outbound email in Production until the owner sets it to `OPEN`**.

**Fail-closed default, confirmed (SEC-1D).** `readEmailDispatchMode` returns
`OPEN` only for the exact value `OPEN` (surrounding whitespace trimmed); unset,
empty, lower-case `open`, or any other value is `HOLD`. Pinned by
`test/sec1-email-dispatch-hold.test.ts`, including "an unconfigured deployment
sends nothing" against a database double that throws on any access.

**Requirement before setting `OPEN` (SEC-1D).** Opening the dispatcher sends
everything that accumulated while held, in one burst on the next cycles. Before
the owner sets `OPEN`:
1. **Inspect** the queue read-only: counts by status, purpose, and age, and the
   accounts the account-email deliveries concern (incident window or not). No
   address is printed.
2. **Disposition** every PENDING / RETRY_PENDING delivery explicitly:
   - *send* — a legitimate, still-useful message;
   - *withhold* — anything addressed to an incident-window account, anything
     whose link has already expired, and anything superseded by a newer
     message for the same subject.
3. **Withholding needs a governed act that does not exist yet.** There is no
   operator path to end a delivery without sending it. If anything must be
   withheld, first build a narrow operator act that moves a delivery to a
   terminal status with actor, reason, and time recorded in the same
   transaction (and test it); never edit rows by hand.
4. **Suppress first.** Suppress the 4 previously rejected destinations so the
   send-time suppression check refuses them.
5. **Then** set `OPEN`, and confirm the first cycles' counts match the
   disposition.

If the queue is empty at that point, steps 2–3 are moot; the inspection is
still required and recorded. That
is the intended prelaunch state. Tests opt in to `OPEN` explicitly
(`vitest.config.ts`); `.env.example` documents it.

## 14. IP-intelligence evidence source — comparison (no purchase)

| Option | Signals | Confidence and provenance | Integration | Cost (public) | Prelaunch fit |
|---|---|---|---|---|---|
| **Vercel Priority** (Traffic Sources) | tor, vpn, proxy, res-proxy, abuse as `x-vercel-waf-source`, plus an edge WAF condition | None stated | Already coded (attestation flag). Edge-level deny also possible. | $200/month per project (Beta) | Simplest, but Beta, opaque, no confidence, platform lock-in |
| **MaxMind GeoIP Anonymous Plus** (local MMDB) | VPN with provider name, public proxy, Tor exit, hosting, residential proxy | `anonymizer_confidence` (30/50/99), `network_last_seen` | Local lookup in the function: no per-request call; the IP never leaves Monacado. Needs a scheduled database refresh. Licence includes the Residential Proxy DB. | Not published; quote required | **Best fit** |
| **IPinfo** privacy detection (API or download) | VPN, proxy, Tor, relay, hosting; residential proxy in the "Max" tier | Provider attribution | API adds an external call to every auth request. A download avoids that. | API from $78/month annual for Max (IPinfo's own blog); download not published | Good. Cheapest known price; the API sends the IP to a new processor. |
| **Spur** Context API | Strongest residential-proxy attribution | Rich | API only | Not published | Over-scoped for prelaunch volume |
| **IPQualityScore** | Proxy, VPN, Tor, fraud score | Score | API | Not found | Score is not a deterministic signal; weaker fit |

**Recommendation: MaxMind GeoIP Anonymous Plus as a locally queried database.**
- **Determinism.** The lookup is a pure read of a versioned file, so the
  database release can be recorded as the classification version (interim
  D21 c).
- **Fail-closed safety.** There is no per-request provider dependency. An
  outage at the provider cannot turn ENFORCE into "refuse everyone"; only a
  missing or stale file does, and that can be monitored.
- **Privacy.** IP addresses are not sent to another processor, so no further
  disclosure change is needed beyond naming the source.
- **Evidence quality.** It supplies the confidence and provenance that D21 asks
  for and Vercel does not.

**Fallback:** the IPinfo Max downloadable database on the same terms. Obtain
quotes from both before deciding; neither price is verified here. Reconsider
Vercel Priority if edge-level blocking, before the function runs, becomes the
priority.

## 15. Out of scope: participant-readiness integration failures

Three integration tests in `test/participant-readiness.integration.test.ts`
fail identically on unmodified `main` (d830a41). They are not on the security
branch and are not caused by SEC-1.

**Root cause (reproduced on `main` in a temporary worktree, SEC-1C):** both
defects are in the test helper `seedEnabledPaymentAccount`, not in product
code.
1. The 1.46A-R revision made `now` a required input of
   `registerParticipantPaymentAccount`; the helper does not pass it, so input
   validation throws `InvalidPaymentAccountInputError` (path `now`). This
   causes two of the failures, and the first error in the third.
2. The helper derives the provider reference from
   `participantId.slice(-6)`. Test participant ids are zero-padded
   (`mon:mpart:PRA5000…0`), so every participant gets `acct_PRA000000`, and a
   second participant in the same test is refused with "That provider account
   is already linked to a participant".

**Remediation (for its own focused phase on `main`; not applied here):**
```diff
-  const providerAccountRef = `acct_${TAG}${participantId.slice(-6)}`;
-  await registerParticipantPaymentAccount({ participantId, provider: "STRIPE", providerAccountRef }, { db, ids });
+  const providerAccountRef = `acct_${participantId.slice("mon:mpart:".length)}`;
+  await registerParticipantPaymentAccount({ participantId, provider: "STRIPE", providerAccountRef, now: NOW }, { db, ids });
```
With exactly this change, all 14 tests in the file pass against the local
database. No product code changes. It must land before `main` is next
released.

## 16. Reconciled incident totals (read-only, aggregate-only, 2026-12-01)

One verified read-only session; counts only, no address, name, or hash.
Periods: **pre-incident** before 2026-11-24; **incident** 2026-11-24 to
protection (2026-11-30 23:54:22 UTC); **after protection** since then.

| | Pre-incident | Incident | After protection | Total |
|---|---|---|---|---|
| Accounts | 2 | 43 | **0** | 45 |
| — verified (self-service link) | 2 | 2 | 0 | 4 |
| — with sessions | 1 | 0 | 0 | 1 |
| — with entitlements | 1 (3 active) | 0 | 0 | 1 |
| Sessions created | 1 | 0 | 0 | 1 (never revoked) |
| Entitlement acts | 3 | 0 | 0 | 3 |
| Password-reset challenges | 0 | 43 (42 expired unused, 1 superseded) | 0 | 43 |
| **Successful password resets** | 0 | **0** | 0 | 0 |

**Pre-incident accounts (presumed legitimate):** the operator account (verified,
3 active entitlements, no sessions) and one further verified account with the
only session ever created (Nov 3).

**Incident accounts:** 43, on every day from Nov 24 (3, 10, 8, 7, 3, 5, 7). All
ACTIVE; 41 unverified; 2 verified via the emailed link 67 s and 17 s after
creation on Nov 25, consistent with link scanners on the old GET-consumes
behaviour that SEC-1 removes. Neither has a session, entitlement, or any
marketplace record.

**Outbound email:**

| | Verification | Password reset | Total |
|---|---|---|---|
| Accepted by provider — pre-incident | 2 | 0 | 2 |
| Accepted by provider — incident | 40 | 39 | 79 |
| Rejected (`DESTINATION_REJECTED`) — incident | 4 | 4 | 8 (4 distinct destinations) |
| Pending / retrying / in progress | 0 | 0 | **0** |
| Suppressed | — | — | **0** (Production code predates suppression-on-rejection) |
| **Total queued** | 46 | 43 | **89** |

All 87 incident messages relate to incident-window accounts. The surplus
verification message is the duplicate sign-up's resend; one reset challenge was
superseded.

**Reconciliation with Phase 1 (report at 23:20 UTC Nov 30):** Phase 1 counted
42 incident accounts and 85 messages (77 accepted, 8 rejected). One further
account at 23:34:49 UTC added 1 account and 2 accepted messages (verification
and reset): 42 + 1 = 43 accounts; 85 + 2 = 87 incident messages; 77 + 2 = 79
accepted; 8 rejected unchanged. Phase 1's 138 failed sign-ins came from request
logs; there is no durable store of failed sign-ins in Production to recount.

**Live links:** no reset link is usable. Two incident verification links are
unexpired; Production cannot be reached anonymously, and they lapse on their
own.

**Suppression backfill (post-deploy, owner decision):** the 4 rejected
destinations can be suppressed from the delivery records' destination digests
with the operator suppression tooling once this release is deployed.

## 17. Audit durability (SEC-1C)

**Mandatory durable evidence** — must commit in the same transaction as the act,
or the act must not happen:

| Act | Evidence | Atomic with the act? |
|---|---|---|
| Successful password reset | `AccountPasswordResetChallenge` → CONSUMED with `consumedAt` and `accountId`; password change; every session revoked with the same `revokedAt` | **Yes** — one transaction, conditional on PENDING. Never deleted by any code path. |
| Email verification | Challenge → CONSUMED; account `emailVerifiedAt` / `emailVerifiedVia` | **Yes** |
| Privilege change (grant / revoke / first bootstrap) | `AccountEntitlementAct` (actor, basis, time) + entitlement state | **Yes** — `writeChange` writes both in one transaction. Nothing outside the governance service writes entitlements except the test fixture and the disposable-local `db-check` (both guarded). |
| Policy governance (commercial, marketplace, risk, market eligibility) | Immutable version row; `recordedBy`, `activatedBy`/`activatedAt`, and the incumbent's `retiredAt` (and `retiredBy` where the model has it) | **Yes** — authority checked before the transaction; provenance written inside it |
| Outbound email outcome | Delivery row status, failure code and class | **Yes** |
| Security-event read | `SecurityEventAudit` READ | **Yes** — written before the read; a failed write aborts the read |
| Security-event purge | `SecurityEventAudit` PURGE | **Was not; corrected.** Deletes committed before the single audit row, so a failure between them left deletions unaudited. Each batch now commits with its own audit row; an audit failure rolls the batch back (integration-tested). |

**Best-effort operational telemetry** — may be lost without loss of
accountability, and never gates an act: `SecurityEvent` rows (recorded after
the response), Redis admission counters (ephemeral, ≤ 1 h), and function logs.

**Noted, not corrected (outside SEC-1; for the relevant phase):**
- `MarketplacePolicyVersionRow` has no `retiredByAccountId`. The retiring actor
  equals the successor's `activatedByAccountId` at the same instant, so it is
  recoverable, but not stated.
- `activateMarketplacePolicyVersion` relies on its only caller (the bootstrap)
  for the `marketplace-policy:govern` check, unlike the risk, commercial, and
  market-eligibility services, which check inside the service.
- Suppression after a rejection runs after the delivery outcome is durable. If
  it fails, the rejection is still recorded and the suppression can be
  re-derived from it.

## 18. Local IP-intelligence database — operational requirements (no selection)

Documented for MaxMind GeoIP Anonymous Plus ([fields](https://dev.maxmind.com/geoip/docs/databases/anonymous-plus/),
[updating](https://dev.maxmind.com/geoip/updating-databases/)); the same
questions apply to any local database.

| Requirement | Fact | Implication for Monacado |
|---|---|---|
| Size | MMDB 348–471 MB unpacked (May–Aug 2026), varying by release | Too large to load per cold start from remote storage. Must be on local disk of the function or a dedicated lookup service. Memory budget must cover it if read fully into a buffer. |
| Distribution | Authenticated download (account ID + licence key, Basic auth) or `geoipupdate`; redirects to MaxMind's storage; rate-limited (429) | The licence key is a new secret, held only by the refresh job, never by request-serving code |
| Release cadence | No fixed schedule published; MaxMind recommends checking several times a day (HEAD checks do not count against limits) | A scheduled refresh (e.g. every 6 h) with HEAD-then-GET |
| Coverage | VPN (a subset of providers, with provider name), public proxy, Tor exit, hosting, residential proxy; IPv4 and IPv6 | VPN ranges not registered to the provider may appear only as hosting. Residential proxy is included with this licence. |
| Confidence | `anonymizer_confidence` 1–99; currently only 30, 50, 99 | The network security policy needs a stated threshold (e.g. deny at ≥ 50) recorded in its version |
| Recency | `network_last_seen` per network | A stated maximum sighting age for treating a flag as current |
| Provenance | MMDB metadata carries the build epoch | Record the database edition and build epoch as `classificationSource` on each security event (interim D21 c) |

**Staleness behaviour (proposed, fail closed):** if the loaded database is older
than a stated maximum (e.g. 72 h), or missing, or unreadable, classification is
`ANONYMIZER_EVIDENCE_UNAVAILABLE`. Under ENFORCE that refuses. Staleness must be
alerted on before it reaches the limit, because it would refuse every sign-in,
including the operator's.

**Deployment options on Vercel:**
1. *Bundled into the deployment by a scheduled rebuild.* Simplest lookup (local
   file); every refresh is a full Production deployment, about 0.5 GB larger,
   and the licence key must be in the build environment.
2. *A small dedicated lookup service* holding the file and answering
   classification only, called from the auth routes. Refresh is independent of
   deploys, but it adds a network hop and a dependency that fails closed.
3. *Remote object storage fetched at cold start.* Not recommended at this size.

**Open before any choice:** licence terms on update obligations and use, price,
and whether the smaller Anonymous IP edition plus the Residential Proxy
database are sufficient. A trial with sanctioned real traffic must precede
enabling ENFORCE (§4).

## 19. Prelaunch security backlog

| # | Item | Requirement | Status |
|---|---|---|---|
| PSB-1 | **Bot challenge — Cloudflare Turnstile evaluation and implementation** | See below | **Open.** Not started; no vendor dependency introduced. `MONACADO_AUTH_CHALLENGE_MODE` still accepts only `OFF`. |
| PSB-2 | IP-intelligence evidence source for the network security policy | §14, §18; D21 vendor selection | Open; no purchase (SEC-1C-4) |
| PSB-3 | Governed operator act to withhold a queued delivery | §13, "Requirement before setting OPEN" | Open; needed only if the queue must be withheld |
| PSB-4 | Incident account quarantine | §6 | Open; owner decision |
| PSB-5 | Suppression backfill for the 4 rejected destinations | §16 | Open; after deployment |

**PSB-1 — Turnstile requirements.**
- **Server-side validation is mandatory.** A protected route accepts a request
  only after its own server calls Turnstile's verification endpoint with the
  secret key and receives success. A client-side widget result alone is never
  trusted.
- **Protected routes:** sign-up and password-reset request at minimum; sign-in
  after repeated failures from a network; any future unauthenticated route that
  causes email to be sent.
- **Validation checks:** success; hostname equals the configured app origin;
  the expected action per route; token age within Turnstile's validity; each
  token used once (Turnstile's own single-use answer is authoritative).
- **Fail closed** when the verification call fails, times out, or is
  misconfigured: refuse with the neutral answer and record the specific reason
  in the security event. Never fall through to unchallenged. This matches the
  existing seam, which already refuses any mode other than `OFF`.
- **Order:** after the network security policy and before admission budgets are
  charged, so a failed challenge spends no budget.
- **Secrets:** the secret key is a new Production secret, server-only, separate
  from every other credential.
- **Privacy and governance before activation:** Cloudflare processes IP
  addresses and browser signals for the challenge; `/privacy/security` and the
  interim D21 record must be updated, and the vendor approved, before the
  switch is turned on. CSP must allow only Turnstile's script and frame origins.
- **Evaluation first:** accessibility (non-interactive and managed modes),
  failure rates for legitimate users, latency, cost, and a test plan against
  sanctioned traffic. No production dependency (package, script, or secret) is
  added until the evaluation is accepted.

