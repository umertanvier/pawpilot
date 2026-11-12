# PawPilot — Technical Risks, Legal / Privacy / App-Store / Payment Issues to Verify

> **Status:** Phase 0 · **Date:** 2026-11-12. Not legal advice. Items marked **Verify** must be re-checked against official sources (and, where noted, a lawyer/accountant) before the relevant phase. Research snapshot sources are listed at the end.

---

## 1. Items to verify before launch

### 1.1 Business & payments
| # | Issue | What we found (Nov 2026) | Action |
|---|---|---|---|
| L-01 | **Business jurisdiction** decides web payments, payouts, taxes | Stripe does not support Pakistan-based businesses directly; Paddle lists Pakistan as a supported seller country (merchant of record); RevenueCat integrates with Paddle | Decide D-006 with an accountant; confirm Paddle approval for your business type |
| L-02 | Apple & Google payouts to your bank country, tax forms (e.g., W-8BEN for non-US) | Not verified | Verify in App Store Connect / Play Console payments profile |
| L-03 | US sales tax on web subscriptions | Merchant of record (Paddle, app stores) handles it; with Stripe you'd handle it yourself | Accountant |
| L-04 | Price points ($2.50, $5.99) | Stores use fixed price tiers | Verify available tiers (D-007) |

### 1.2 Apple App Store
| # | Issue | Notes | Action |
|---|---|---|---|
| A-01 | In-app digital subscriptions must use Apple In-App Purchase | RevenueCat handles IAP | Implement IAP on iOS |
| A-02 | **US external purchase links** | Since the 2025 court rulings, US apps may include buttons/links to web purchase. Reports in 2026 say Apple currently charges **0%** on US link-outs while the district court decides what "reasonable" commission Apple may charge (Ninth Circuit, Dec 2025). Rules outside the US differ. | Verify current guideline 3.1.1(a)/3.1.3 text and court status in Phase 8; decide whether to show a web-purchase link in the US app |
| A-03 | Sign in with Apple required when offering third-party logins like Google (guideline 4.8, with exceptions) | We plan to offer both | Verify current 4.8 wording |
| A-04 | Account deletion must be possible in-app (guideline 5.1.1(v)) | Designed | Implement + tell users how to cancel store subscriptions |
| A-05 | Privacy nutrition labels & privacy manifest (required-reason APIs, third-party SDK manifests) | — | Fill accurately in Phase 11 |
| A-06 | Health-adjacent claims, AI disclaimers, user-generated content | Pet health; avoid diagnostic claims; AI disclosure | Conservative copy; reviewer notes |
| A-07 | Reviewer demo account with sample data (demo data only in a reviewer account, not shown to real users) | — | Phase 11 |
| A-08 | Small Business Program (15% commission) enrollment | Verify eligibility | Enroll before launch |
| A-09 | Permission usage strings (camera, photos, notifications) must be specific | — | Phase 9 |

### 1.3 Google Play
| # | Issue | Notes | Action |
|---|---|---|---|
| G-01 | Play Billing for in-app digital goods, with US exceptions | After the Epic settlement, Google runs US **alternative billing** and **external content links** programs. Reported US subscription fees from mid-2026: 10% service fee with alternative billing/links, or 15% (10% + 5% billing fee) via Play Billing; reporting/fee obligations started Oct 1, 2026 | Verify program terms in Phase 8 |
| G-02 | New **personal** developer accounts: closed test with **12 testers opted in for 14 consecutive days** before production access | Confirmed on Google's help page | Recruit testers early (Phase 9) or use an organization account (needs D-U-N-S) |
| G-03 | Data safety form; account deletion web link required | — | Phase 11 |
| G-04 | Target API level requirements (yearly) | Expo SDK keeps up | Use current Expo SDK |
| G-05 | Android developer identity verification requirements (rolling out 2026) | Verify | Phase 9 |

### 1.4 Privacy & consumer protection (US)
| # | Issue | Notes |
|---|---|---|
| P-01 | Privacy policy & terms of service | Must accurately describe data, AI processing (OpenAI as subprocessor), retention, deletion, sharing; **lawyer review** |
| P-02 | State privacy laws (e.g., California CCPA/CPRA and other states) | Thresholds may not apply at launch, but design supports access/delete/correct/portability; no selling data; no ad SDKs |
| P-03 | Children's privacy (COPPA) | Not directed to children; 18+ account holders, 13+ invitees (D-018) |
| P-04 | Email marketing (CAN-SPAM) | Separate transactional vs marketing; unsubscribe |
| P-05 | Data breach notification laws (state-by-state) | Incident plan; legal counsel on breach |
| P-06 | FTC Act (deceptive claims) — AI accuracy claims, "saves money", "unique" claims | Copy review; no unverified claims |
| P-07 | Pet health data is not covered by HIPAA (human health), but treat as sensitive | Same protections |
| P-08 | Lost Pet pack exposes owner contact info publicly by owner's choice | Explicit warnings + opt-in fields |
| P-09 | OpenAI data usage & retention terms for API data | Verify current terms; consider Zero Data Retention later |

