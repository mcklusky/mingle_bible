# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Young Single Adults (18+) in Ghana, both Church members and friends of the Church. The pilot is the Christiansborg Stake gathering place in Accra. They use it to find activities, register and check in, connect with friends, join groups and take classes.

Secondary users:
- Ward and stake YSA representatives and leaders: approvals, event management, QR check-in, reports, moderation.
- Institute teachers: courses, lessons and attendance.
- Platform admins.

Personas are in `../../Mingle Bible Docs/01-PRD.md` §4.

## Product Purpose
A mobile-first digital gathering place. It replaces scattered WhatsApp announcements, paper attendance lists and spreadsheets with one place for events, community, learning, faith and service activities, mentorship and personal development. Success means members find and attend more activities, newcomers feel welcomed, and organizers spend less time on admin.

## Positioning
It is built around the real YSA gathering place and the ward → stake → region structure. Access is tied to a gathering place. It is not an open social network and not a dating app: no matching, swiping or romantic features.

## Operating Context
- Low- to mid-range Android phones, about 360 px wide, often on expensive or unreliable mobile data. Pages, fonts and images must stay light.
- Leaders also use laptops for reports, approvals and editing.
- Delivered as a PWA (Next.js + Django REST API).
- Login is a one-time code sent by SMS or email.
- QR codes are used for event check-in.

## Capabilities and Constraints
Current routes:
- Feed: posts, reactions, birthdays, people you may know.
- Events: list, calendar, detail, registration and payments, photos, QR pass.
- Groups, messages and chat, notifications, search, profile.
- Learning: courses, lessons, quizzes, certificates.
- Mentors, career hub, service hours, family history, faith passport, AI study helper, feedback.
- Leader area: dashboard, analytics, approvals, events with edit and scan, listings, moderation, newcomers, service review.

Existing features, routes, API calls and authentication must keep working. Do not add new dependencies without a clear need.

## Brand Commitments
These are binding (confirmed 2026-12-08). Source: `../../Mingle Bible Docs/08-Brand-Guidelines.md`.

- Name: Mingle Bible. Tagline: "Connect. Grow. Belong."
- Use the original logo files only. Never redraw the logo, recolour it or put it in a circle.
- Colours: Navy `#0A2463` (primary), Orange `#FF6A00` (accent and key actions), Deep orange `#B04A00` (orange text on light backgrounds), Mist `#F6F7FB`, White, Slate `#3B4A6B`.
- Fonts: Montserrat for headings, Inter for body and UI.
- Voice: warm, simple English, speaking to "you". Friendly Ghanaian touches ("Akwaaba!") are welcome. Faith-friendly, never preachy.
- Visual inspiration (confirmed): the event-platform deck in `../../concept/`. Use its warm cream grounds, large confident headlines and bold organic orange shapes as mood only, within the brand above. Never copy its branding or content.

## Evidence on Hand
- Brand assets: `../../Mingle Bible Brand/`.
- Product docs: `../../Mingle Bible Docs/`.
- Demo data comes from `manage.py seed_demo`.
- There are no real testimonials, user counts or photos yet. Do not invent any.

## Product Principles
1. Mobile and low-data first. Every screen works well on a small Android phone with a slow connection.
2. Belonging over broadcasting. Make it easy to show up, meet people and welcome newcomers.
3. Leaders get practical tools with clear permissions, never more access than their role allows.
4. Safety and privacy by default for a young-adult community.

## Accessibility & Inclusion
Aim for WCAG 2.2 AA contrast and touch targets. Never use bright orange for small text on white. Support reduced motion. Some users may be low-literacy or reading in a second language, so use plain words.
