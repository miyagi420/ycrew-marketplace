# ADR 0002 — Employer-paid, crew-free, self-service (not a recruitment agency)

- **Status:** Accepted (Phase 0, 2026-11-30). Legal points marked **[LEGAL]** still need confirmation from a maritime-employment lawyer.
- **Supersedes:** the crew subscription tiers (Crew Pro / Elite) and the "handshake broker" framing in `docs/PRD.md`.

## Context

- **MLC 2006 Regulation 1.4.** "Seafarer recruitment and placement services" (RPS) — organisations "recruiting seafarers on behalf of shipowners or placing seafarers with shipowners" — must be licensed or regulated where they operate. Under Standard A1.4.5(b), **no recruitment or placement fee may be borne directly or indirectly by the seafarer.**
- **National law.** Spain's Ley 3/2023 de Empleo and the UK Conduct Regulations 2003 also require job-finding services to be free to workers.
- **Precedents for staying a self-service platform.** A UK court held that an online directory that only hosts profiles, without recommending candidates, is not an employment agency (*Equity v Talent Systems Europe*, [2025] EWHC 2254 (KB)). Yotspot reports it retired its recruitment service and the MLC certification tied to it, and now runs as a self-service platform.
- **The 2026-11 audit** found the PRD planned crew-paid tiers, and the code ranked the whole crew database for employers and showed an "escrow" payment screen.

## Decision

1. **Crew pay nothing**, directly or indirectly, for anything that affects visibility, ranking or access to jobs. **[LEGAL]** Any future optional crew tool needs advice first.
2. **Employers pay flat subscriptions** (or per-listing fees), **never per hire, success or placement.** Plans are sold on the web through Stripe Billing; app-store billing rules are still to be confirmed.
3. **No human intermediation.** Yachtly staff never search, shortlist, recommend or introduce candidates. Any future concierge product goes in a separate licensed or registered entity.
4. **Crew control** their visibility and their applications. Yachtly never sends CVs on its own initiative.
5. Yachtly **never drafts or holds employment contracts, never handles wages or escrow, and never guarantees hires.**
6. **Matching is an employer-run search and filter tool** with its reasons shown. Employers rank **their own applicants**. Searching the crew database is a later, consent-aware feature. Any AI ranking first needs an EU AI Act (Annex III high-risk) and GDPR Art. 22 review.
7. **Verification badges state exactly what was checked, by whom and when.** Uploaded documents count as self-declared until reviewed.
8. **The Terms of Service say Yachtly is a directory and software service, not a party to employment and not a recruitment agency.**
9. **No protected-attribute data** (gender, DOB, religion or lifestyle). No nationality filter: work authorisation instead.

## Consequences

- **Phase 0 already applied this:**
  - Crew tiers removed from the plan.
  - Applicant-only ranking.
  - Escrow and crew-payment screens removed.
  - Sensitive sign-up fields removed and purged.
- **Revenue relies on employer value.** Employers pay for the pipeline, crew-database search and invitations, seats, and multi-vessel management.
- **Some growth tactics are off the table without a licensed entity:** placement fees, and "we'll find your crew" concierge.
