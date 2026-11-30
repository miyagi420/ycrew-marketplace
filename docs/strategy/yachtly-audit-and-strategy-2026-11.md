# Yachtly — Repository Audit, Product Strategy & Architecture Plan

**Date:** 2026-11-30 · **Branch audited:** `docs/google-setup-deploy` @ `4a7e4b4` · **Status:** Proposal, waiting for founder approval. No code has been changed.

**Labels used throughout**

| Tag | Meaning |
|---|---|
| **[FACT]** | Verified in the repository or by running a command |
| **[REC]** | Recommended decision |
| **[ASSUME]** | Assumption that still needs checking |
| **[FOUNDER]** | Needs a founder decision |
| **[LEGAL]** | Needs a qualified lawyer to confirm |

---

## 0. Summary in one page

**What exists [FACT].** Yachtly is an **Expo (React Native + Expo Router, SDK 56) app for iOS, Android and web on Supabase** (Postgres + RLS, Auth, Realtime, Storage, two Edge Functions). It is **not** a Next.js app. The older Next.js/Prisma prototype is kept only as design reference in `reference/legacy-next/` and `prisma/schema.prisma`. The project has 33 commits. A working vertical slice covers sign-up → crew profile → owner creates org and posts a job → deterministic match score → crew applies → owner moves the application through a pipeline → 1:1 realtime chat → map of jobs and crew. Typecheck passes, 8 of 8 unit tests pass, and CI runs typecheck, tests, web build and Playwright E2E. The web build is deployed to Vercel, and a signed Android App Bundle (`build/yachtly-1.0.0-2.aab`) has been built for Play Store submission.

**The three problems that matter most:**

1. **Critical authorization holes (P0).** Any user can make themselves `ADMIN` or `OWNER`. Crew can mark their own certificates and ID as "verified". A public Edge Function returns the whole crew database to any caller. Any user can message any other user. These must be fixed **before any real user or store submission** (§14.1).
2. **Product drift.** Onboarding, tabs and screens come from a *recreational sailing crew-swap* app, not professional superyacht recruitment. Examples: interests such as "Learn Sailing" and "Miles Building"; lifestyle options such as "Non-nudist" and "Non-spiritual"; a gender field that defaults to "Male"; "Bookings" and "Trips" tabs; a fake "Yachtly Escrow $300" payment receipt. This hurts positioning and creates GDPR and discrimination exposure.
3. **The business model in `docs/PRD.md` charges crew** (Crew Pro €9.99/mo, Elite €29.99/mo). This conflicts with the MLC 2006 principle that seafarers must not pay for recruitment or placement. It has to come out of the plan until a lawyer has reviewed it (§6).

**Core recommendations [REC]:**

- **Keep Expo + Supabase.** Do not rewrite to Next.js. The stack is sound, it matches mobile-first crew, and it already works. Add static or SEO web rendering for public job pages later (§9).
- **Run Phase 0 (secure and refocus) before anything else.** Fix the P0 security issues, remove template leftovers and crew-paid tiers, fix the repository hygiene, and pause the Play Store submission until this is done.
- **Position Yachtly as a professional crew network for 24 m+ yachts**, starting from one Mediterranean hiring hub. Employers pay, crew are always free. Yachtly should be self-service software, **not** a placement agency (this is the lowest-risk MLC posture).
- **Sell employer subscriptions on the web through Stripe Billing.** The mobile apps carry no purchase flow. App-store acceptance of this approach is **not guaranteed** (§6.6). Keep RevenueCat only as a fallback for IAP parity.
- **Use consent-based contact.** Employers see a crew profile at the level of detail the crew member allows. Contact details unlock only when the crew member applies or accepts an invitation.

---

## 1. Repository audit

### 1.1 Current architecture [FACT]

```
Expo app (src/app, Expo Router)  ──supabase-js (anon key + user JWT)──►  Supabase
  iOS / Android (EAS)                                                     ├─ Postgres + RLS (5 migrations, 19 tables)
  Web (expo export → dist/ → Vercel SPA)                                  ├─ Auth (email/password)
                                                                          ├─ Realtime (messages, locations)
                                                                          ├─ Storage (private bucket `id-docs`)
                                                                          └─ Edge Functions: match-crew-to-job, account (export/delete)
```

- There is no API server. Business logic is split between the client, RLS policies, one RPC (`create_owner_org`) and two Edge Functions.
- The cloud Supabase project is `evkkaxqshyrfguhjqfpc` (referenced in `eas.json` and `.mcp.json`). **[ASSUME]** The migrations have been pushed there and the live web app uses them. This could not be checked because the Supabase MCP connector needs authorization.

### 1.2 Technologies and dependencies [FACT]

| Area | In use | Notes |
|---|---|---|
| Client | Expo ~56, React 19.2, React Native 0.85, Expo Router 56, react-native-web 0.21, React Compiler on | Current. Do not upgrade during stabilisation. |
| Styling | NativeWind 4 + Tailwind 3.4, Moti/Reanimated | Ad-hoc colours (`#162B3A`, `#FFFDF8`) mixed with Tailwind classes. No token system. |
| Language | TypeScript 6, `strict: true` | Edge Functions, tests and e2e are excluded from `tsc`. |
| i18n | i18next, EN/ES/FR/IT | Good foundation. |
| Backend | Supabase (Postgres, `vector` extension enabled but unused) | |
| Maps | Google Maps JS (web) with an offline fallback | Key placeholder in `eas.json`. |
| Payments | **None implemented.** README says "RevenueCat scaffolded", but there is no SDK. `payment_preferences` stores a Stripe/PayPal choice only. | |
| Tests | `node --test` (8 matching tests), Playwright (1 E2E), and 11 RLS assertions inside `scripts/seed.mjs` | No pgTAP or dedicated RLS test suite. |
| CI | GitHub Actions on PRs and pushes to `develop`/`main` | No lint step. |
| Deploy | Vercel (web, SPA rewrite), EAS (Android/iOS) | |

### 1.3 Existing functionality [FACT]

| Feature | State |
|---|---|
| Email/password sign-up and sign-in, CREW or OWNER role | Works. Role is chosen by the client (see security). |
| Crew profile: role, experience months, homeport, languages (CSV), boat types, rates, availability, cert *type* strings | Works. Thin: no sea-service history, no cert dates or issuer in the UI, no CV upload (`cv_url`/`photo_url` columns are never written). |
| Owner org creation (RPC), vessels CRUD ("My Boats") | Works. |
| Post job (title, role, start date, rates, location) as draft or open | Works. Few fields, no requirements UI beyond a cert list, no expiry. |
| Crew job board with a map/list toggle and one-tap apply | Works. **No search or filters.** Sorted by match score. |
| Deterministic match score with reasons (shared scorer + Edge Function + client fallback) | Works, with tests. |
| Applicant pipeline APPLIED → SHORTLISTED → INTERVIEW → OFFER → ACCEPTED / REJECTED | Works (owner side). |
| My Applications (crew) | Works. |
| 1:1 realtime chat (`chat/[id]`) | Works. **There is no inbox:** `messages.tsx` is a static empty state. |
| ID verification upload to the private `id-docs` bucket | Upload works. There is no reviewer side. |
| Contact Us (`support_messages`) | Works (write only, no admin view). |
| GDPR export and delete (Edge Function `account`), public `/delete-account` page | Partial (see §14). |
| Privacy and terms pages | Present (content not reviewed by a lawyer). |
| Location sharing with ~11 km grid fuzzing | Fuzzing is done **in the client only**. |
| Per-role theming, onboarding carousel | Present. |

### 1.4 Missing functionality (against the vision)

- **Profile and CV:** CV PDF upload and download, structured sea-service history, qualification metadata (issuer, dates, expiry, document, verification state), language proficiency, references, visibility controls, photo upload, a standard Yachtly CV.
- **Jobs:** department, vessel size and type, rotation, required languages, deadline, statuses PAUSED and EXPIRED, job search and filters, saved jobs.
- **Employer:** team members and invitations, member permissions, crew search, shortlists, saved searches, invitations to apply, a multi-job pipeline view.
- **Messaging:** inbox and thread list, conversation context (which job), block and report, notifications.
- **Notifications:** no email or push at all.
- **Admin:** **nothing.** There is no admin UI and no admin role logic. `ADMIN` exists only as an enum value.
- **Billing:** nothing.
- **Verification workflow:** there is no review queue or status model. `verified` is a boolean that the user can write.
- **Observability:** no error monitoring, product analytics or structured logging.

