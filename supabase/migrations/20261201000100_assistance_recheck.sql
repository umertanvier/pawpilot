-- Re-check of the candidate assistance listings (2026-11-30), ahead of the owner's verification.
-- Nothing here makes a listing visible: every row stays 'unverified' (or becomes 'retired') until a
-- directory editor opens the sources and presses "Verified — show it" in Admin → Assistance directory.

-- ── Funds and payment options: re-read on each organization's own page ──────────────────────────
update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30 on the program page: still taking applications on a weekly window (opens Mondays 9 a.m. Pacific, closes Fridays 4 p.m. Pacific). Typical grant $250–300; household income up to $60,000; not for requests needing $500 or more. Grants are not guaranteed.'
 where slug = 'redrover-relief-urgent-care' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: page unchanged — up to $2,000 per pet, paid to the treating veterinarian; excludes Banfield, BluePearl and VCA patients, diagnostics, primary care, euthanasia, strays/rescues/fosters and past bills. The page doesn’t say whether the fund is open right now, and warns not to delay urgent care while waiting.'
 where slug = 'frankies-friends-national-fund' and status = 'unverified';

update public.financial_assistance_programs set
  email = 'info@petsofthehomeless.org',
  source_urls = '{"https://petsofthehomeless.org/emergency-veterinary-care/","https://petsofthehomeless.org/get-help/?r=all"}',
  application_requirements = 'Apply online; a case manager checks eligibility and available funding (Mon–Fri 8 a.m.–4 p.m. Pacific; later requests the next business day) and arranges care at a participating clinic. You may be asked to contribute toward the bill. For an emergency that can’t wait, go to a veterinarian right away.',
  verification_notes = 'Re-checked 2026-11-30 on the Get Help page: program active, approval depends on eligibility and available funding; contact (775) 841-7463, info@petsofthehomeless.org, 710 West Washington Street, Carson City, NV. The earlier evc@ address was replaced by the general address shown on the site.'
 where slug = 'pets-of-the-homeless-emergency-care' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: the site is current (© 2003–2026) but the home page still doesn’t list eligibility. Editor: read the “For Pet Owners” → Financial Assistance and Application pages and fill in eligibility and requirements before verifying.'
 where slug = 'the-pet-fund' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: campaigns are free to create; Waggle reviews each case and pays the animal hospital directly from the invoice; some pets get matching grants. No formal eligibility rules or fees stated. Crowdfunding — money depends on donors.'
 where slug = 'waggle-crowdfunding' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: up to $1,500 for acute conditions solved by one primary treatment; reviewed every two months, 2–3 weeks, so not for urgent needs. The guide doesn’t say whether applications are open. Species kept as dogs (the foundation is Camp Bow Wow’s); editor: confirm.'
 where slug = 'bow-wow-buddies-foundation' and status = 'unverified';

update public.financial_assistance_programs set
  website_url = 'https://www.livelikeroo.org/faq',
  application_url = 'https://forms.gle/cNwnCXMycn2hoP4Q7',
  source_urls = '{"https://livelikeroo.org/faq","https://www.livelikeroo.org/roo-team"}',
  verification_notes = 'Re-checked 2026-11-30: the foundation’s own page links its “Apply for help” form (added as the application link) and says it has granted over $1,000,000 since 2016 for pets with cancer. Amounts aren’t published.'
 where slug = 'live-like-roo-foundation' and status = 'unverified';

update public.financial_assistance_programs set
  phone = '1-844-874-7293',
  verification_notes = 'Re-checked 2026-11-30 via the NOMV resource page: ASAP gives up to $500 back toward amputation surgery for families in need; Rehab Fund (no income test), Gear Fund (harnesses) and a Rescue Fund for shelters. Phone from that page. Editor: confirm on tripawds.org/programs.'
 where slug = 'tripawds-foundation-asap' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: cats in Massachusetts; most awards $500 or less (up to $1,000), once per cat per calendar year, paid to an MRFRS-approved vet; 3–5 days to process; NOT for emergencies; not routine care or most chronic conditions. Phone 978-462-0760.'
 where slug = 'fars-program-massachusetts' and status = 'unverified';

update public.financial_assistance_programs set
  verification_notes = 'Re-checked 2026-11-30: credit card for pet care at participating providers (290,000+ locations); prequalification doesn’t affect your credit score; promotional financing subject to credit approval — read the Rates and Fees, including deferred interest. Borrowing, not a grant.'
 where slug = 'carecredit-veterinary' and status = 'unverified';

update public.financial_assistance_programs set
  application_requirements = 'Ask your clinic whether it accepts Scratch Pay. Checking your rate doesn’t affect your credit score; repayments may be reported to credit bureaus. A $15 down payment is due, late fees apply, and some 12- or 18-month loans have interest credited back if paid off within 6 months.',
  verification_notes = 'Re-checked 2026-11-30 on How it works: 12/18/24-month plans, $200–$10,000, APR 0–36%, $15 down payment, Scratch pays the vet directly. Borrowing, not a grant.'
 where slug = 'scratch-pay' and status = 'unverified';

