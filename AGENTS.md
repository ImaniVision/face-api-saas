# Imani Vision — agent guidance

> This file is read automatically at the start of every agent session (Claude Code reads it through `CLAUDE.md`).
> It is the **guardrails**, not the task list. The task list is `IMANI_BUILD_PLAN.md`.
> If anything here conflicts with a request, **stop and ask the human** before proceeding.

---

## 1. What this project is (and is not)

**Imani Vision** is a **developer-facing face-*verification* API** — "Stripe, but for checking faces." A developer signs up, gets an API key, and calls an endpoint that answers *"is this the same person?"*

It is **currently a final-year university project** that we intend to scale into a startup after graduation. That framing drives every priority call:

- The deliverable is a **working, demonstrable, honestly-evaluated prototype** — not a production fintech vendor.
- Build for a **clean handoff to "future us"** — no throwaway hacks that a scaled version would rip out.
- **Face login is a DEMO of the API, not the product.** The product is the API.

**The long-term thesis (do NOT build all of this now — see §3):** privacy-preserving *continuous* verification for fintech, using cancelable biometrics so a database breach reveals nothing reversible.

---

## 2. Non-negotiable rules (the hard-won decisions)

These came out of a long design review. Violating them silently undoes real work. **Do not "improve" past them without asking.**

1. **1:1 verification only. NEVER 1:N search-to-login.**
   Identity is *claimed first* (email/username), then the face is verified against that *one* stored template. Never "present a face, search the DB for who it matches." False-accept probability compounds with every enrolled user; 1:N login becomes a breach at scale.

2. **ONE matching path, ONE threshold (τ), in ONE place.**
   Matching happens in the **Python ML service** (`app/`), not in the gateway. **Delete any cosine-similarity comparison done in TypeScript.** The gateway orchestrates; it must not do ML. A threshold duplicated across services is how the wrong people get let in.

3. **A biometric false-accept is unrecoverable — you cannot reset your face.**
   Treat the τ threshold and the auth path as the highest-stakes code in the repo. They must be tested (see §4). This is not polish; it is the core safety property.

4. **Consent is mandatory at enrollment.** No face embedding is created or stored without a logged, timestamped consent record. This is both a legal requirement and a product requirement.

5. **The ML service (`app/`) is private.** It must be reachable *only* by the gateway — never exposed to the internet. No public port mapping; gateway authenticates to it.

6. **Secrets never enter git.** All secrets come from environment variables / `.env` (git-ignored). If you find a hardcoded secret, treat it as an incident: move it to `.env`, and if it was ever committed, flag it for rotation.

7. **Don't gold-plate anything Imani Vision will replace.** In particular:
   - Do **not** optimize, cache, or build features on top of **raw/unprotected embedding storage** — cancelable-biometric templates (IronMask) will change how embeddings are stored.
   - Do **not** hardcode assumptions specific to the current embedding model (ArcFace). The model will be swapped (AdaFace) later; keep the service boundary clean so the swap is cheap.

---

## 3. Scope discipline — what to build now vs. defer

The one-page vision (`Imani_Vision_Summary.md`) describes a *funded startup's* roadmap. As a student project, most of it is **"future work" (write it up, don't build it)**. Build in this order and **do not skip ahead**:

**Build now (needed by BOTH the modest API and the future product — zero rework risk):**
consent-at-enrollment · data-deletion endpoint · rate limiting · real usage tracking · image validation · email verification · tests on the auth + τ path · one-threshold refactor.

**The project's intellectual centerpiece (build after the foundation, spike FIRST):**
**Cancelable biometrics** — IronMask transform → protected template → pgvector. This is what makes the project thesis-worthy. **It MUST begin with a throwaway spike** whose only goal is to answer: *does template protection preserve enough geometry for nearest-neighbor matching, and at what accuracy cost (equal-error-rate degradation)?* Report the number either way — a negative result is still a valid finding. Do not build storage on top of it until the spike answers this.

**One cheap differentiator (after the centerpiece):**
Risk engine — a rules layer that decides *when* to demand a face check (amount, new payee, new device). Pure application logic, no ML risk.

**DEFER — document as "future work," do NOT build unless a human explicitly assigns it:**
liveness / rPPG · Self-Blended-Images deepfake detection · the 5-dataset validation battery · Stripe billing · AdaFace swap · SOC 2 / pen-testing / enterprise sales / compliance certification.

> ⚠️ **rPPG caution if it ever is assigned:** it needs a multi-second video window (breaks the sub-300ms latency story — be explicit about which number covers what) and is documented to degrade on darker skin tones, which collides with the project's fairness goal on its core market. Prefer a licensed passive-liveness SDK or an active challenge over building rPPG from scratch.

---

## 4. Definition of done (applies to every task)

- **Auth and matching code is not "done" until it has tests.** Minimum: `ApiKeyAuthGuard` (valid / revoked / malformed key) and the face-match decision at, just-above, and just-below τ. No PR touching auth or matching merges without them.
- Every milestone produces (a) something demonstrable and (b) something the thesis can cite. If a change can't be shown or written up, question whether it belongs now.
- **Always keep a recorded fallback of the live demo path** so a demo-day failure can't sink the presentation.

---

## 5. Workflow rules

- **Work on feature branches; open a PR into `main`.** `main` is protected. Never commit directly to `main`.
- **Small, reviewable commits with clear messages.** Teammates who don't touch code still read the history to understand progress.
- Before starting a task, check `IMANI_BUILD_PLAN.md` for the current milestone and its checklist. Work top-down; don't jump milestones.
- If a task is ambiguous, or would violate §2, **ask before writing code.**
- Prefer boring, well-understood tech over clever solutions. This has to be maintainable by a small student team and legible to non-coders.
- Don't add dependencies without noting why in the PR.

## 6. Architecture (as-is)

- `app/` — **Python ML service.** Face detect → embed (ArcFace, 512-d) → match. Private. Owns τ. *(Future: AdaFace + IronMask.)*
- `api-gateway/` — **NestJS gateway.** Auth (email/password + face + OAuth), API-key CRUD, the public `verify-face` endpoint, rate limiting, orchestration. **No ML/matching logic here.**
- `portal/` — **Next.js frontend.** Marketing, pricing, docs, dashboard, API-key manager, live-test/demo widget.
- **Postgres + pgvector** — users, protected templates, API keys, consent records, usage.

## 7. Reference docs in this repo

- `IMANI_BUILD_PLAN.md` — the milestone checklist to execute against.
- `Imani_Vision_Summary.md` — the long-term vision (mostly *future work* — see §3).
- `documentation.md` — the honest gap list from the last code review.

## 8. Running locally

Secrets: copy `.env.example` → `.env` (root, used by Docker) and fill it in. `api-gateway/.env` and `portal/.env.local` hold the host-side values (`localhost` URLs instead of `db` / `ml`); `ML_SERVICE_API_KEY` must match across root and gateway.

| Who | Command (repo root) | What runs |
|-----|---------------------|-----------|
| Developers | `npm run dev:infra` | ML service + Postgres in Docker, bound to `127.0.0.1` only (`docker-compose.dev.yml`). Then `cd api-gateway && npm run start:dev` (port 3000) and `cd portal && npm run dev` (port 3001). |
| Everyone else / demo | `npm run stack` | Full stack in Docker; only the gateway (3000) is published. Then run the portal. |

Stop with `npm run dev:infra:down` / `npm run stack:down`. Never use `docker-compose.dev.yml` on a server.