### 1.5 Repository hygiene and technical debt [FACT]

| Item | Impact |
|---|---|
| `CLAUDE.md` still says "Next.js + Prisma marketplace". | Misleads every agent session. Fix in Phase 0. |
| `prisma/schema.prisma` and `reference/legacy-next/` are not used. | Two competing "sources of truth" for the data model. Archive them or label them clearly. |
| There is **no `main` branch** locally or on `origin`. `develop` is 21 commits behind HEAD, and this branch has **12 unpushed commits**. | Production lineage is unclear. CI on `main` never runs. Work can be lost. |
| The Edge Function `match-crew-to-job` reads **every** crew profile per request and makes one vessel query per job (N+1). | Fine for a demo, breaks at scale, and is also a data-leak vector. |
| Application status values are written as strings with `as never` casts in the UI. | No server-side state machine. |
| Large type sizes (`text-4xl` body copy) and copy taken from a template. | Feels like a prototype, not a premium product. |
| `eas.json` commits the anon key. | **Acceptable.** Anon keys are public by design, provided RLS is correct (it currently is not). |
| `.env`, `.env.production`, `build/`, `dist/` and `supabase/.temp` are git-ignored. | Good. No secrets were found in tracked files. |

---

## 2. Product vision and positioning

**[REC] Positioning statement:** *Yachtly is the professional network and hiring workspace for yacht crew: structured, verifiable crew profiles that crew control, and a fast, private hiring pipeline for captains, management companies and agencies.*

**What makes it different (the "why switch"):**

1. **A structured profile instead of a PDF.** Sea service, qualifications with expiry dates, and verification states that mean something specific ("STCW Basic Safety — certificate sighted by Yachtly, expires 2028-04").
2. **Crew-controlled privacy.** Crew choose a visibility level, can mask vessel names, and keep contact details hidden until they opt in. This answers a common crew complaint that CVs circulate uncontrolled. **[ASSUME — the research agents are checking this]**
3. **A hiring workspace, not a notice board.** Pipeline, shortlists and team collaboration across yachts. This is what captains and management companies would pay for.
4. **Mobile-first for crew** (crew are on board and on phones), with **a desktop-grade employer console**.

**What Yachtly should *not* be [REC]:** a recreational crew-swap app (shared-expense sailing, "learn to sail"), a placement agency charging fees, or an escrow or payments intermediary between owners and crew.

---

## 3. Target users and user journeys

| Segment | Job to be done | Pays? |
|---|---|---|
| **Crew** (deck, engineering, interior, galley, officers) | Be found for the right next job, apply fast, keep documents current, control who sees what | Never for access to employment [REC] |
| **Captain hiring directly** | Fill a rotation or seasonal slot quickly with vetted candidates; coordinate with the HoD | Yes (core payer) |
| **Private owner** | Hire a captain or a small crew; low frequency | Light plan or per-job |
| **Yacht and crew management company** | Hire across a fleet; multiple users; reporting | Yes (highest value) |
| **Recruitment agency** (licensed RPS) | Source candidates; manage clients and shortlists | Yes (agency plan) — see [FOUNDER] Q3 |
| **Platform admin** | Verify, moderate, support, run billing | Internal |

**Main journeys (MVP):**

- **Crew:** sign up → pick department and position → add sea service and qualifications (or upload a CV) → set availability and visibility → browse and filter jobs → apply → chat in the application thread → track status.
- **Captain:** sign up → create org (type) → add vessel → post job from a template → receive applicants → shortlist → message → mark hired or close.
- **Management company (Phase 2):** invite team → assign vessels → search the crew database (paid) → invite crew to apply → collaborate on the shortlist → report.

---

## 4. Competitor analysis

All sources were accessed 2026-11-30. Several sites block automated fetching, so figures marked *(snippet)* come from search excerpts and should be checked by hand. Member and database counts are self-reported by each company and are not verified.

### 4.1 Landscape

