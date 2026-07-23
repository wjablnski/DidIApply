# Spec 16 — More Site Adapters

**Status:** 🟢 Approved — implementation may begin
**Phase:** 19 (one PR per board)
**Backlog item:** [3.1](../backlog.md#tier-3--capture-reach-and-reliability)
**Depends on:** [Spec 02 §5](02-api-parse-job.md) (deterministic extraction), [Spec 03](03-extension-architecture.md)
**Related:** [Spec 17](17-capture-retry-queue.md), [Spec 18](18-duplicate-detection.md)

---

## 1. Goal

The extension captures three boards: **justjoin.it**, **pracuj.pl**, **LinkedIn**. That leaves most of
the Polish market uncovered — **NoFluffJobs**, **theprotocol.it**, **Bulldogjob**, **RocketJobs** —
plus **Indeed** and **Glassdoor**, which already have `content_scripts` match patterns in
[`manifest.config.ts`](../../extension/manifest.config.ts) and **no adapter behind them**.

*(Status 2026-07-23: all shipped except Glassdoor, whose match pattern was **removed** instead — its
markup cannot be obtained without circumventing bot protection, so no selector could be verified.
See [§6.3](#63-glassdoor-is-best-effort-and-may-be-dropped).)*

On an uncovered board the content script still runs and still tries JSON-LD, so the failure is not
"nothing happens" — it is worse: the capture succeeds with whatever the page happened to publish, or
it silently declines because `toDraft` could not find a title and a company. The user clicks Apply,
sees no toast, and learns not to trust auto-capture.

This spec covers **what an adapter must satisfy**, **how a board is triaged before one is written**,
and **the order the boards are done in**. It deliberately does not enumerate CSS selectors: selectors
are established against live markup at implementation time and recorded in the adapter's own header,
the way [`justjoinit.ts`](../../extension/src/content/extractors/adapters/justjoinit.ts) records
`verified against live markup 2026-07-21`. A selector written into a spec is stale before the spec is
merged.

---

## 2. The contract an adapter satisfies

```ts
export type SiteAdapter = (doc: Document, url: string) => Partial<ExtractedJobDraft>;
```

Rules, all of them already implied by the three that exist and none of them optional:

1. **Pure.** No `fetch`, no `chrome.*`, no `window` reads beyond the `doc` it is handed, no
   `Date.now()`. It is called with a `Document` built from a fixture in tests.
2. **Partial means partial.** Omit a key you could not read. Never write `null`, `''`, or a guessed
   value — `mergeDrafts` treats null and blank as a gap to be filled from JSON-LD, and an invented
   value would win over a real one.
3. **Never invent, never normalise away.** `description` is what the posting said. Salary is parsed by
   the shared [`parseSalaryText`](../../extension/src/content/extractors/dom.ts), employment facts by
   `contractTypeFromText` / `seniorityFromText` / `workModeFromText`. A board-specific vocabulary is
   handled by extending those helpers (with tests), not by a private mapping inside one adapter.
4. **Anchor on semantics, not on build output.** `h1`, `[data-testid]`, a `?companies=` filter link,
   a section heading's text. Hashed utility classes (MUI, Tailwind JIT) change on every deploy.
   Where a class is the only anchor available, use a substring match (`[class*="salary" i]`) and say
   so in the header comment.
5. **Register in one line.** [`registry.ts`](../../extension/src/content/extractors/adapters/registry.ts)
   maps host → adapter; the match must accept the apex **and** subdomains, lowercased.

---

## 3. Triage before writing: does this board need an adapter at all?

**JSON-LD covers some boards for free**, and the cheapest adapter is the one that is never written.
Before any selector work, on a real posting on the target board:

1. Look for a `JobPosting` JSON-LD block. If it exists, note **which fields it fills** — most boards
   that ship one omit salary, work mode and seniority, and some omit `url`.
2. Capture the posting through the existing pipeline and read `completeness`. That number is the
   honest measure of what is missing.
3. Write an adapter **only for the gap**, plus §3.1 below.

### 3.1 The one thing JSON-LD cannot do: arm the stale-block guard

Even a board whose JSON-LD is complete needs a **minimal adapter that reads `title` and `company`
from the rendered DOM**. [`extract.ts`](../../extension/src/content/extractors/extract.ts) passes
`renderedTitle` into `extractFromJsonLd` **only when the adapter produced both**, and that is the
veto that rejects a stale JSON-LD node left behind by an SPA navigation. Without it, the second job a
user opens on a client-routed board is captured as the first one — the exact bug justjoin.it's
adapter exists to prevent, and a capture that is confidently wrong is worse than one that fails.

So the floor for every board in this spec is: **title + company from the DOM**, whatever JSON-LD says.

**Amendment 2026-07-22 (theprotocol.it): some boards publish no `JobPosting` block at all.** This spec
was written assuming Tier 1 always contributes *something* and an adapter patches the remainder.
theprotocol.it disproves it — the only `application/ld+json` on a posting is a `BreadcrumbList`, so
`extractFromJsonLd` returns nothing and the adapter **is** the whole draft, `title` and `company`
included. Two consequences worth stating rather than rediscovering:

- The pipeline already handles this: when Tier 1 yields nothing, `extract()` falls back to
  `result(adapterDraft, 'adapter')`, and `toDraft` rejects the draft outright if the adapter did not
  supply both mandatory fields. Nothing new was needed in the orchestrator.
- **§3.1's veto has nothing to veto.** There is no stale JSON-LD node to reject, so the guard that
  matters on such a board is whatever *else* it caches across a client-side navigation — see §3.2.

**Amendment 2026-07-23 (RocketJobs): the veto compares two strings, so it must compare them in the
same alphabet.** A JSON string needs no HTML escaping, but boards escape it anyway: RocketJobs
publishes `"title": "Head of Brand &amp; Content"` for a page whose `h1` reads *Head of Brand &
Content*. Compared raw the two disagree, so a **fresh** block is discarded as stale and the posting
loses its dates, its salary and its description — silently, and only for jobs whose title contains an
ampersand, which is why it survives casual sampling.

The fix belongs in Tier 1, not in an adapter: `jsonLd.ts` decodes the handful of entities boards
actually write (`&amp;`, `&nbsp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`) out of the title, the
organisation name and the description, with `&amp;` substituted **last** so `&amp;lt;` survives as the
text it is. The general rule for future boards: *anything compared against the rendered DOM is
normalised to what the DOM would show* — today whitespace, case and entities.

### 3.2 Embedded SSR state is a legitimate source, and it goes stale the same way

**Added 2026-07-22 (theprotocol.it).**

A server-rendered board often ships its own hydration payload — `#__NEXT_DATA__` on Next.js Pages
Router, `window.__NUXT__`, an Apollo cache — carrying the posting as structured data that is strictly
better than the prose the page prints. theprotocol.it renders its dates as "od: 22 lipca 2026" but
publishes `dateOfInitialPublicationUtc` as an ISO instant, which is the difference between the
Ghostbuster's age heuristic guessing from a phrase and knowing.

Reading it is allowed, under one condition. **The payload is the SSR state of the page that was first
loaded and the framework does not refresh it on a client-side route change** — browse from one offer
to the next and it still describes the first. That is exactly the §3.1 stale-block hazard in a
different container, so it gets the same answer, sharpened: **use the payload only when it proves it
describes the posting currently open** — an exact identity check against the URL (theprotocol.it's
offer id appears verbatim in the path), never a heuristic, and never a substitute for the DOM on a
field the DOM renders. One structured source per field, chosen deliberately; two half-maintained
paths over the same field is how a board ends up capturing a mix of two postings.

---

## 4. Signals, not just fields

The ghost score is only as good as what the content script scrapes alongside the draft.
[`domScanner`](../../extension/src/content/domScanner.ts) collects `postedDateText`,
`applicantCountText` and `repostHint`; [`heuristics.ts`](../../src/features/ghostbuster/heuristics.ts)
already parses both Polish and English date phrasings.

Each board's PR adds its signal anchors **or explicitly records that the board publishes none**. A
board with no posted-date text and no `datePosted` cannot be scored for staleness, and that is a fact
worth writing down rather than a gap someone re-investigates in six months.

**Observed 2026-07-22 (Bulldogjob) and 2026-07-23 (RocketJobs): "none", twice.** Neither board
publishes a posted-date phrase, an applicant count or a repost marker in the rendered text of any
sampled posting — `domScanner` finds nothing there, and that is the finding, not an omission to
revisit. Two boards in a row make it worth stating plainly: **"no signals" is the common case on a
board that publishes real JSON-LD dates**, and the ghost score is no worse for it — §3's tiers already
put `datePosted` / `validThrough` ahead of a phrase scraped out of prose. Signals earn their keep on
the boards that publish *no* structured date, which is where to spend the effort looking.

RocketJobs adds one trap worth the sentence. The one date-like badge on the
page ("Nowa") appears **only on the recommendation tiles** (§6.5), never on the posting's own card, so
reading it would have dated a stranger's posting. Staleness is scored from JSON-LD's real
`datePosted` / `validThrough`, which this board does publish.

**Observed 2026-07-23 (Indeed): "none" a third time — but for a different reason, and the reason is
the interesting part.** Indeed *has* the signals. Its embedded page payload carries
`"age":"30+ dni temu"` and `"applicants":null` for the posting on screen. Neither reaches the DOM: a
`TreeWalker` over every text node of all three sampled postings finds no posted-date phrase, no
applicant count and no repost marker anywhere. So `domScanner` correctly reports nothing, and the
board still counts as "publishes none" for §4's purposes.

The temptation is to reach into the payload for them, and the answer is no — twice over. §3.2 permits
an embedded SSR blob only for facts the DOM does not render **and** under an identity check tying the
blob to the posting in the URL; the age string here is *coarser* than the `datePosted` Indeed already
publishes in its JSON-LD (`"30+ dni temu"` versus an ISO instant), so it would replace a good fact
with a worse one. And a signal exists to feed the heuristics on boards with **no** structured date —
mining one out of a payload on a board that publishes a real `datePosted` is effort spent where §4
says it is not worth spending.

---

## 5. Manifest changes are permission changes

Adding a board means adding a `content_scripts[].matches` pattern. Two constraints:

- **Scope the pattern to job pages** where the board's URL structure allows it (`/jobs/*`,
  `/praca/*`), the way LinkedIn is already scoped to `https://*.linkedin.com/jobs/*`. A whole-origin
  match makes the extension's install prompt read as "read and change all your data on this site" for
  a site the user mostly browses for other reasons.
- **`host_permissions` stays as it is.** The extension's only network target is `/api/parse-job`
  (Spec 03 §2). A new board never adds a host permission — the content script reads the page it is
  already injected into.

Indeed and Glassdoor already have match patterns, so for them this step is a no-op and the adapter is
the whole change. *(Superseded, and by both boards. For Indeed it was not a no-op but a **narrowing**
— see the 2026-07-23 amendment below. For Glassdoor it was a **removal** — see §6.3. In neither case
did an existing pattern turn out to be a free head start; both were unbacked claims that the adapter
work is what let us evaluate.)*

> **Amendment 2026-07-22 (theprotocol.it): one posting can have more than one URL shape, and the
> shape you sampled is the one you will miss.**
>
> Selector work is done by opening postings from the board's own listing, so every sampled URL comes
> out of the same template. theprotocol.it links its listings to
> `/szczegoly/praca/<slug>,oferta,<id>` — but the *same* posting is also served at
> `/praca/<slug>,oferta,<id>`, a distinct route (no redirect between them, and served by the Next root
> entry rather than `/szczegoly/praca/[[...slug]]`) with identical markup. That second shape is what
> shared and externally-referred links carry, so a pattern for only the first ignores exactly the
> links a user is *sent* — and the failure is total and silent: no content script, no badge, no
> capture, nothing in the popup, and no error anywhere to notice.
>
> So the triage in §3 gains a step that costs a minute: **before writing the match pattern, open a
> posting the way a user arrives at one** — a shared link, a search-engine result, an email — and
> compare the path to the one the board's own listing produces. Cover every shape found.
>
> Where a second shape sits on a path prefix the board also uses for listings (`/praca/*` is both a
> posting and a city-listing prefix here), scope the pattern to the board's **posting-URL grammar**
> instead of the prefix: `/praca/*,oferta,*` claims postings and not the listings above them, which is
> the same permission-minimising intent as the first bullet, expressed in the board's own vocabulary.

> **Amendment 2026-07-22 (Bulldogjob): where the manifest cannot express the grammar, the adapter
> must.**
>
> A `matches` pattern has one wildcard form, so a grammar the wildcard cannot describe cannot be
> expressed there at all. Bulldogjob serves postings at `/companies/jobs/<id>-<slug>` and its filtered
> listings at `/companies/jobs/s/<filters>` — the narrowest pattern covering every posting,
> `/companies/jobs/*`, necessarily claims the listings too. That is the floor, not a mistake to fix
> in the manifest.
>
> The adapter then enforces the grammar itself and returns `{}` on anything else — one regex against
> the URL, before it touches the DOM. On today's markup a listing would be rejected downstream anyway
> (its `h1` is the board's page heading and `toDraft` needs a company), but that is an accident of the
> current design, not a guarantee; the URL check is the part that stays true after a redesign.
>
> Second point, from the same board: **one board can live on two domains.** Bulldogjob serves Polish
> on `.pl` and English on `.com` with identical paths, cross-linked by `hreflang`, and its own JSON-LD
> `@id` always names `.com`. Covering one domain leaves half its postings — and every link the board
> itself publishes — uncovered. Both domains get a pattern, and the registry maps both hosts to the
> **same** adapter module, never a copy.

> **Amendment 2026-07-23 (Indeed): a match pattern can be *narrowed*, and dropping a surface you could
> not verify is the permission-minimising choice, not a regression.**
>
> Indeed had `https://*.indeed.com/*` from Phase 5 — a whole-origin claim written when no adapter
> existed to justify it. Landing the adapter narrowed it to `https://*.indeed.com/viewjob*`, which is
> the route that was actually verified. This is the first time a board's pattern got *smaller* while
> its support got *larger*, and it is the shape this section has been arguing for since its first
> bullet: the pattern describes what we have checked, not what we hope works.
>
> What that costs is real and is recorded rather than glossed. Indeed serves the same posting twice:
> at `/viewjob?jk=<id>`, and inside a **side pane** on the search results page at `/jobs?vjk=<id>`,
> which swaps postings client-side without a document load. The pane was not sampled (§6.2), and it is
> the worst case for a blind pattern: the board's JSON-LD carries **no `url`**, so §3.1's
> `describesOtherPosting` check has nothing to compare and the *only* guard against a stale block
> after an in-page swap is the rendered-title veto — which needs an adapter whose title anchor has
> been verified **in the pane**, and ours has not. Claiming the route unverified would mean silently
> capturing whichever posting the block happened to describe. Losing a capture surface is the cheaper
> failure.
>
> The general rule: **where a board's own structure cannot catch a stale capture, an unverified
> surface is not claimed.** Restoring it is one line in the manifest once the pane can be sampled, and
> the manifest comment says so, so this is a deferral with an address rather than a decision to
> rediscover.
>
> A second, smaller point: `*.indeed.com` matches the bare `indeed.com` too, so one pattern covers
> every country subdomain the board runs (`pl.`, `uk.`, `www.`) — but that is the **manifest's**
> reach, not the registry's. The registry dispatches on hostname alone, so the adapter re-checks the
> `/viewjob` + `jk` grammar itself, exactly as Bulldogjob's and RocketJobs' do.

---

## 6. The boards, in order

Ordered by Polish-market share against the effort each one costs, with the honest ones last.

| # | Board | Why here | Expected shape |
| --- | --- | --- | --- |
| 1 | ~~**NoFluffJobs**~~ ✅ | The largest uncovered Polish IT board; salary is mandatory on it, which is exactly the field JSON-LD tends to drop | Shipped 2026-07-22 — and salary was indeed the field JSON-LD got wrong: `baseSalary` is a **point value on an arbitrary period** (`340000 / Year` for a 20 000 – 28 333 / month job), which needed a new rule in `extract.ts`, not just an adapter ([change log](../changes/2026-07-22-phase-19-nofluffjobs-adapter.md)) |
| 2 | ~~**theprotocol.it**~~ ✅ | Pracuj Group's IT board; the pracuj.pl adapter's helpers and vocabulary largely transfer | Shipped 2026-07-22 — and it was **not** thin: the board publishes **no `JobPosting` JSON-LD**, so the adapter is the entire draft (§3 amendment), and its SSR payload gave the repo's first Tier-2 `postedAt` under the §3.2 guard ([change log](../changes/2026-07-22-phase-19-theprotocol-adapter.md)) |
| 3 | ~~**Bulldogjob**~~ ✅ | Smaller but well-structured; salary and stack are first-class | Shipped 2026-07-22 — "well-structured" held for the *data* and not for the *DOM*: the board ships no `data-test` vocabulary and every class is Tailwind or build-hashed, so only `h1` and the company link are anchorable and everything else comes from `#__NEXT_DATA__` (§3.2). Its JSON-LD commits the blend §6.1 forbids ([change log](../changes/2026-07-22-phase-19-bulldogjob-adapter.md)) |
| 4 | ~~**RocketJobs**~~ ✅ | Same operator and near-identical shell as justjoin.it | Shipped 2026-07-23 — verified, and the answer was **separate module**: the shell transfers (`h1`, the `?companies=` employer link, build-hashed MUI classes) but the *vocabulary* does not, because this is a non-IT board printing "Pełny etat" / "Starszy specjalista / Senior" / "Praca hybrydowa" where justjoin.it prints "B2B" / "Senior" / "Hybrid". It also renders **other postings' chips on the page** (§6.5) ([change log](../changes/2026-07-23-phase-19-rocketjobs-adapter.md)) |
| 5 | ~~**Indeed**~~ ✅ | Match pattern exists, adapter does not; aggregator, so postings are frequently syndicated | Shipped 2026-07-23 — the match pattern existing turned out to be the problem: it claimed the whole origin, and landing the adapter **narrowed** it to the one route verified (§5 amendment). Verified against **3 postings only** — the board's bot protection ends a sampling run, and that cap is stated rather than papered over. Its JSON-LD is good and needed two board-independent Tier-1 fixes, both of which make Tier 1 *decline* rather than guess ([change log](../changes/2026-07-23-phase-19-indeed-adapter.md)) |
| 6 | ~~**Glassdoor**~~ ❌ | Match pattern exists, adapter does not | **Dropped 2026-07-23**, which is the outcome §6.3 pre-authorised. Not "the markup is unstable" but "there is no markup": every route answers a non-browser client with a 403 security wall and robots.txt disallows the posting paths, so no selector could be verified and none could ever be re-verified. The whole-origin match pattern is **removed** ([change log](../changes/2026-07-23-phase-19-glassdoor-dropped.md)) |

### 6.1 Salary blocks that differ per contract type

Several Polish boards publish two ranges for one posting — one for B2B, one for an employment
contract. **Never mix them.** Take the block the page presents first (the default the board itself
chose) and set `contract_type` from *that same block*, or take neither. A `salary_min` from the UoP
range and a `salary_max` from the B2B range is a number that appears nowhere on the page, and the
detail dialog presents extracted fields as a record of what was published (Spec 11).

**Amendment, 2026-07-22 (NoFluffJobs).** The same "a number that appears nowhere on the page" failure
turned out to have a second cause, and it is not the adapter's to fix. A board may publish a
`baseSalary` that **collapses a range to one figure on a period of its own choosing** — NoFluffJobs
ships `340000 / Year` for a posting its page headlines at *20 000 – 28 333 PLN monthly*. Because
`mergeDrafts` gives Tier 1 priority field by field, the adapter's correct range is discarded as a
non-gap and the wrong figure reaches the card.

So `preferRenderedRange` in [`extract.ts`](../../extension/src/content/extractors/extract.ts) is the
first exception to Tier-1 primacy (§6.4 is the second): when JSON-LD's salary has `salary_min === salary_max` and the
adapter read a genuine range off the rendered page, the rendered range wins — taken **whole** (min,
max and currency together), so the two sources are never interleaved. A JSON-LD block carrying a real
range is untouched, and the rule cannot fire when the adapter itself read a single figure.

This changes nothing for adapter authors: keep obeying §2 — read the range the page renders, omit what
you cannot read. The exception lives in the orchestrator precisely so no adapter has to know about it.

**Observed 2026-07-22 (theprotocol.it).** The multi-block case this section was written for is real:
3 of 6 sampled postings render two contract blocks (`umowa o pracę` + `umowa zlecenie`; `B2B contract`
+ `contract of employment`), and the board marks them itself with `data-is-single="false"`. The rule
holds as written — the first block, whole. It also sharpens one detail: anchor on the **block**, not
on the widget that wraps every block. A `querySelector` scoped to the wrapper falls through to the
*second* contract's name the moment the first block omits a field, which is precisely the blend §6.1
forbids, arrived at by accident.

A second period trap, the mirror of the NoFluffJobs one: theprotocol.it states the period next to the
figures ("/ mies.", "/ mth."). Where a board does that, an adapter **accepts only a monthly figure**
and omits the salary otherwise. `ExtractedJobDraft` has no period field, so an hourly rate written
into `salary_min` renders a number the posting never showed — the same defect, self-inflicted.

**Amendment 2026-07-22 (Bulldogjob): the board itself commits the blend this section forbids.**

Bulldogjob renders one posting with a B2B block at *135 – 165 PLN / hour* and an employment block at
*13 000 – 22 000 PLN / month*, and publishes a `baseSalary` of **13 000 – 26 400 / month**: the
minimum of the second block and the maximum of the first, converted at 160 h. It is a real range, in
the right currency, on the right period, and it appears on the posting nowhere. So the rule this
section states for adapters has to be enforced *against the board* too, and by the same mechanism as
the NoFluffJobs collapse — the adapter cannot do it, because `mergeDrafts` discards its correct range
as a non-gap before anyone sees it.

Rather than a third exception, this became a **second trigger inside `preferRenderedRange`**, whose
rule is now stated once: *the salary we save has to be a range the posting actually shows.* The
rendered range wins when Tier 1 is either **collapsed** to a point (NoFluffJobs) or **shares exactly
one endpoint** with it (Bulldogjob) — the fingerprint of a blend, since agreeing on one end and
departing on the other is what mixing two blocks produces. Two ranges that agree fully need no help;
two that share *neither* endpoint are a flat disagreement where nothing is proved, and Tier 1 keeps
the field. The exception count stays at two (this and §6.4), deliberately.

**Refinement (same board): "the first block the page presents" means the first block the schema can
represent.** On that posting the first rendered block is the hourly one, which the paragraph above
requires an adapter to skip. Strict first-block-or-nothing would then omit the salary entirely — and
leave the board's blended figure standing, because `preferRenderedRange` has nothing to replace it
with. So a block on a period the draft cannot express is **not a choice passed over, it is not a
candidate**: the adapter reads the first *representable* block, whole, contract type included. Where
this matters there is exactly one candidate left, so nothing is being chosen between and nothing is
mixed.

**Amendment 2026-07-23 (Indeed): the monthly rule was only ever enforced against adapters. Tier 1
needed it too — and there it is not an exception, it is a decline.**

Three paragraphs above, this section tells adapters to omit a salary quoted on any period but a month,
because `ExtractedJobDraft` has no period column and an hourly rate in `salary_min` is a number the
posting never showed. Tier 1 was never held to that rule, and on a board that states the period in
its JSON-LD (`unitText`) it produces exactly the defect the rule exists to prevent — with the added
insult that, being a non-gap, it also suppresses the correct figure the adapter read.

So `parseSalary` now **returns nothing when the block states a period other than a month**, currency
included (a `PLN` code lifted off a yearly figure would otherwise outrank the currency the adapter
actually read). An unstated period is still taken as monthly, which is what every sampled board meant
by it.

This is deliberately *not* a third exception to Tier-1 primacy. `preferRenderedRange` and
`preferRenderedDescription` (§6.4) are exceptions because they let a rendered value **overrule** a
JSON-LD value that exists. This does the opposite: Tier 1 declines to state a number it cannot
represent, so the field becomes an ordinary gap and the normal merge fills it. The same shape covers
the sibling case Indeed provided — a multi-valued `employmentType` naming two contract types the enum
can tell apart (`["FULL_TIME","CONTRACTOR"]`) yields **no** `contract_type`, because taking the first
one that maps records a choice the employer did not make. Prefer this shape to a new exception
whenever the fix can be expressed as "Tier 1 has nothing valid to say here".

On Indeed the `source_url` is Indeed, the company's own careers page is elsewhere, and the same role
is very likely already on the board from another site. Two consequences, both handled outside this
spec: `isCompanyDomainMismatch` already skips known job-board hosts (Indeed is in `JOB_BOARD_HOSTS`),
and the duplicate this creates is [Spec 18](18-duplicate-detection.md)'s problem, not the adapter's.

**Verified 2026-07-23 (Indeed), plus three findings the aggregator model predicts and one it does
not.**

*The sample is three postings.* Indeed's bot protection interrupts a sampling run, and nothing in this
repo works around it (§6.3's principle applies to every board, not only Glassdoor). So the anchors
were verified across three postings and a listing page, and every claim in the adapter header is
scoped to that. Three is thin, and saying so is part of the finding: the anchors chosen are the ones
that held on all three (`h1`, `[data-testid="inlineHeader-companyName"]`, `#jobDescriptionText`,
`#salaryInfoAndJobType`, `#applyButtonLinkContainer`), and the fields that varied were left to Tier 1
rather than guessed at from one observation.

*The JSON-LD is good, and gets exactly two things wrong — both of which are the aggregator's nature.*
It carries title, company, description, `datePosted`, a monthly `baseSalary` and `TELECOMMUTE`, so
Tier 1 owns the draft on this board and the adapter is a gap-filler. What it gets wrong, it gets wrong
because it syndicates: a posting whose page offers three forms of contract is published as
`employmentType: ["FULL_TIME","CONTRACTOR"]`, and a salary is published with an explicit
`unitText` on whatever period the *source* quoted. Both fixes live in Tier 1, not in the adapter, and
both take the same form — **when JSON-LD states something the draft cannot represent, Tier 1 declines
the field** rather than picking a value, which turns it into an ordinary gap `mergeDrafts` lets the
adapter fill. Neither is an exception to Tier-1 primacy; the count stays at the two in §6.1 and §6.4.

*And one finding the model does not predict: `validThrough` can be **generated at render time**.*
Indeed's three sampled postings each carried a `validThrough` that tracked the page's own load time to
the second, with a constant +1 h offset — three loads, three different values, the same offset. It is
not a date the employer set; it is `now + 1h` written into a required field. Consequences: the
Ghostbuster's expiry heuristic learns nothing from it (a posting fetched today always looks valid),
and — worse — a *re-*capture of the same job would show a "fresher" expiry than the first. This is
**recorded, not mechanised.** Detecting a synthesized timestamp needs two observations of one posting
minutes apart, which the capture pipeline does not have and should not acquire; the existing scoring
already leans on `datePosted` (real here) and the derived silence timer (Spec 10), neither of which
this touches. The next author gets the fact instead of the surprise.

*The side pane at `/jobs?vjk=<id>` was not sampled* and is deliberately out of scope — see the §5
amendment for why the missing `url` in Indeed's block makes that a capture-the-wrong-job risk rather
than a merely-untested one.

### 6.3 Glassdoor is best-effort and may be dropped

Glassdoor gates postings behind a login wall and runs aggressive bot detection, and its markup is
obfuscated and changes often. The content script runs **in the user's own session**, so it sees
exactly what the user sees and nothing in this repo circumvents anything — but an adapter built on
obfuscated markup rots fastest and we have no rot detection until [backlog 4.2](../backlog.md).

Decision: attempt it **last**, timebox it, and if the markup yields nothing stable, **remove the
match pattern** rather than ship an adapter that silently degrades. Shipping a board we cannot keep
working is a worse promise than not listing it.

> **Outcome 2026-07-23: the pattern is removed.** The timeboxed attempt did not reach the question of
> whether the markup is stable, because **no markup could be obtained at all**. Every posting and
> listing route — `/Job/…`, `/job-listing/…`, `glassdoor.pl` (which redirects to `.com`) and the
> origin root — answers a non-browser client with a **403 "Security | Glassdoor"** page, and the
> board's `robots.txt` disallows `/jobview/`, `/partner/` and parts of `/job-listing/` and `/Job/`.
> Nothing here works around either, and that is not a limitation to route around: it is the answer.
>
> **What is *not* being claimed:** that the content script would fail for a real user. It might work
> fine — it runs in the user's own logged-in session and would see exactly what the user sees. The
> claim is narrower and sufficient: **no selector in an adapter could be verified, and none could be
> re-verified when the board changes** (§9), so anything shipped would be a guess maintained by
> nobody. Under §5's rule — an unverified surface is not claimed — the whole-origin pattern goes.
>
> One smaller consequence worth stating. Without an adapter there is no rendered-title veto, so on a
> client-routed board like this one a surviving content script would be *actively* wrong after an
> in-page navigation (§3.1), not merely thin — leaving the pattern in place was never the neutral
> option.
>
> **Second blocker, reported by the user the same day, and the decisive one: the board does not change
> its URL between postings.** On `/Job/index.htm`, selecting a different offer re-renders the pane and
> the address bar does not move. Job identity in this product **is** the URL — `uniq_jobs_user_url` is a
> unique index on `(user_id, url)` ([Spec 01](01-database-schema.md)) and `/api/parse-job` maps the
> collision to `duplicate_job` ([Spec 02](02-api-parse-job.md)). So on that page the first save lands
> and **every later one is rejected as a duplicate**, and the single card that does exist links back to
> a search page rather than to a job. This is not a markup problem and **a perfect adapter would not fix
> it**: §3.1's veto stops the *wrong content* being saved, but here even correct content is stored under
> a URL that identifies nothing. Generalised: **a board whose postings do not each have a URL cannot be
> supported by this architecture** — check that before sampling any future board, because it is cheaper
> to check and it is disqualifying on its own.
>
> Consequently `glassdoor.com` was **removed** from `JOB_BOARD_HOSTS`
> ([heuristics.ts](../../src/features/ghostbuster/heuristics.ts)). The earlier draft of this section kept
> it, on the grounds that the list is about company-domain mismatch rather than capture — true, but the
> entry is unreachable: heuristics run only on extension captures (a hand-entered job is stored with
> `ghost_score` 0 and no reasons, [Spec 11](11-manual-job-entry.md)), and the extension no longer
> captures there. The same sweep found the list was **missing all five boards Phase 19 shipped**, so
> every capture from them carried a false `company_domain_mismatch`; the list now mirrors the manifest,
> and that requirement is written at its definition.
>
> Restoring Glassdoor would need **both** blockers gone: markup that can be sampled without
> circumventing anything, *and* a per-posting URL.

### 6.4 A JSON-LD `description` is usually a fragment of the posting

**Added 2026-07-22 (NoFluffJobs), after a user reported saved jobs missing most of their text.**

A board renders a posting as *several* sections — an offer description, requirements, daily tasks,
recruitment steps — and publishes **one of them** as `JobPosting.description`. NoFluffJobs ships the
"Opis oferty" section and nothing else; on one sampled posting it ships the **job title** as the
description, and on another there is no "Opis oferty" section on the page at all. Merged field by
field, Tier 1's fragment is a non-gap, so the adapter's fuller reading is discarded and the user saves
a job whose requirements and responsibilities are simply gone.

Two rules follow, one per layer:

**For adapters.** A posting's description is **every section the board marks as posting content**, in
document order, headings kept — not the section that happens to be named "description", and not a
hand-picked subset. Which sections are worth reading is the employer's call, not ours (Spec 11 again:
extracted fields are a record of what was published). Anchor on the board's own section contract, skip
a section already covered by an outer match, and strip UI chrome (translate toggles, off-screen
tooltips) from a **clone** — `doc` is the live page and an adapter is pure (§2 rule 1).

**And one thing that is never posting content.** Boards are starting to render their own
model-generated précis of the offer next to it — theprotocol.it prints "Podsumowanie wygenerowane
przez AI" above every posting. It is not what the employer published, and this pipeline is
deterministic by design (Spec 02); capturing it would put a third party's summary in a field the
detail dialog presents as the posting's own words. Excluded, and named in the adapter header so the
next author does not have to work out why the block is skipped.

**For the orchestrator.** `preferRenderedDescription` is the second and last exception to Tier-1
primacy, and like the first it fires only where the rendered page is *provably* the fuller source —
when Tier 1's description **adds nothing**: it appears verbatim inside the rendered text, or it is
nothing but the posting's own title. Where the two texts genuinely differ, neither is provably fuller
and Tier 1 keeps the field. Comparison ignores whitespace, which is the only thing the two
serialisations disagree about (`stripHtml` makes every tag a space; `blockText` breaks on block tags).

### 6.5 A posting page shows other postings' facts too

**Added 2026-07-23 (RocketJobs).**

Boards fill the space below a posting with "similar offers" — RocketJobs renders a carousel of them,
and its tiles carry the **same chips in the same vocabulary** as the posting's own card. A
document-wide chip lookup therefore has ~11 candidates per field on a typical page, and the failure is
silent and specific: a posting that omits one of its own chips borrows a **stranger's** value for that
field, while every posting that states all of them looks perfect.

So: **every field an adapter reads by pattern rather than by a unique anchor must be scoped to the
posting's own block first.** Three rules follow from doing it on a board that makes it hard:

- **Scope by structure when nothing else is left.** Containment in a link is not a scope — a tile's
  `<a>` can be an absolutely-positioned *sibling* of its text, so the tile's chips have no anchor
  ancestor. Where the classes are build-hashed and there are no `section`/`article` elements, the
  route left is to walk **up** from a unique anchor (the `h1`) and stop at the first ancestor that
  carries a field only the posting's own card has.
- **Bound the climb at both ends.** A depth bound alone is not enough: `<body>` contains the carousel
  too, so an unbounded walk "finds" a card on any page whose `h1` sits shallow — the same defect
  reached from above. Stop at `body`, and at a depth generously above the observed one.
- **A failed scope reads nothing.** If the card cannot be located, the only chips on the page belong
  to someone else, so the adapter reads **none** of them rather than falling back to a document-wide
  lookup. A gap is worth more than a stranger's facts, and Tier 1 still supplies what it has.

The synthetic case proving the neighbouring postings are never read belongs in the fixture (§8):
trim one real tile into it, chips contradicting the posting's own, and assert each field is *not* the
tile's value.

---

## 7. Adapters rot, and today we would not know

A board redesigns, the adapter returns `{}`, JSON-LD fills what it can, and captures quietly get
worse. Nothing alerts. `completeness` is computed and sent on every request and **nothing reads it
server-side** — that is the hook, and it is [backlog 4.2](../backlog.md) (observability), not this
phase.

Stated here so it is not discovered as a surprise: **the more boards we add, the more valuable 4.2
becomes**, because rot probability scales with the number of adapters. This spec does not block on
it; it raises 4.2's priority once Tier 3 lands.

---

## 8. Testing (the 85% gate applies)

Per [Spec 05](05-testing-strategy.md), adapters are pure logic and therefore **not** exempt.

- **Fixtures.** A trimmed HTML snapshot per board under
  `extension/src/content/extractors/adapters/__fixtures__/<board>.html`, cut down to the subtree the
  adapter reads. Trimmed, not a full page dump: a 2 MB fixture is unreviewable and its diff tells
  nobody anything. Strip anything user-identifying from the snapshot before committing it.
- **Per-board cases:** title, company, salary (including the two-range case in §6.1 where it
  applies), description, contract type, seniority, work mode, and **a posting missing every optional
  field** — which must return a partial draft, not throw and not fabricate.
- **Merge behaviour:** at least one board asserts end-to-end through `extract()` that JSON-LD wins
  per field and the adapter fills the gaps, and one asserts the §3.1 veto — a stale JSON-LD block
  whose title disagrees with the rendered `h1` is rejected.
- **Registry:** host matching covers apex, `www.`, and an unrelated host returning `null`.

## 9. Definition of done (per board PR)

- [ ] Adapter module with a header comment naming the anchors and the **date the markup was verified**
- [ ] Registry entry; manifest `matches` scoped to job pages (if the pattern is new)
- [ ] Signal anchors wired, or a comment recording that the board publishes none (§4)
- [ ] Colocated `.test.ts` with a trimmed fixture; coverage gate green
- [ ] `npm run typecheck` (covers the extension) and `npm run build:ext` clean
- [ ] One board per PR — the backlog's own framing, and it keeps each fixture reviewable