-- ── Teaching hospitals: each now points at the hospital's own page (found on the university's
--    own site); the AVMA list stays as a second source. Phone numbers are left for the editor. ────
with h(slug, url, phone) as (values
  ('teaching-hospital-auburn-university', 'https://www.vetmed.auburn.edu/hospital', null),
  ('teaching-hospital-tuskegee-university', 'https://tuskegeevethospital.tuskegee.edu/sath/Small-Animal-Teaching-Hospital.html', null),
  ('teaching-hospital-midwestern-university', 'https://clinics.midwestern.edu/animal-health-institute/companion-animal-clinic', null),
  ('teaching-hospital-university-of-california-davis', 'https://www.vetmed.ucdavis.edu/vmth/', null),
  ('teaching-hospital-western-university-of-health-sciences', 'https://www.westernu.edu/pethealth/phc/', null),
  ('teaching-hospital-colorado-state-university', 'https://vetmedbiosci.colostate.edu/vth/contact/', null),
  ('teaching-hospital-university-of-florida', 'https://smallanimal.vethospital.ufl.edu', null),
  ('teaching-hospital-university-of-georgia', 'https://vet.uga.edu/hospital-and-primary-care/hospital/', null),
  ('teaching-hospital-university-of-illinois', 'https://vetmed.illinois.edu/hospital/veterinary-teaching-hospital/primary-care-dogs-cats/', null),
  ('teaching-hospital-purdue-university', 'https://vet.purdue.edu/hospital/small-animal/', null),
  ('teaching-hospital-iowa-state-university', 'https://vdl.iastate.edu/vmc/small-animal', null),
  ('teaching-hospital-kansas-state-university', 'https://www.vet.k-state.edu/vhc/', null),
  ('teaching-hospital-louisiana-state-university', 'https://lsu.edu/vetmed/veterinary_hospital/index.php', null),
  ('teaching-hospital-tufts-university', 'https://vet.tufts.edu/foster-hospital-small-animals/about', null),
  ('teaching-hospital-michigan-state-university', 'https://cvm.msu.edu/hospital/small-animal', null),
  ('teaching-hospital-university-of-minnesota', 'https://vmc.umn.edu/about/hospitals-and-clinics/lewis-small-animal-hospital', null),
  ('teaching-hospital-mississippi-state-university', 'https://vetmed.msstate.edu/clinics-locations/animal-health-center', null),
  ('teaching-hospital-university-of-missouri', 'https://vhc.missouri.edu/small-animal-hospital', null),
  ('teaching-hospital-cornell-university', 'https://vet.cornell.edu', null),
  ('teaching-hospital-north-carolina-state-university', 'https://hospital.cvm.ncsu.edu/services/small-animals/', null),
  ('teaching-hospital-the-ohio-state-university', 'https://vmc.vet.osu.edu/companion', null),
  ('teaching-hospital-oklahoma-state-university', 'https://vethospital.okstate.edu/', null),
  ('teaching-hospital-oregon-state-university', 'https://vetmed.oregonstate.edu/hospital', '(541) 737-4812'),
  ('teaching-hospital-university-of-pennsylvania', 'https://www.vet.upenn.edu/ryan', null),
  ('teaching-hospital-university-of-tennessee', 'https://vetmed.tennessee.edu/vmc/smallanimalhospital/', null),
  ('teaching-hospital-texas-a-m-university', 'https://vethospital.tamu.edu/small-animal/', null),
  ('teaching-hospital-virginia-maryland-college-of-veterinary-medicine-virginia-tech', 'https://vth.vetmed.vt.edu/small-animal-services.html', null),
  ('teaching-hospital-washington-state-university', 'https://hospital.vetmed.wsu.edu/small-animal/cats-and-dogs/', null),
  ('teaching-hospital-university-of-wisconsin-madison', 'https://uwveterinarycare.wisc.edu/small-animal/cats-and-dogs/', null)
)
update public.financial_assistance_programs p set
  website_url = h.url,
  phone = coalesce(h.phone, p.phone),
  source_urls = array[h.url, 'https://avma.org/education/accredited-veterinary-colleges'],
  verification_notes = 'Re-checked 2026-11-30: hospital page found on the university’s own website (listed first in Sources). Editor: open it, confirm it sees dogs and cats from the public (some services are referral-only), add the main phone number, then verify.'
  from h where p.slug = h.slug and p.status = 'unverified';

-- Colleges that teach through partner clinics and have no public small-animal hospital of their
-- own: retired (never shown). An editor can bring one back with "Needs checking".
update public.financial_assistance_programs set
  status = 'retired',
  website_url = 'https://vetmed.arizona.edu/why-arizona-cvm/about-cvm',
  source_urls = '{"https://vetmed.arizona.edu/why-arizona-cvm/about-cvm","https://avma.org/education/accredited-veterinary-colleges"}',
  verification_notes = 'Retired 2026-11-30: the college uses a distributed model — students train at partner clinics — so there is no university small-animal hospital for owners to contact.'
 where slug = 'teaching-hospital-university-of-arizona' and status = 'unverified';
update public.financial_assistance_programs set
  status = 'retired',
  website_url = 'https://www.depts.ttu.edu/vetschool/academics/dvm-program/community-based-clinical-year.php',
  source_urls = '{"https://www.depts.ttu.edu/vetschool/academics/dvm-program/community-based-clinical-year.php","https://avma.org/education/accredited-veterinary-colleges"}',
  verification_notes = 'Retired 2026-11-30: clinical training happens in community practices (no university teaching hospital for the public).'
 where slug = 'teaching-hospital-texas-tech-university' and status = 'unverified';
update public.financial_assistance_programs set
  status = 'retired',
  website_url = 'https://lmunet.edu/college-of-veterinary-medicine/about-cvm/facilities',
  source_urls = '{"https://lmunet.edu/college-of-veterinary-medicine/about-cvm/facilities","https://avma.org/education/accredited-veterinary-colleges"}',
  verification_notes = 'Retired 2026-11-30: no full-service small-animal hospital open to the public was found on the university’s site (it runs occasional free community pet clinics and large-animal care). Restore if that changes.'
 where slug = 'teaching-hospital-lincoln-memorial-university' and status = 'unverified';