| Player | Type | Who pays | Public pricing | Strengths | Weaknesses |
|---|---|---|---|---|---|
| [Yotspot](https://www.yotspot.com/about-us.html) | Largest yacht job board and CV database (Antibes, since ~2009) | Employers (freemium) | Yacht Account "from £995" *(snippet)*; shore-based £625–£2,495 *(snippet)* | Brand, size, AI features | Opaque pricing; its FAQ says it **retired its recruitment service and the MLC certification tied to it**, which is a useful precedent for a self-service positioning |
| [YaCrew](https://yacrew.com/recruiters) | Job board plus CV credits | Employers | Free posts; 10/20/50 CV credits €22/€35/€70; **€585/yr unlimited** | Cheapest transparent self-serve | Pay-per-CV-download; no verification; inconsistent database claims |
| [Bluewater ONE Account](https://www.bluewateryachting.com/crew-placement/faq) | Agency plus yacht self-search subscription | Employers | Placement **85% of one month's salary**, 45% for ONE Account yachts (Jul 2024 PDF) | ~300 yachts subscribed; walk-in offices in Antibes and Palma | Agency cost; matching relies on agents |
| Meridian / Crew4Yachts | Hiring platform plus crew extras | Employers (trial) **and crew (paid extras)** | Not public | Video intros, document vault | Crew-paid extras conflict with the MLC spirit; low visibility |
| Agencies: [YPI Crew](https://www.ypicrew.com/maritime-labour-convention-mlc-2006), [Northrop & Johnson](https://northropandjohnson.com/crew-placement/mlc-2006-compliant-crew-recruitment-agency), The Crew Network (Fraser), Viking, Quay Crew, Wilsonhalligan | MLC-compliant recruitment and placement services | Employers | Industry norm **75–100% of one month's salary** permanent ([YachtBuyer, Aug 2024](https://www.yachtbuyer.com/en-gb/advice/yacht-crew-recruitment-agencies)) | Trust, vetting, relationships, MLC certification | Expensive for small yachts; ghosting complaints |
| New apps: YOTCH (May 2026, AI profiles, swipe), Crewdar ("MLC compliant platform"), Cotton Crew HIRE (dormant since 2019), MOOR, Dockendo | Mobile-first entrants | Mostly undisclosed | — | Mobile, AI-built profiles | No visible traction yet |
| Verification layers: SuperYacht References (free to crew), [CrewPass](https://www.superyachtnews.com/operations/quay-crew-to-include-crew-criminal-background-check) (~£199 per check) | Background checks and references | Mixed | as stated | Fill the trust gap | Separate from hiring; CrewPass has cost complaints |
| Facebook groups (Antibes, Palma …) | Informal | Free | — | Fast, local, daywork | No structure, privacy or verification |

**Recreational crew-matching apps (what the current onboarding resembles).** [ycabin](https://ycabin.com/) is **recreational cost-sharing** ("volunteer crew", trips, cabins). It is the "functional peer" named in `docs/PRD.md`, which explains the product drift. [Find a Crew](https://www.findacrew.com/pricing) charges crew and boats the same premium (AUD 75 / 30 days). Crewseekers is crew-paid (from £75 / 6 months, *snippet*). **All of them monetize crew or split costs. None is an employer-paid professional recruitment model.** [FACT from sources]

### 4.2 Market signals

- **Fleet:** 6,174 yachts of 30 m+ in operation (Aug 2025, SuperYacht Times/MYS report *(snippet)*); 6,239 (SuperyachtNews, Jul 2026). The 24–30 m band adds "just under 4,000" *(snippet, undated)*, so the **24 m+ fleet is roughly 10,000 (uncertain)**. Sub-40 m is 63% of the 30 m+ fleet.
- **Crew:** an industry estimate of about 70,000 superyacht crew *(snippet)*. About 5 crew on a 30 m yacht, about 15 at 60 m ([YachtBuyer, Oct 2026](https://yachtbuyer.com/en-gb/advice/do-i-need-crew-for-my-yacht)).
- **Churn = recurring demand:** junior crew annual turnover **37%** (up to 48% on 100 m+), and about 72% of junior crew last under 18 months (Quay Crew captain survey, [Sep 2025](https://quaygroup.com/blog/how-can-yachts-improve-junior-crew-retention/)).
- **Seasonality:** Mediterranean pre-season hiring runs Mar–May (Antibes, Palma). Fort Lauderdale peaks Oct–Dec around FLIBS. Weak months are Nov–Feb in Antibes (agency blogs, approximate).
- **Pain points:**
  - Falsified CVs and certificates ([SuperyachtNews 2022](https://www.superyachtnews.com/crew/growing-concern-over-number-of-falsified-cvs), [2024](https://www.superyachtnews.com/operations/surge-in-unqualified-crew-with-fake-or-purchased-licences)).
  - Agency cost.
  - Ghosting on both sides.
  - Crew already carry heavy training costs (71% pay upfront *(snippet)*), which supports keeping crew free.

### 4.3 Where Yachtly can win [REC]

1. **Beachhead:** professional yachts of **about 24–50 m**, with the captain as buyer. They hire often, have no HR or management company, find agency fees painful, and already self-serve on boards and Facebook. 60 m+ yachts are the agencies' stronghold, so treat them as later expansion.
2. **Verified, structured credentials** (STCW, ENG1 expiry, CoC) instead of CV downloads. This answers the documented fraud problem. Badge wording must follow §6.7 rule 7.
3. **Free for crew, always.** This aligns with MLC and contrasts with crew-paid extras.
4. **Privacy-first profiles** (a confidential mode hidden from the current employer, masked vessel names, no age or photo by default).
5. **Availability-driven, mobile-first** ("available now in Palma") plus **responsiveness metrics** to fight ghosting.
6. **Optional wedge:** daywork and temp hiring in Antibes and Palma during Mar–May, which Facebook groups serve badly today.

---

## 5. Recommended business model

**[REC] Employer-paid SaaS. Crew are free for everything related to finding work.**

| Lever | Free employer | Paid employer (single yacht / captain) | Fleet / management | Agency |
|---|---|---|---|---|
| Active job listings | 1 | several | many | many |
| Receive applications, pipeline | ✔ | ✔ | ✔ | ✔ |
| **Search the crew database** (beyond applicants) | ✖ | ✔ | ✔ | ✔ |
| **Invitations to apply per month** (the main metered value) | 0 | limited | higher | higher |
| Seats (team members) | 1 | 2–3 | many | many |
| Vessels | 1 | 1 | many | client-labelled jobs |
| Saved searches and alerts, shortlists | ✖ | ✔ | ✔ | ✔ |
| Analytics, branding, priority support | ✖ | basic | ✔ | ✔ |

- **Why "search + invitations" is the paywall:** applicants arrive for free (good for liquidity). Proactive sourcing is what saves employers time, and it is the scarce, high-intent action. Metering invitations also limits spam to crew.
- **Optional per-job "boost" or single-job pass** for occasional owners who will not subscribe. **[ASSUME]** Validate with interviews.
- **Prices:** see §13.3. No final prices are proposed until interviews and competitor benchmarks are done.
- **Crew-side optional paid features** (for example a designer CV or document wallet): **not in scope** until a lawyer confirms they are not recruitment-related fees **[LEGAL]**.
- **Remove from the PRD [REC]:** Crew Pro and Crew Elite tiers.

---

## 6. Maritime regulatory and compliance risk assessment

*This section is risk research, not legal advice. Sources were accessed on 2026-11-30. [P] = primary text read; [S] = secondary source or search snippet, to verify.*

### 6.1 Does MLC 2006 Regulation 1.4 catch Yachtly?

- **Definition:** a "seafarer recruitment and placement service" (RPS) is an organisation "engaged in recruiting seafarers on behalf of shipowners or placing seafarers with shipowners" (Art. II(1)(h)) ([ILO FAQ C1.4.b](https://faqmlc.ilo.org/en/knowledgebase-category/c14/c14b/) [P]).
- **Who must be licensed or regulated:** private services whose **"primary purpose is the recruitment and placement of seafarers"**, or which place "a significant number" of seafarers. In case of doubt, the national authority decides (Std A1.4.2) [P].
- **Fees:** no fee or charge for recruitment, placement or providing employment may be borne **"directly or indirectly, in whole or in part"** by the seafarer. The only exceptions are the medical certificate, the seafarer's book and a passport (A1.4.5(b); [ILO FAQ C1.4.g](https://faqmlc.ilo.org/en/knowledgebase-category/c14/c14g) [P]).
- **RPS duties if in scope:**
  - Keep a register of seafarers placed.
  - Verify qualifications.
  - Run a complaints procedure.
  - Hold insurance or a compensation scheme for seafarers' losses.
  - No blacklisting (A1.4.5).
- **Online platforms:** the ILO FAQ has **no entry on online job boards**. The closest is C1.4.n: an association that posts job openings is not automatically an RPS, and the question is left to national law ([ILO FAQ C1.4.n](https://faqmlc.ilo.org/en/knowledgebase-category/c14/c14n/) [P]).
- **Useful UK precedent:** in *Equity v Talent Systems Europe (Spotlight)* [2025] EWHC 2254 (KB), an online directory that "simply hosts" profiles and makes no recommendations was held **not** to be an employment agency. Search was "a more sophisticated search function" ([judgment](https://caselaw.nationalarchives.gov.uk/ewhc/kb/2025/2254) [P]). This is UK domestic agency law, not MLC, but it shows the line courts draw.
- **Industry precedent:** Yotspot says it retired its recruitment service and the MLC certification tied to it, and now operates as a self-service platform (see §4).

### 6.2 Which yachts are covered?

- The MLC applies to ships "ordinarily engaged in commercial activities". **Private, non-commercial yachts are generally outside it; charter and commercial yachts are inside it** ([ILO FAQ B13](https://faqmlc.ilo.org/en/knowledgebase-category/b/b13/) [P]). Each flag state interprets this.
- **24 m is a yacht-code threshold (REG Yacht Code), not an MLC one.** Certification under the MLC is mandatory at 500 GT and over on international voyages [S].
- **Flag and state notes:**
  - **UK:** no mandatory RPS licensing; a voluntary MCA certification scheme; UK shipowners must evidence that the RPS they used is compliant. The UK definition excludes services "limited exclusively to the provision of information" ([MGN 475 Amendment 2](https://www.gov.uk/government/publications/mgn-475-m-amendment-2-mlc-2006-recruitment-and-placement/mgn-475-m-amendment-2-maritime-labour-convention-2006-recruitment-and-placement) [P]).
  - **France:** any yacht crew agency operating in France must register on the SPRPGM register, which has been read broadly ([mer.gouv.fr](https://mer.gouv.fr/services-prives-de-recrutement-et-de-placement-de-gens-de-mer) [P]).
  - **Marshall Islands, Malta, Bahamas:** each has its own notices; non-commercial yachts are generally excluded [S].
- **Spain (if incorporated there):** under Ley 3/2023 de Empleo, labour intermediation is reserved to public services and registered *agencias de colocación*, filed by a *declaración responsable*, and must be **free to workers** (arts. 41–43). Article 3(c) reportedly excludes purely automated activity from "intermediation" — **wording not verified** ([BOE](https://www.boe.es/buscar/act.php?id=BOE-A-2023-5365) [P, partial]).

### 6.3 What raises or lowers RPS risk (the main design constraint)

| Raises risk (avoid in MVP) | Keeps Yachtly a job board or software tool |
|---|---|
| Yachtly staff or AI shortlisting and **recommending** candidates to a specific employer | Employers run their own searches and filters |
| Concierge or "assisted hiring" | Flat subscriptions for tools, **not tied to hires** |
| Sending CVs to employers on a candidate's behalf | Crew control visibility and choose what to apply to |
| Success or placement fees, hire guarantees | No human intermediation in matching |
| Handling contracts, wages, travel or escrow | Yachtly is never a party to employment |
| Marketing as a "crew agency" or "placement" service | Clear "not a recruitment agency" terms of service |
| Verifying documents *for the employer* as part of a hire | Neutral, user-controlled filters |

**Implications for the current code:**

- The Edge Function that ranks the **whole crew database for an employer** and the "Yachtly Escrow" payment screen are both on the wrong side of this table.
- The PRD's "AI-assisted matching" and "handshake broker" language should be reworded.

### 6.4 Charging crew

- **Legal requirement (if Yachtly is an RPS, and under Spanish and UK agency law in any case):** nothing paid by crew for recruitment, placement or job access.
- No ILO or national guidance was found that clearly allows paid crew "extras". ILO fair-recruitment principles say worker-paid fees are prohibited "regardless of the manner, timing or location" [S].
- **Highest risk:** paid visibility boosts, priority applications, "who viewed me", or job access.
- **Lower but unresolved risk:** pure tools such as a document wallet or expiry reminders, with no link to visibility.
- **[REC]** Keep crew 100% free. Delete Crew Pro and Elite from the PRD. **[LEGAL]**

### 6.5 GDPR, equality and the AI Act

- **Medical certificates (ENG1 fit/unfit) are very likely health data (Art. 9)**, because the result is derived from a medical examination ([Recital 35](https://gdpr-info.eu/recitals/no-35/) [P]). The likely lawful basis is explicit consent. **[REC]** By default store only "type + valid until"; uploading the document is opt-in and shown to employers only with the crew member's consent.
- **Criminal records (Art. 10):** do not store them. If background checks are needed later, use a specialist provider.
- **Discrimination:** do not offer nationality as a filter. Use "work authorisation / visas held" instead. Remove gender, age, lifestyle and religion fields (§14.2).
- **Retention:** CNIL guidance is a maximum of about 2 years from the last contact for talent pools ([CNIL](https://www.cnil.fr/recrutement-et-donnees-personnelles-dans-les-tpepme-cinq-questions-incontournables-se-poser) [P]). **[REC]** Purge after 24 months of inactivity.
- **EU AI Act:**
  - AI used to target job ads, filter applications or evaluate candidates is **high-risk** under Annex III(4)(a) ([text](https://artificialintelligenceact.eu/annex/3/) [P]).
  - The Digital Omnibus on AI reportedly **moved the Annex III high-risk obligations from 2 Aug 2026 to 2 Dec 2027** (in force 27 Jul 2026, per a [law-firm summary](https://www.lewissilkin.com/insights/2026/07/27/the-digital-omnibus-on-ai-enters-into-force-today-102nedo) [S]).
  - **[REC]** Any AI ranking of candidates either waits or ships with a conformity plan.
  - Whether the current rule-based score is an "AI system" at all is a **[LEGAL]** question.
  - Candidates must be told about any algorithmic sorting (CNIL).

### 6.6 App-store billing (corrects the earlier assumption)

**Apple** ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) [P]):

- **3.1.1:** unlocking features in the app normally requires In-App Purchase (IAP).
- **3.1.3(b) multiplatform:** subscriptions bought on the web may be used in the app *if they are also available as IAP*.
- **3.1.3(c) enterprise:** apply only for sales directly to organizations for their staff. That probably covers management companies and agencies, but probably **not** individual captains or owners.
- **3.1.3(f) "free stand-alone companion to a paid web tool":** worth testing with App Review. It requires no purchasing **and** no calls to action in the app. **[ASSUME]** It was not checked by the research.

**Store rules by region:**

| Store / region | What is allowed |
|---|---|
| Apple, US storefront | External purchase links |
| Apple, EU (from 1 Oct 2026) | Link-out at 15% (10% reduced) commission, or alternative payment processing at 20% (10%) ([Apple newsroom](https://www.apple.com/mt/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/) [P]) |
| Google Play | Play Billing required for digital subscriptions; **no explicit B2B exemption** in the policy. US external links and alternative billing allowed after the Epic settlement ([policy](https://support.google.com/googleplay/android-developer/answer/9858738) [P]) |

**[REC]:**

- Sell employer plans on the web (Stripe).
- Ship the mobile apps with **no purchase UI and no upgrade prompts**, and seek App Review guidance under 3.1.3(c) and (f).
- If rejected, add IAP parity for the single-yacht plan only, via RevenueCat.
- Crew apps are free, so they are unaffected. **[LEGAL / App Review]**

### 6.7 Product design rules (adopt as an ADR) [REC]

1. Crew pay nothing, directly or indirectly, for anything that affects visibility, ranking or access to jobs.
2. Employer fees are flat subscriptions or per-listing, **never per hire, success or placement**.
3. No Yachtly staff search, shortlist, recommend or introduce candidates. Any future concierge service goes in a **separate, licensed or registered entity**.
4. Crew control visibility and applications. Yachtly never sends CVs on its own initiative.
5. Yachtly never drafts or holds contracts, handles wages or escrow, or guarantees hires.
6. Matching is an **employer-run search and filter tool**, with reasons shown. No "we found your crew" language. AI ranking only after an AI Act and Art. 22 review.
7. Verification badges state exactly what was checked, by whom and when. They are not marketed as an employer vetting service without legal review. Uploaded documents are shown as **self-declared** until reviewed.
8. Terms of service say Yachtly is a directory and software service, **not a party to employment and not a recruitment agency**. Publish a short statement that employers on commercial yachts can show surveyors.
9. Run a complaints and abuse channel. No blacklist features (no shared "do not hire" lists across organizations).
10. No nationality filter; work-authorisation filter instead. Medical data is minimised and opt-in.

### 6.8 Questions for a maritime-employment and data-protection lawyer [LEGAL]

1. In the incorporation country (and in France and the UK, where the users are), is a self-service, employer-paid crew platform an RPS or an employment agency? Would invitations-to-apply or rule-based ranking change that?
2. If a concierge service is wanted later, is a separate registered entity (agencia de colocación, SPRPGM, MCA-certified) the right structure?
3. Can any optional paid crew tool be offered without being an "indirect" recruitment fee?
4. What lawful basis applies to ENG1 data on a platform (Art. 9(2)(a) only)? Is a DPIA required (likely yes)?
5. Is the deterministic match score an "AI system" under the AI Act? What do we need before 2 Dec 2027 if we rank candidates?
6. App stores: do employer plans qualify under Apple 3.1.3(c) or (f)? What is the Google Play position for B2B SaaS companion apps?
7. Terms of service, privacy policy, DPA, retention schedule, and wording for verification badges.

---

## 7. Recommended MVP scope

**MVP = "the professional job loop, done properly and safely".** These are the features that make the first employers and crew stay.

| In MVP | Out of MVP (later) |
|---|---|
| Phase 0 security fixes and template clean-up | Billing enforcement (Phase 2) |
| Crew profile v2: department and position from a reference list, sea-service entries, qualifications (configurable types, dates, expiry, document), language plus level, availability, preferences, visibility settings | Crew database search for employers (Phase 2, paid) |
| CV PDF upload and download (private storage, signed URLs) | AI CV parsing, Yachtly-generated CV (Phase 3) |
| Organizations (types) plus vessels with privacy flags | Team invitations and member permissions (Phase 2) |
| Job listing v2 (full fields and statuses including expiry) | Saved searches, alerts |
| Job search with filters (position, department, vessel size and type, contract, region, start date) | Natural-language search |
| Applications with a server-enforced state machine and history | Kanban across multiple jobs |
| Inbox plus contextual messaging (application threads), block and report | Push notifications (email first) |
| Transactional email (application received, status change, new message) | Verification of orgs, vessels and references (Phase 2) |
| **Admin console v1:** users, orgs, jobs moderation, reports, support inbox, manual "document sighted" verification, audit log | Analytics dashboards |
| Consent capture, complete export and delete, retention job | |

**Acceptance gate for the MVP:** a real captain can post a job and hire someone from applicants without help from Yachtly staff. A crew member can build a credible profile on a phone in under 10 minutes. RLS tests prove that no cross-tenant read or write is possible.

---

## 8. Full feature breakdown (by module)

| Module | MVP | Phase 2 | Phase 3+ |
|---|---|---|---|
| Identity and accounts | Email/password, Google, Apple (Apple is required on iOS if Google is offered), email confirmation, password rules | MFA for employers and admins | SSO for enterprise |
| Crew profile | Structured profile, CV upload, visibility, completeness score | References, document wallet with expiry reminders | AI CV parsing, Yachtly CV PDF |
| Organizations | Org types, vessels, single owner | Members, roles, invitations, vessel-level access | Agency multi-client |
| Jobs | v2 fields, statuses, templates, expiry cron | Duplicate and repost, job boost | Job description assistant |
| Discovery | Job search with filters for crew | Crew search for employers (paid), saved searches | Semantic and NL search, recommendations |
| Applications | State machine, history, withdraw | Shortlists, team notes and ratings, invitations | Interview scheduling |
| Messaging | Contextual threads, inbox, unread, block and report | Attachments, templates | |
| Notifications | Email (transactional), in-app list | Preferences, push, digest | |
| Trust | Manual document sighting by admin, status model | Org and vessel verification, IDV provider | Reference checks |
| Billing | — | Stripe Billing, entitlements, trials, dunning | Agency invoicing |
| Admin | Moderation, support, verification queue, audit | Plan management, analytics | Configurable admin roles |

---

## 9. Technical architecture

### 9.1 Decision: keep Expo + Supabase [REC]

The founder's brief proposes Next.js as a baseline "if the current architecture is not sound". **The current architecture is sound. Its problems are in implementation (RLS, scope), not in the stack.**

| Option | Verdict |
|---|---|
| **Keep Expo (iOS/Android/web) + Supabase** | **Recommended.** It works today, it is mobile-first for crew, there is one codebase, and ADR-0001 already justified it. |
| Rewrite to Next.js + Supabase | Rejected now. It would discard the working app and still need a native app for crew. |
| Expo for apps + **separate Next.js web** for the employer console and SEO | **Re-evaluate at the end of Phase 1.** Trigger: if dense desktop tables and kanban in react-native-web prove clumsy, or if SEO for job pages needs SSR. |

**Concrete gaps to close inside the current stack:**

- **SEO and shareable job pages:** `app.json` uses `web.output: "single"` (a pure SPA). In Phase 2, move public job and organization pages to Expo Router static rendering, or to a small Next.js "public site" that reads published jobs. This matters because job boards acquire users through search and shared links.
- **Privileged logic:** move to **Postgres RPCs (security definer, with explicit checks) for state transitions** and **Edge Functions for third-party integrations** (Stripe webhooks, email, IDV, AI). Never let the client write status, role, verification or billing fields.
- **Role source of truth:** `public.users.role` (server-written), exposed to the client through a **Supabase Custom Access Token hook** claim. Today the client reads `user_metadata.role`, which the user can edit.

### 9.2 Supporting services [REC]

| Need | Choice | Why |
|---|---|---|
| Payments | **Stripe Billing** (web checkout plus customer portal), webhook to an Edge Function | Employer B2B subscriptions sold on the web. The apps show no purchase UI. Store acceptance is to be confirmed (§6.6). Fallback: IAP parity through RevenueCat. |
| Transactional email | **Resend** or **Postmark** | Simple API, good deliverability. Use Supabase Auth SMTP through the same provider. |
| Push (Phase 2) | Expo Notifications | Already in the ecosystem. |
| Error monitoring | **Sentry** (`@sentry/react-native` plus Edge Functions) | Standard, supports Expo. |
| Product analytics | **PostHog** (EU cloud) | Funnels and feature flags. EU hosting suits GDPR. |
| Search | **Postgres**: GIN indexes on arrays, `pg_trgm` for names and titles, FTS on descriptions | Enough for 10⁴–10⁵ profiles. Add a search service only when queries slow down. |
| Identity verification (Phase 2) | A provider (for example Stripe Identity, Veriff, Onfido) instead of storing passports | Data minimisation, and the provider carries liveness checks. |
| AI (Phase 3) | Claude API (Haiku-class for extraction, Sonnet-class for reasoning) | |
| Testing | `node --test` (unit), **pgTAP or a SQL RLS test suite** run in CI against local Supabase, Playwright E2E | RLS is the authorization layer, so it must be tested like code. |

---

## 10. Proposed database schema and relationships

### 10.1 Principles

1. **Tenancy = organization.** Every employer-side row carries `org_id`. RLS checks membership **and member role** through `security definer` helpers that use `(select auth.uid())` for plan caching.
2. **Reference tables, not hard-coded enums,** for anything the industry changes: positions, departments, qualification types, vessel types, regions, languages. Keep Postgres enums only for **workflow states** (job status, application status, verification status).
3. **Sensitive fields are split into separate tables** with stricter RLS (contact details, documents, identity) instead of column-mixing.
4. **Every state change goes through an RPC** that validates the transition and writes an `*_events` / `audit_log` row.
5. **Additive migrations.** Evolve the existing tables (rename through new tables and views where needed). No destructive migration without a backup and founder approval.

### 10.2 Entity map

```mermaid
erDiagram
  users ||--o| crew_profiles : "1:1 if crew"
  users ||--o{ org_memberships : ""
  organizations ||--o{ org_memberships : ""
  organizations ||--o{ vessels : ""
  organizations ||--o{ jobs : ""
  organizations ||--o| org_subscriptions : ""
  plans ||--o{ plan_entitlements : ""
  plans ||--o{ org_subscriptions : ""
  vessels ||--o{ jobs : ""
  crew_profiles ||--o{ sea_service : ""
  crew_profiles ||--o{ crew_qualifications : ""
  qualification_types ||--o{ crew_qualifications : ""
  crew_profiles ||--o{ crew_languages : ""
  crew_profiles ||--o{ crew_documents : ""
  crew_profiles ||--o| crew_contact : "private"
  positions ||--o{ crew_profiles : "primary"
  positions ||--o{ jobs : ""
  jobs ||--o{ job_requirements : ""
  qualification_types ||--o{ job_requirements : ""
  jobs ||--o{ applications : ""
  crew_profiles ||--o{ applications : ""
  applications ||--o{ application_events : ""
  jobs ||--o{ job_invitations : ""
  organizations ||--o{ shortlists : ""
  shortlists ||--o{ shortlist_items : ""
  conversations ||--o{ messages : ""
  conversations ||--o{ conversation_participants : ""
  applications ||--o| conversations : "context"
  users ||--o{ notifications : ""
  verification_requests }o--|| users : "subject/reviewer"
  reports }o--|| users : "reporter"
  audit_log }o--|| users : "actor"
```

### 10.3 Key tables (new or changed)

| Table | Key columns | Constraints / indexes | Access (RLS) |
|---|---|---|---|
| `users` (existing) | `id`, `email`, `account_type` (`crew`/`employer`), `status` | `role`/`status` **not updatable by the user** (column grants or a trigger) | Own row: read. Update only safe columns. |
| `platform_admins` | `user_id`, `admin_role` (`superadmin`/`moderator`/`support`) | | Service role and admins only. **Separate from `users.role`.** |
| `positions` | `id`, `department` (deck/engineering/interior/galley/officers/other), `name`, `rank_order`, `active` | unique(dept, name) | Read: all. Write: admin. |
| `qualification_types` | `id`, `code`, `name`, `category` (safety/CoC/medical/culinary/…), `issuing_bodies[]`, `has_expiry`, `is_sensitive`, `active` | unique(code) | Read: all. Write: admin. |
| `crew_profiles` (existing, extended) | `+ headline`, `primary_position_id`, `department`, `visibility` (`hidden`/`verified_employers`/`all_employers`), `availability_status`, `available_from`, `pref_contract[]`, `pref_regions[]`, `pref_vessel_len_min/max`, `salary_min`, `salary_currency`, `salary_period`, `search_tsv` | GIN on arrays and `search_tsv`, btree on `available_from`, `primary_position_id` | Own row: full. Employers: **only a `crew_public_profiles` view** that honours visibility and hides sensitive fields. |
| `crew_contact` | `crew_user_id`, `phone`, `whatsapp`, `email_alt` | | Own row. Employer **only if** an application or accepted invitation exists with their org. |
| `sea_service` | `crew_user_id`, `position_id`, `vessel_name`, `hide_vessel_name`, `vessel_type`, `length_m`, `flag`, `start_date`, `end_date`, `responsibilities` | check(end ≥ start), index(crew_user_id) | Own row. Employers via the view, with the vessel name masked if hidden. |
| `crew_qualifications` (replaces `certifications`) | `crew_user_id`, `qualification_type_id`, `issuer`, `cert_number` (private), `issue_date`, `expiry_date`, `document_id`, `verification_status`, `verified_by`, `verified_at` | index(expiry_date) for reminders | Crew insert/update **except** `verification_status`/`verified_*` (admin RPC only). |
| `crew_languages` | `crew_user_id`, `lang_code` (ISO 639-1), `level` (basic/conversational/fluent/native) | pk(crew, lang) | As profile. |
| `crew_documents` | `id`, `owner_user_id`, `kind` (cv/certificate/photo/id), `storage_path`, `mime`, `size`, `sha256`, `visibility` | | Own row. Employers get **signed URLs from an RPC/Edge Function** only when allowed. |
| `organizations` (rename of `owner_orgs`) | `type` (`private_owner`/`captain`/`management`/`crew_management`/`agency`), `name`, `country`, `verification_status` | | Members only. Public view of verified name/type for job cards. |
| `org_memberships` | `org_id`, `user_id`, `role` (`owner`/`admin`/`recruiter`/`viewer`) | unique(org, user) | Members read. Owner and admin write through an RPC. |
| `org_invitations` | `org_id`, `email`, `role`, `token_hash`, `expires_at`, `accepted_at` | | Org admins. |
| `vessels` (existing) | `+ show_name_publicly`, `verification_status`. Move `mmsi` and `notes` to private columns or a view. | | Members: full. Public: a masked view (type, length band, region). |
| `jobs` (existing, extended) | `+ position_id`, `department`, `employment_type` (permanent/rotational/seasonal/temporary/delivery), `rotation`, `salary_min/max`, `salary_period`, `languages[]`, `region`, `application_deadline`, `expires_at`, `status` + `PAUSED`/`EXPIRED` | partial index on `status='PUBLISHED'`, GIN on arrays | Public read of PUBLISHED. Members write through RLS. Status changes through an RPC. |
| `job_requirements` | `job_id`, `qualification_type_id`, `required` (bool) | pk(job, type) | As job. |
| `applications` (existing) | status enum → `SUBMITTED`/`VIEWED`/`SHORTLISTED`/`INTERVIEWING`/`OFFERED`/`HIRED`/`REJECTED`/`WITHDRAWN` | unique(job, crew) **(already present)** | Read: applicant or job org. **Write status only through `transition_application()`.** |
| `application_events` | `application_id`, `from_status`, `to_status`, `actor_id`, `note`, `at` | | Same as application. Append-only. |
| `job_invitations` | `job_id`, `crew_user_id`, `invited_by`, `status`, `expires_at` | unique(job, crew) | Org members and the invited crew member. Counted against the entitlement. |
| `shortlists`, `shortlist_items`, `saved_jobs`, `saved_searches` | org- or user-scoped | | Owner scope only. |
| `conversations` | `id`, `org_id`, `crew_user_id`, `application_id?`, `invitation_id?`, `status` (`open`/`blocked`/`closed`) | unique(org, crew, application) | Participants only. **Created only by RPC** when a contact rule is satisfied. |
| `messages` (existing, changed) | `conversation_id` replaces `thread_id` text | index(conversation_id, sent_at) | Participants. Receiver may update `read_at` only. |
| `blocks`, `reports` | | | Own and admin. |
| `notifications`, `notification_preferences` | | | Own. |
| `plans`, `plan_entitlements` (`plan_id`, `key`, `int_limit`, `bool_value`) | | | Read: all. Write: admin. **Prices live in Stripe; limits live here.** |
| `org_subscriptions` | `org_id`, `plan_id`, `stripe_customer_id`, `stripe_subscription_id`, `status` (trialing/active/past_due/canceled/unpaid), `current_period_end`, `grace_until` | | Members read. **Written only by the webhook (service role).** |
| `billing_events` | `stripe_event_id` (unique), `type`, `payload`, `processed_at` | | Service role only. Gives idempotency. |
| `verification_requests` | `subject_type` (identity/qualification/org/vessel/reference), `subject_id`, `status` (`NOT_SUBMITTED`/`SUBMITTED`/`UNDER_REVIEW`/`VERIFIED`/`REJECTED`/`EXPIRED`), `method` (document_sighted/issuer_check/idv_provider), `reviewer_id`, `decided_at`, `expires_at`, `notes` | | Subject reads own. Admins write. |
| `consents` | `user_id`, `kind` (terms/privacy/marketing), `version`, `granted_at`, `withdrawn_at` | | Own. |
| `audit_log` | `actor_id`, `actor_type`, `action`, `entity`, `entity_id`, `meta`, `at`, `ip_hash` | append-only (no update/delete grants) | Admins read. |

**Data to stop collecting [REC]:** gender, date of birth (store at most an "I am 18+" attestation), lifestyle and "spiritual" preferences, recreational interests. Nationality and visa status are optional, crew-controlled, and **never** used as a search filter or ranking factor. "Right to work in the EU/US/…" is a legitimate, non-discriminatory alternative. **[LEGAL]**

**Retention [REC, LEGAL to confirm]:** delete or anonymise inactive crew accounts after 24 months, with a 30-day warning email. Delete application data a fixed period after the job closes. Delete documents along with the account, **including storage objects** (currently missed).

---

## 11. Authentication and authorization strategy

- **AuthN:** Supabase Auth, email/password with **email confirmation on**, minimum password length ≥ 10, leaked-password protection, plus Google and Apple sign-in. MFA (TOTP) is required for platform admins and optional for employers.
- **Account type** is chosen at sign-up but **validated server-side** (`handle_new_user` accepts only `crew`/`employer`). Admins are granted only by inserting into `platform_admins` from the service role.
- **AuthZ layers:**
  1. **RLS on every table** (default deny). Tenancy is checked through `is_org_member(org, min_role)`.
  2. **Column-level grants** (`revoke update … ; grant update (col1, col2) …`) so users cannot touch status, role, verification or billing columns.
  3. **RPCs for transitions** (`transition_application`, `publish_job`, `invite_crew`, `start_conversation`, `verify_qualification`) that check role, entitlement and state.
  4. **Edge Functions** use the service role only after verifying the caller's JWT **and** their authorization for the specific resource.
  5. **Entitlements** are checked in the database (`org_has_entitlement(org, 'crew_search')`), not in the UI.

| Capability | Crew | Org viewer | Org recruiter | Org admin/owner | Platform admin |
|---|---|---|---|---|---|
| Edit own profile and documents | ✔ | | | | moderate |
| View crew public profile | | ✔* | ✔* | ✔* | ✔ |
| View crew contact and CV | own | if applied or accepted invite | same | same | ✔ (audited) |
| Post and edit jobs | | | ✔ | ✔ | moderate |
| Change application status | withdraw only | | ✔ | ✔ | |
| Invite crew to apply | | | ✔ (entitlement) | ✔ | |
| Manage members and billing | | | | ✔ | ✔ |
| Verify documents, orgs, vessels | | | | | ✔ |

\*Subject to crew visibility, and to the plan for crew-database search outside of applicants.

**[REC] Recruiters / agencies** are an **organization type (`agency`) with extra entitlements** (multiple client labels on jobs, a shared talent pool, more seats). They are not a separate user role. This keeps one authorization model.

---

## 12. UI/UX structure and navigation

**Assessment [FACT]:** role theming (owner navy and gold, crew teal) and EN/ES/FR/IT support are good foundations. The current flows, though, come from a recreational sailing template: map-first discovery, "Bookings" and "Trips" tabs, oversized type, and hobby-style onboarding questions. Professional crew search by role, size, dates and region, so the map should be a secondary view.

**[REC] Navigation**

- **Crew (mobile-first):** `Jobs` (search, filters, saved) · `Applications` · `Messages` · `Profile` (CV, sea service, qualifications, visibility, availability) · settings inside Profile.
- **Employer (desktop-first web, functional on mobile):** `Overview` · `Jobs` (per-job pipeline kanban) · `Candidates` (search, shortlists, invitations) · `Messages` · `Organization` (vessels, team, billing).
- **Admin (web only, separate `/admin` route group, RLS-enforced):** `Queue` (verifications, reports, support) · `Users` · `Organizations` · `Jobs` · `Plans` · `Audit log`.

**Design direction:** a restrained "maritime professional" look — deep navy and off-white, one brass accent, a strong serif or grotesk pairing for headings, dense but calm data tables for employers, and profile cards that lead with *position · vessel size band · availability · verified quals*. Real photography only on the marketing and landing pages. Build a small token-based component set (Button, Field, Select, Chip, Card, Table, EmptyState, Badge with verification states) before adding screens. v0 can help with **web marketing pages**. It produces web React, not React Native, so it is not useful for app screens.

---

## 13. Monetization architecture

### 13.1 Flow [REC]

```
Employer (web) → Stripe Checkout → Stripe Billing subscription
Stripe webhook → Edge Function `stripe-webhook` (verify signature, idempotent on event id)
              → upsert org_subscriptions (status, plan, period_end, grace_until)
DB function org_has_entitlement(org, key) ← used by RLS / RPCs
Mobile apps: read entitlements, never sell, no upgrade prompts (store rules: §6.6); web link-out only where the store allows it (US / EU entitlement)
```

### 13.2 Lifecycle rules

- **Trials:** a 14-day trial of the paid plan on the first job post. **[ASSUME]**
- **Upgrade:** immediate, prorated. **Downgrade:** at period end. Excess listings are paused (not deleted). Excess seats become read-only.
- **Failed payment:** Stripe Smart Retries, then `past_due`, then a **7-day grace period** (full access with a banner), then `unpaid`, which drops to Free limits. Data is never deleted.
- **Cancellation:** access continues to the end of the period, then drops to Free.
- **Invoices and VAT:** Stripe Invoicing plus Stripe Tax (EU B2B reverse charge). **[LEGAL/accounting]**

### 13.3 Pricing approach

**Benchmarks (sourced in §4):**

- YaCrew: €585/yr unlimited.
- Yotspot: yacht plans from £995 *(snippet)*.
- Agencies: 75–100% of one month's salary per permanent hire. At entry level that is about €2,500 or more ([Bluewater](https://www.bluewateryachting.com/crew-placement/faq)).
- General ATS comparable: Workable Standard [$299/mo](https://www.workable.com/pricing).

**[REC] Hypotheses to test in interviews (not final prices):**

| Plan | Hypothesis | Anchor |
|---|---|---|
| Free | 1 active job; applicants only | Matches free posting at YaCrew and Yotspot |
| **Captain / Single Yacht** | about €49–99/mo, or an annual plan around €490–890 | Between YaCrew and Yotspot; far below one agency fee |
| **Fleet / Management** | about €199–399/mo (seats plus vessels) | Below a generic ATS, with domain features |
| **Agency** | Custom, or about €299+/mo | Seats plus multi-client |
| Single-job pass (owners) | about €49–79 one-off | For low-frequency private owners |

**Assumptions to validate:**

- Captains, not owners, control the budget for the hiring tool.
- Annual billing is preferred around the season.
- Invitations are the feature employers value most.

Test with 10–15 employer interviews and a pre-sale ("founding yacht" annual price locked for 12 months).

---

## 14. Security and privacy strategy

### 14.1 P0 findings (fix before any real users) [FACT]

| # | Finding | Where | Exploit | Fix |
|---|---|---|---|---|
| S1 | **Self-assigned role at sign-up**, including `ADMIN` | `handle_new_user()` in `20260602000000_init_schema.sql` reads `raw_user_meta_data->>'role'` | `supabase.auth.signUp({… options:{data:{role:'ADMIN'}}})` | Whitelist `CREW`/`OWNER`. Admins live in a separate table. |
| S2 | **Users can update their own `role`/`status`** | policy `users_update_own` (no column restriction) | `update users set role='OWNER'` gives read access to every crew profile, certificate and availability record | Column grants or a trigger that blocks role/status changes. |
| S3 | **Crew can self-verify certificates** | `certs_write_own` covers the `verified` column | `update certifications set verified=true` | Move verification to `verification_requests`, admin-only. |
| S4 | **Users can self-verify identity (KYC)** | `verif_update_own` / `verif_insert_own` (profile_features migration) | `upsert verifications set kyc_status='verified'` | Users may only create a `SUBMITTED` request. Status is admin-only. |
| S5 | **Edge Function leaks the crew database** | `match-crew-to-job`: service role, **no caller authorization** | Any holder of the public anon key can POST `{job_id}` and receive every crew member's name, role and score, and can trigger writes to `matches` | Verify the JWT, check that the caller is a member of the job's org (or is the crew member), honour visibility, paginate. **Until employer search ships in Phase 2, score only the job's own applicants.** Ranking the whole crew database for an employer is both a leak and an RPS-risk "recommendation" (§6.3). |
| S6 | **Any user can message any user** | `messages_insert` checks only `sender_id` | Spam and harassment of crew, scraping of user IDs | Conversations created by RPC only, under the contact rules. |
| S7 | **Application status can be forged** | `apps_update` (no column or transition limits) | Crew sets their own application to `OFFER`/`ACCEPTED`. An org member can change `crew_user_id`/`job_id`. | `transition_application()` RPC; revoke direct update. |
| S8 | **Client trusts `user_metadata.role`** | `src/lib/auth.tsx` `roleOf()` | `auth.updateUser({data:{role:'OWNER'}})` changes routing (data is still behind RLS, but combined with S2 it is exploitable) | Read the role from a JWT custom claim or from `users`. |

### 14.2 P1 findings [FACT]

- Any "owner-role" user can read **every** crew profile, certificate (including `number`) and availability record. There is no visibility control (`crew_select`, `certs_select`, `avail_select`).
- `vessels` are readable by any authenticated user, including `mmsi` and `notes`.
- Location fuzzing happens **only in the client** (`src/lib/locations.ts`). A direct API call can store exact GPS. Enforce it in a DB trigger.
- Sign-up stores **gender (defaults to "Male"), date of birth and lifestyle including "Non-spiritual"** in `auth.users.raw_user_meta_data`. That data is included in the user's JWT/session and touches GDPR Art. 9 (religious beliefs) and anti-discrimination law. Remove it and purge existing values.
- `account` export omits messages, locations, support messages, payment preferences and stored documents. Delete removes rows but **not storage objects** in `id-docs`.
- `payment-success.tsx` renders a hard-coded fake receipt ("Yachtly Escrow", "$300.00", a bank name). This is mock data in a production route and implies a payment-intermediary service. Remove it.
- No rate limiting (applications, messages, support, sign-up beyond Supabase defaults). No audit log.
- Local `config.toml`: `minimum_password_length = 6`, email confirmations off. **[ASSUME]** The cloud project has the same settings. Check in the dashboard.
- Passport and ID images are stored directly. Prefer an IDV provider and store only the result.
- `create_owner_org` can be called by CREW accounts. `orgs_update_member` lets any member, not only admins, edit the org.

### 14.3 Ongoing controls [REC]

RLS test suite in CI (one test per policy, including negative cases) · Supabase security advisors checked in CI · private buckets with short-lived signed URLs · MIME and size checks and file hashing on upload · Sentry with PII scrubbing · `audit_log` for admin actions and every document view by an employer · DPA and sub-processor list (Supabase, Vercel, Stripe, email, Sentry, PostHog) · DPIA before launch (recruitment data plus any ranking) **[LEGAL]**.

---

## 15. AI opportunities

| Feature | Business value | Complexity | Cost [ASSUME] | Privacy | Phase |
|---|---|---|---|---|---|
| **CV parsing → structured profile draft** (crew confirms every field) | **High.** It removes the biggest onboarding friction. | M | Low per CV (one LLM call). Validate against current API pricing. | CV goes to an LLM processor: DPA, zero-retention setting, EU region if available | **Phase 3** (or late Phase 2 if onboarding completion is weak) |
| Qualification detection from certificate images | Medium | M–L | Low to medium | Sensitive documents (medical) | 3 |
| **Profile completeness coach** (rule-based first) | Medium-high | S | None (rules) | None | **MVP (rules)** |
| Job description assistant | Medium | S | Low | Low (employer text) | 2–3 |
| Explainable matching v2 (rules plus weights the employer chooses) | High | M | None | Must avoid protected attributes | 2 |
| Natural-language candidate search ("chief stew, 60 m+, Med, available June") turned into structured filters | High for employers | M | Low | Parse to filters only; the AI does not rank people | 3 |
| Semantic matching (pgvector) | Medium | L | Medium | **EU AI Act: candidate ranking in recruitment is high-risk** | 3–4, after legal review |
| Document classification for the admin queue | Medium (ops) | M | Low | Sensitive | 3 |

**Rule [REC]:** the AI suggests, humans decide. The AI never auto-rejects, never hides a candidate from an employer's own applicant list, and every score shows its reasons. This already holds for the current deterministic scorer, and it should stay that way.

---

## 16. Development roadmap

Complexity: S (days), M (1–3 weeks), L (3+ weeks) for one full-stack developer with AI assistance. **[ASSUME]** No calendar dates are given until team size is known.

### Phase 0 — Secure and refocus (Priority: P0, complexity M)

- **Objective:** make the current app safe to put in front of real people and aligned with the professional positioning.
- **Work:** fix S1–S8. Remove the gender, DOB, lifestyle and interests onboarding, plus Bookings, Trips and the fake payment screen. Remove crew-paid tiers from the PRD. Update `CLAUDE.md` and README. Create `main` from a reviewed `develop`, push the 12 local commits, and protect branches. Add an RLS test suite and a lint step to CI. Purge sensitive metadata already stored. Check the cloud Supabase auth settings.
- **Acceptance:** every S1–S8 has a failing-then-passing automated test. No user can raise their own privileges, verify themselves or read data outside their scope. Store submission resumes only after this.
- **Risk:** live data in the cloud project may need a cleanup migration (requires founder approval).

### Phase 1 — MVP: the professional job loop (P0/P1, L)

- **Objective:** a captain can hire from applicants, and crew build a credible profile.
- **Features:** §7 "In MVP" column.
- **Dependencies:** Phase 0, reference data (positions, qualification types), email provider account.
- **Acceptance:** end-to-end tests for crew onboarding → apply → message → hired. Cross-tenant RLS tests. Admin can moderate and sight documents. Lighthouse and accessibility checks on key web screens.
- **Risks:** react-native-web limits for employer tables (decision point §9.1). Scope creep.

### Phase 2 — Commercial launch (P1, L)

- **Objective:** the first paying employers.
- **Features:** Stripe Billing and entitlements; org teams and invitations; crew database search (paid); shortlists, saved searches, invitations; verification workflows (org, vessel, qualifications, IDV provider); notification preferences and push; PostHog and Sentry; SEO public job pages.
- **Acceptance:** a paid plan unlocks search and invitations within one minute of checkout. A failed payment follows the grace rules. Verification badges show exactly what was verified and when.
- **Risks:** RPS classification if Yachtly staff start "matching" for employers (§6). App-store review of the subscription model.

### Phase 3 — Differentiation (P2, L)

CV parsing, the Yachtly CV PDF, matching v2, NL search to filters, the job description assistant, an agency plan (multi-client), cert-expiry reminders, references.

### Phase 4 — Scale (P3)

More languages and regions, smaller professional vessels and other segments, enterprise SSO and reporting, agency or ATS integrations and API, a dedicated search engine if Postgres limits are reached.

---

## 17. Marketplace launch strategy

**[REC] Supply first, in one hub, timed to one season.** Crew supply is free and easier to acquire. Employers pay only once they see qualified candidates.

1. **Geography and timing.** Pick **one Mediterranean hub (Antibes or Palma)** for the **Mar–May 2027 pre-season**. **[FOUNDER]** Q1 decides which. Fort Lauderdale (Oct–Dec) is the second wave.
2. **Seed crew supply (Jan–Feb).**
   - Crew academies and STCW training schools in the hub: offer free profile set-up sessions in person.
   - Crew houses.
   - Crew-focused associations (for example the PYA) and crew media.
   - A "Profile in 10 minutes" campaign.
   - Possibly CV-to-profile help done by hand (concierge onboarding for *crew* only, which is not a recruitment service).
3. **Seed demand without an empty board.**
   - Recruit 20–30 "founding yachts" (24–50 m) through captain networks: free paid-plan for the season in exchange for feedback.
   - **Do not scrape or repost other sites' jobs.** It breaks terms and trust.
   - Show supply counts publicly ("142 deckhands available in Antibes in April").
4. **Trust from day one.** A visible verification model ("certificate sighted by Yachtly on date X"), verified organizations, and fast moderation.
5. **Profile completion.** Applying requires a minimum profile. A completeness meter. Nudges tied to job alerts.
6. **Concierge help for employers:** use it to *teach the tool* (post the job together, review applicants together), **not** to select or place candidates for them. See §6 on RPS risk.
7. **Partnerships to explore:** training schools, crew-house operators, captain associations, a verification partner (for example a reference or background-check provider), and management companies as design partners.

**Early metrics (weekly):**

| Funnel | Metric | Early target [ASSUME] |
|---|---|---|
| Supply | Registered crew in the hub; **% with a complete profile**; % with at least one verified qualification | 500 crew; 60% complete |
| Demand | Verified employers; active listings | 30 yachts; 40 listings |
| Liquidity | Applications per listing; % of listings with ≥3 qualified applicants within 72 h | ≥8; ≥70% |
| Quality | Employer median first-response time; shortlist rate; hires reported | <48 h |
| Business | Free → paid conversion; employer retention after the season | Measure, then set targets |

---

## 18. Risks and open questions

### 18.1 Top risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Security holes exploited once the app is public | High (the web app is live) | Critical | Phase 0 first; pause the store launch |
| Classification as a recruitment and placement service | Medium | High | Self-service design rules (§6), legal opinion before concierge or agency features |
| Empty marketplace (cold start) | High | High | One hub, one season, seeded supply (§17) |
| Incumbents hold crew attention (Facebook groups, established boards) | High | Medium | A better profile, privacy, mobile UX, free for crew |
| Store rejection of the subscription flow | Medium | Medium | Web-only purchase, no in-app calls to action (§6) |
| Solo-founder bandwidth | **[ASSUME]** | High | A strict phase gate, no parallel scope |

### 18.2 Questions requiring founder input [FOUNDER]

1. **Jurisdiction and base hub.** Where will the company be incorporated, and which hiring hub do you know best (Antibes, Palma, Fort Lauderdale, other)? This drives GDPR, employment-agency law and the launch city.
2. **Pure software or ever placement?** Will Yachtly staff ever recruit, shortlist or place candidates for a fee (a concierge model)? Recommended: no for the MVP. If yes, licensing or MLC certification becomes a prerequisite.
3. **Agencies: customers or competitors?** Should licensed crew agencies be allowed on the platform at launch, or only direct employers?
4. **Scope of vessels.** Confirm dropping recreational, unpaid and shared-expense crew (what the current onboarding targets) and focusing on paid professional roles on 24 m+ yachts first.
5. **Live state.** Are there real (non-test) users in the cloud Supabase project? Has the Play Store submission been sent? This decides whether Phase 0 needs a data-cleanup migration and a store hold.
6. **Team and budget.** Are you solo with AI agents, or is there a team? Is there a monthly budget for paid services (Supabase Pro, email, Sentry, IDV checks)?

### 18.3 Matters requiring professional validation [LEGAL]

See §6. In short: RPS status under MLC and national law for the chosen jurisdiction; lawful basis and retention for candidate data; the treatment of medical-certificate data; any crew-side paid feature; AI Act obligations before any automated ranking; the terms of service and privacy policy.

---

## 19. Recommended immediate next steps

1. **Founder:** answer the six questions in §18.2.
2. **Approve Phase 0.** I then implement it as small reviewable commits on a new branch:
   (a) an RLS test harness that reproduces S1–S8 (all failing); (b) a security migration that fixes them; (c) an `match-crew-to-job` auth fix; (d) removal of template and sensitive onboarding; (e) docs: `CLAUDE.md`, README, an ADR-0002 on "employer-paid, crew-free, self-service (non-RPS)".
3. **Founder actions (outside the code):** pause the Play Store submission. In the Supabase dashboard, check that email confirmation is on and set the password minimum. Authorize the Supabase MCP connector so I can inspect the live schema read-only. Book an initial consultation with a maritime employment lawyer using the question list in §6.
4. **Discovery in parallel:** 10–15 interviews (5 captains or HoDs, 3 management companies, 5+ crew) to validate the paywall levers and price points in §13.3.

### Claude Code setup [REC]

Keep it light. Update `CLAUDE.md` with the real stack, the auth model and the "never write status/role/verification from the client" rule. Add **one project subagent**, `rls-reviewer` (it reviews every migration and policy diff against the table in §11), once Phase 0 lands. Add a **pre-commit hook** that runs `typecheck` and the RLS tests when `supabase/migrations/**` changes. Do not create more agents or skills until a repeated workflow justifies them.
