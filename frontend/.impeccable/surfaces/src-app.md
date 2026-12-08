---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: []
---

Scope: the whole authenticated app shell and every route under src/app (Operate mode), plus login/onboarding and the public text pages.
Audience/job: YSA members on low/mid Android phones find, join and check in to events, post, chat, learn. Leaders approve, scan, report on laptops and phones.
Constraints: brand binding (navy #0A2463, orange #FF6A00, deep orange #B04A00, mist #F6F7FB, slate #3B4A6B, Montserrat + Inter, original logo). Keep every route, API call and workflow. No new dependencies. Light (brand) is the default theme; dark stays available.

## Direction contract
THESIS: Every event you join is a pass you carry. The app is a calm, light, navy-and-white workspace whose one loud thing is the pass: a stub with a notched tear line, a wristband colour, a badge at the door. Refuses the grey Facebook clone with gradient icon badges.
OWN-WORLD: Mist ground, white cards with a soft navy-tinted shadow, a navy app bar and sidebar, one orange action per screen with navy text, deep-orange small labels, wristband colour bars for event type and status, Montserrat ExtraBold headings, Inter UI, tabular figures.
STORY: The member opens the app, sees their next pass and checks in with one tap. They browse what's coming, join groups and classes, and talk to friends. Leaders get dense, quiet tools.
FIRST VIEWPORT: a navy 56px top bar (logo, search, QR, notifications). A greeting in Montserrat 24px. "Your next pass" as a stub card: a navy date stub on the left, a dashed tear with punched notches, then a body with a band, title, place, "x of y going" and an orange Check in button. "Coming up" as compact stub rows with a left wristband bar, a date chip and a right-aligned count. A white bottom tab bar with the orange active tab. On desktop, a navy sidebar replaces the tabs.
FORM: ticket-stub event cards plus a lanyard QR badge as the signature move. Candidate 6 of 7 on the ordered list. seed:29344d523514676e
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
Raises: destructive actions isolated and outlined (console); one orange active item per screen (catalog sleeve); current step orange, done navy, future outlined (transit); right-aligned tabular times (j-card); agendas as one vertical line (labanotation); dense leader tables (datamatics).
