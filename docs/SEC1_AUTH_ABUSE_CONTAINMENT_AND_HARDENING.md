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
| Network security policy (SEC-1B) | Deny detected VPN / proxy / Tor; fail closed on missing evidence. Version `SEC-1B-NS.v1`. **OFF** until an evidence source is operational and tested (§4). No country logic. |
| Email dispatch hold (SEC-1B) | `MONACADO_EMAIL_DISPATCH_MODE`: unset/`OPEN` sends; anything else holds every outbound email (scheduler and immediate send). Held deliveries stay durable and due (§13). |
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

Three separate authorities, never merged:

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
| `MONACADO_VERCEL_WAF_SOURCE_AVAILABLE`, `MONACADO_NETWORK_SECURITY_MODE` | absent | Leave unset until an evidence source is operational and tested (§4) |
| `MONACADO_EMAIL_DISPATCH_MODE` | absent (= OPEN) | Optional kill switch for all outbound email (§13) |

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
way around Vercel Authentication. It also removes the only remaining path by
which someone could reach sign-up or reset, and so generate unsolicited email,
while protection is on (§13).

The owner performs this in Vercel (Project → Settings → Deployment Protection →
Protection Bypass for Automation → Revoke). It was not changed here. Afterwards:
- confirm the next scheduled dispatcher invocations still answer 200;
- confirm anonymous requests still receive the 302.

If a future automated preview or end-to-end test needs access, mint a fresh
secret for it then, and record its holder.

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

**The incident ran until protection.** Since 2026-11-30 00:00 UTC, before
protection was enabled:
- 7 further accounts were created, about one every few hours, all unverified.
- 14 further emails were delivered.

The last account was created at 23:34:49 UTC, and protection was enabled at
23:54:22 UTC. No account and no session has been created since. There are 45
accounts in total.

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

**New safeguard.** `MONACADO_EMAIL_DISPATCH_MODE`:
- When set to anything but `OPEN`, the scheduled cycle and the immediate
  enqueue-then-send path claim nothing and send nothing.
- Deliveries stay PENDING and are sent when the hold is lifted.
- The cron answers `held: true`.

It is tested by unit tests (with a database that throws on any access) and by an
integration test (a sign-up under HOLD leaves its email PENDING and unsent; it
sends once the hold is lifted). It is not set in Production. Setting it there
is an environment change for the owner.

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

Three integration tests on development `main` fail identically on unmodified
`main`, with `InvalidPaymentAccountInputError` in the test helper
`seedEnabledPaymentAccount`, after the 1.46A-R participant-readiness revision.
They are not on the security branch and are not caused by SEC-1. They need
their own remediation phase on `main`, which should do one of two things:
- update the seeding helper to the revised payment-account rules; or
- correct the rule if the tests are right.

That phase must land before `main` is next released. SEC-1 does not change
them.