### 1.5 Veterinary, insurance, financial
| # | Issue | Notes |
|---|---|---|
| V-01 | Veterinary practice laws (only licensed vets diagnose/prescribe) | Assistant guardrails; disclaimers; no diagnosis/prescribing |
| V-02 | Insurance producer licensing | PawPilot organizes documents only; never recommends policies or promises coverage |
| V-03 | Financial assistance info accuracy | Curated + source links + last-verified date + "may change" notice; report-an-issue flow |
| V-04 | Life-stage checklist content | General organizational guidance; ideally reviewed by a licensed veterinarian before launch |
| V-05 | Not a lender | "Payment plans" only as questions to ask clinics |

### 1.6 Brand
| # | Issue | Action |
|---|---|---|
| B-01 | "PawPilot" trademark conflicts and existing apps/sites with similar names | USPTO search + app store search; attorney opinion (D-023) |
| B-02 | Reference mockup image appears to use stock pet photos | Use only licensed or the owner's own images; illustrations for empty states |

---

## 2. Technical risk register

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R-01 | AI extraction errors on messy/handwritten vet documents | High | High | Mandatory human confirmation; per-field confidence; evaluation set; escalation model; clear "couldn't read" states |
| R-02 | AI cost exceeds plan revenue | Medium | High | Quotas, cheap-first models, spend circuit-breaker, measured costs before pricing finalised |
| R-03 | RLS policy bug leaks data across households | Low–Med | Critical | Deny-by-default; pgTAP matrix per table; IDOR integration tests; security review (Phase 10) |
| R-04 | Notification timing wrong around DST/timezone changes | Medium | High (missed meds) | Local-time + IANA storage; Luxon; DST tests; occurrence uniqueness |
| R-05 | Push delivery unreliability (device settings, OS limits) | Medium | Medium | In-app center as fallback; email option; receipts; never treat unanswered as not-given |
| R-06 | Prompt injection via documents | Medium | Medium | No tools; evidence-only retrieval; schema validation; adversarial tests |
| R-07 | Store review rejection (IAP, login, privacy, health claims) | Medium | Medium | Follow guidelines; reviewer notes; buffer time |
| R-08 | Web payments unavailable for jurisdiction | Medium | Medium | D-006 early; app-store-only fallback |
| R-09 | Malicious file uploads (no AV scanning initially) | Low | Medium | Re-encode images, never execute PDFs, download-only serving; AV in Phase 10 |
| R-10 | Supabase Edge Function time limits for large documents | Medium | Medium | Page limits; chunked processing; move worker to a container host if needed |
| R-11 | Scope too large for timeline | High | Medium | Phase gates; shared code; D-013 |
| R-12 | Single maintainer / bus factor (owner non-technical) | High | Medium | Documentation, runbooks, CI, plain-English guides |
| R-13 | Financial assistance directory becomes stale | High | Medium | Last-verified dates; periodic re-verification task; user issue reports |
| R-14 | Offline cached sensitive data on lost phone | Low | Medium | Encrypted cache; minimal fields; expires; device passcode reliance noted |
| R-15 | Vendor pricing/policy changes (OpenAI models, store fees) | High | Low–Med | Config-driven models & limits; re-verify each phase |

---

## 3. Research sources (snapshot 2026-11-12)
- Apple US external purchase links status: neonpay.com (2026 guide), iclarified.com (Dec 2025), techcrunch.com (May 2025)
- Google Play US billing/links programs: support.google.com/googleplay/android-developer/answer/15582165; foxdata.com (2026 fee summary)
- Google Play 12-tester rule: support.google.com/googleplay/android-developer/answer/14151465
- Paddle seller countries: paddle.com/help/start/account-verification/which-countries-are-supported-by-paddle
- RevenueCat × Paddle: revenuecat.com/docs/web/integrations/paddle
- Stripe availability: third-party summaries (dodopayments.com, learnwithhasan.com) — verify on stripe.com/global
- Supabase pricing: wearefounders.uk 2026 summary — verify on supabase.com/pricing
- OpenAI pricing: developers.openai.com/api/docs/pricing
- Expo plans: docs.expo.dev/billing/plans
- RevenueCat pricing: costbench.com summary — verify on revenuecat.com/pricing
- AVMA financial assistance list: avma.org/resources-tools/pet-owners/petcare/financial-assistance-veterinary-care-costs
