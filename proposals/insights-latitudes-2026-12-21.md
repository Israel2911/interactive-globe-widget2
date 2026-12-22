# Proposal: two US cards on the Insights page (from The Chronicle, Latitudes, 16 Dec 2026)

Status: proposed, waiting for review (guard rail 9: page code is not changed by agents).
Asked for by: Sunny, 21 Dec 2026.

## Data (already on this branch)

`public/insights/data/facts.json` gains two rows after `us_cs`:

- `us_jobs_lost` = 15,000: US jobs lost from the fall 2025 drop in new international students (about $2.1bn of GDP; living costs only, tuition excluded). Source: IMPLAN, via The Chronicle of Higher Education, Latitudes, 16 Dec 2026.
- `us_h1b_entry` = 58.4%: entry-level share of H-1B sponsorship petitions, fiscal 2025, down from 62.3%. Source: US Department of Labor data compiled by LandedOffer, via the same newsletter.

Context for the review: NAFSA/JB International put the 2025 loss higher, at 46,000 jobs and $3bn, because it counts tuition. IMPLAN counted 7,300 jobs and $1bn for the 2024 drop. The newsletter's "about 15% dip this fall" is an early estimate, so it is left out.

## Page change (not made; for review)

File: `public/insights/index.html`, section `id="usa"`, inside `<div class="gei-grid">`, after the "Maths & computer science" card (line 302). The same two lines go in the private Global Education Insights dashboard page, same section.

Why: the US section shows the enrolment drop but not what it costs or what it means for graduates looking for work after OPT.

```html
      <div class="gei-card" id="us-jobs"><p class="gei-label">US jobs lost from the 2025 drop in new students</p><p class="gei-big"><span data-draw="fig" data-fmt="num" data-source="facts" data-field="value" data-where="id=us_jobs_lost">—</span></p><p class="gei-sub">About $2.1bn of GDP, living costs only (IMPLAN); NAFSA's estimate with tuition is 46,000</p></div>
      <div class="gei-card" id="us-h1b"><p class="gei-label">Entry-level share of H-1B petitions, FY2025</p><p class="gei-big"><span data-draw="fig" data-fmt="pct1" data-source="facts" data-field="value" data-where="id=us_h1b_entry">—</span></p><p class="gei-sub">Down from 62.3%: fewer openings for new graduates</p></div>
```

`pct1` is the format the UK refusal card already uses (6.4%), so it should show "58.4%".
