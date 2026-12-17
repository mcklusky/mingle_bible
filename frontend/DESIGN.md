---
name: Mingle Bible
description: A calm navy-and-white app for young single adults to find, join and check in to gatherings; every event you join is a pass you carry.
colors:
  canvas: "#f6f7fb"
  surface: "#ffffff"
  mist: "#edf0f7"
  line: "#dde2ec"
  ink: "#0e1b3d"
  slate: "#3b4a6b"
  navy: "#0a2463"
  navy-soft: "#16348a"
  orange: "#ff6a00"
  orange-deep: "#b04a00"
  band-green: "#1f7a5c"
  band-plum: "#6b3fa0"
  red-300: "#b91c1c"
  emerald-300: "#047857"
typography:
  display:
    fontFamily: "Montserrat, Inter, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Montserrat, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.4
  title:
    fontFamily: "Montserrat, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.375
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
  stub-numeral:
    fontFamily: "Montserrat, Inter, system-ui, sans-serif"
    fontSize: "1.9rem"
    fontWeight: 800
    lineHeight: 1
    fontFeature: "tnum"
rounded:
  sm: "8px"
  control: "12px"
  card: "16px"
  badge: "22px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  row: "12px"
  md: "16px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.navy-soft}"
  button-accent:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.navy}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.mist}"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.red-300}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.slate}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  chip-active:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    rounded: "{rounded.pill}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "16px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "48px"
  date-stub:
    backgroundColor: "{colors.navy}"
    textColor: "{colors.surface}"
    typography: "{typography.stub-numeral}"
    width: "76px"
  badge-live:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
---

# Design System: Mingle Bible

## Overview

**Creative North Star: "The Gathering Pass"**

Every event a member joins becomes a pass they carry. The app is a calm, light workspace: a cool mist ground, white cards with a soft navy-tinted lift, a navy app bar, and dark navy text. Against that quiet field the one loud object is the pass itself: a navy date stub, a dashed tear line with punched notches, a short wristband stripe that names the kind of gathering, and at the door a lanyard badge carrying the member's QR code.

Density is comfortable on member screens (44px touch targets, 16 to 20px card padding, one column up to 768px wide) and tighter on leader tools, where tables of right-aligned tabular figures carry the work. Colour is rationed: navy does the ordinary work, orange appears once per screen for the action that matters, and the wristband palette is reserved for event kind. Light is the brand default; a navy-charcoal night mode exists with the same orange.

The system refuses the grey social-network clone: no gradient icon badges, no glass, no gradient fills, no eyebrow labels over headings. The logo is binding and is never redrawn, recoloured beyond its two supplied files, or placed inside a circle.

**Key Characteristics:**
- Mist ground, white cards, navy bar; one orange action per screen.
- The pass: navy date stub, dashed punched tear, wristband stripe per event kind.
- Montserrat ExtraBold headings over Inter UI text; tabular figures wherever numbers line up.
- Progress reads current orange, done navy, future outlined.
- Destructive actions are outlined in red and set apart, never filled.

## Colors

A cool navy-and-mist field with a single hot orange, plus four wristband hues that only ever mark event kind.

### Primary
- **Gathering Navy** (navy): the app bar, ordinary filled buttons, selected chips, done steps, the date stub, initials avatars, links, and the QR code ink. The workhorse colour.
- **Deep Navy Hover** (navy-soft): the hover state of navy buttons only.

### Secondary
- **Signal Orange** (orange): the single key action on a screen (Check in, Register), the active tab icon, the current progress step, "Happening now / Starting soon / Today" pills, unread counts, the focus ring, and the lanyard badge's bottom strip. Text on orange is always navy (5.4:1), never white.
- **Ember** (orange-deep): orange as text on light grounds (active tab label, "Next" tags, warning text, empty-state icons). Use it whenever orange must be read at small sizes.

### Tertiary
- **Wristband bands**: orange for activities and conferences, navy for devotionals, **Service Green** (band-green) for service, **Temple Plum** (band-plum) for temple trips. They appear only as the 6px stripe on a pass, the 8px dot on an event row, and nowhere else.

### Neutral
- **Mist Ground** (canvas): the page background and the punched notch fill of the tear.
- **Card White** (surface): cards, the bottom tab bar, secondary buttons, inputs.
- **Raised Mist** (mist): hover fills, skeletons, neutral badges, the event-row date chip.
- **Hairline** (line): borders, input strokes, the dashed tear, future progress steps.
- **Night Ink** (ink): primary text.
- **Slate** (slate): secondary text, meta lines, inactive tabs and chips.
- **Alert Red** (red-300) and **Going Green** (emerald-300): error/destructive text and the confirmed "You're going" state. The token names are historical; the values are the dark, AA-legible shades.

### Named Rules
**The One Orange Rule.** Each screen carries at most one orange filled action. Everything else that is clickable is navy or outlined. Navigation highlights and live pills are the only other orange.

**The Navy-On-Orange Rule.** Text on orange is navy, never white; small orange text on light ground is Ember, never Signal Orange.

**The Wristband Rule.** Band colours mean event kind and nothing else. They never fill buttons, cards or backgrounds.

## Typography

**Display Font:** Montserrat (with Inter, system-ui)
**Body Font:** Inter (with system-ui)

**Character:** A geometric, confident Montserrat at ExtraBold and Bold for the names of things, over a plain, highly legible Inter for everything a person reads or taps.

### Hierarchy
- **Display** (800, 24px rising to 28px from 640px, tight leading, -0.025em): page titles, the greeting, the name on the lanyard badge, leader stat figures.
- **Headline** (700, 18px): section titles and card headings.
- **Title** (700, 16px, snug): event titles on passes, two lines maximum.
- **Body** (400, 15 to 16px): UI copy, inputs (16px so phones do not zoom), button labels (600).
- **Meta** (400, 14px): when, where, counts, hints and subtitles, in slate.
- **Label** (600, 12px): pills, badges, tab labels. Nothing smaller than 12px except 11px date-chip labels and unread counts.
- **Stub Numeral** (800, 1.9rem, leading 1, tabular): the day number on the date stub.

### Named Rules
**The Tabular Rule.** Every number that sits in a column or beside another number (dates, times, counts, turnout, unread badges, tables) uses tabular figures, and times and counts align right.

**The No-Eyebrow Rule.** Headings stand alone. No small uppercase kicker above a title; the date stub's month is part of a date, not a label.

## Layout

Mobile first. Below 768px: a sticky 56px navy app bar, content in a single column with 16px gutters (20px from 640px), and a fixed white five-tab bottom bar (Home, Events, Reels, Learn, Groups; 64px tall, safe-area padded) with 112px of bottom clearance on the page. From 768px: a 64px bar with inline search, a 240px light sidebar on the mist ground replacing the tabs, and a main column of 32px gutters capped at 1240px; ordinary pages narrow further to 768px for reading, wide pages (leader, home) use the full column. Home adds a sticky right rail from 1024px. The outer frame caps at 1680px.

Rhythm runs on a 4px base: 8px between pills, 12px between rows and list items, 16 to 20px card padding, 20px below page titles. Leader tables use 12px cell padding with right-aligned numeric columns and scroll horizontally rather than wrap.

## Elevation & Depth

Nearly flat. Cards lift a hair off the mist ground with a soft, navy-tinted two-layer shadow and a 70%-opacity hairline border; hover on a pass deepens to a standard medium shadow. Filled buttons carry a small shadow that disappears when disabled. Night mode drops to a single 1px dark shadow and relies on tonal surfaces. Nothing floats, blurs or glows.

### Shadow Vocabulary
- **Card lift** (`0 1px 2px rgb(10 36 99 / 0.05), 0 4px 14px -6px rgb(10 36 99 / 0.12)`): every card, the active sidebar item, the lanyard badge.
- **Night card** (`0 1px 2px rgb(0 0 0 / 0.3)`): the same role in dark mode.

### Named Rules
**The No-Glass Rule.** No backdrop blur, no translucent panels over content, no gradients. Depth comes from white on mist, not from effects.

## Shapes

Softly rounded and consistent: 8px on small buttons, 12px on controls and inputs, 16px on cards and passes, 22px on the lanyard badge, full pills on chips, badges and tags. Avatars are circles with a hairline ring. The signature geometry is the tear: a 2px dashed vertical line between stub and body with an 18px mist-coloured circle punched out at top and bottom, so the card reads as a perforated ticket. The lanyard badge adds a 56 by 12px mist slot punched into its navy header.

## Components

### Buttons
Solid, quiet and decisive.
- **Shape:** gently rounded (12px; 8px at the small size). Heights 36 / 44 / 48px; full-width form actions default to 48px.
- **Primary:** navy fill, white 15px semibold label, 16px horizontal padding.
- **Accent:** orange fill, navy label. The one key action on the screen.
- **Secondary / Ghost:** white with a hairline ring, navy (secondary) or ink (ghost) label; mist fill on hover.
- **Quiet:** text-only slate, mist on hover, for low-stakes controls.
- **Danger:** white with a red ring and red label, never filled, placed apart from other actions.
- **Hover / Focus:** 150ms colour transitions; primary darkens to navy-soft, accent brightens 6%. Focus is a 3px orange outline offset 2px on every non-input element. Disabled is 50% opacity, no shadow. Busy shows a spinner and disables.

### Chips
- **Style:** 40px pill, 14px semibold. Unselected is white with hairline ring and slate text.
- **State:** selected is solid navy with white text (not orange). Chip rows swipe horizontally with no scrollbar.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** white on the mist ground.
- **Shadow Strategy:** card lift (see Elevation).
- **Border:** hairline at 70% opacity.
- **Internal Padding:** 16px, 20px from 640px.

### Inputs / Fields
- **Style:** 48px tall, 12px radius, hairline border, white fill, 16px text, slate placeholder.
- **Focus:** border turns navy plus a 3px orange ring at 25%.
- **Error / Disabled:** red border with a faint red ring and an icon-led red message below; disabled fills mist at 70% opacity. Labels sit above in 14px semibold ink.

### Navigation
- **App bar:** navy, 56px (64px desktop), white logo, white 20px icons in 44px targets, orange unread counts ringed in navy.
- **Bottom tabs (mobile):** five tabs (Home, Events, Reels, Learn, Groups; Reels added 2026-12-16 at the owner's request), white bar, hairline top border; active tab is an orange icon in a 12%-orange pill over an Ember label; inactive is slate.
- **Sidebar (desktop):** light, on the mist ground (a documented deviation from the navy sidebar in the original contract); active item becomes a white card with an orange icon and ink label.

### The Pass (signature)
The event card. Optional 2.4:1 cover image on top, then a row: the navy **date stub** (76px wide; 11px month in light apricot, 1.9rem ExtraBold day, short weekday in 80% white), the **tear**, and a body with the title, a 6 by 24px wristband stripe beside the kind label, when, where (pin icon), and state pills (orange live pill, green "You're going", mist for waitlist or draft, red tint for cancelled). The home "next pass" is the same object wider (84 to 104px stub) with a navy count and the orange Check in action.

### Event Row
The compact form inside list cards: a 48px mist date chip (weekday and day), an 8px wristband dot before the title, time and place in slate, and a right-aligned tabular "going" count. Rows hover to mist.

### Lanyard Badge
The QR page: a 22px-radius card with a navy header punched by a mist lanyard slot, the member/friend pass tag, an avatar overlapping the header edge, the name in Display, the QR code in navy on white inside a hairline-ringed 16px tile, and an 8px orange strip along the bottom. Regenerating the code is a quiet secondary action below a hairline.

### Progress Path
Welcome steps: 24px circles; done is filled navy with a white check, current is an orange ring with an orange dot plus an Ember "Next" tag, future is a hairline ring. The overall bar is an 8px orange fill on mist.

### Badges
12px semibold pills: neutral (mist/slate), info (mist/navy), success (green tint), warn (orange tint/Ember), danger (red tint), and spark (solid orange/navy) reserved for "now" and celebration.

## Do's and Don'ts

### Do:
- **Do** keep one orange filled action per screen and make every other action navy, outlined or quiet.
- **Do** put navy text on orange and use Ember (#B04A00) for small orange text on light grounds.
- **Do** show every event as a pass: navy date stub, dashed punched tear, wristband stripe by kind.
- **Do** use tabular figures and right alignment for times, counts and table numbers.
- **Do** mark progress as current orange, done navy, future outlined.
- **Do** keep destructive actions outlined in red and separated from the primary actions.
- **Do** keep touch targets at 44px or more and inputs at 16px text.

### Don't:
- **Don't** use gradients, glass or backdrop blur anywhere.
- **Don't** put a small uppercase eyebrow or kicker above a heading.
- **Don't** use wristband colours for anything except event kind.
- **Don't** fill a destructive button or put white text on orange.
- **Don't** redraw, recolour or circle the logo; use the supplied on-dark and on-light files.
- **Don't** use type smaller than 12px outside date chips (month, weekday) and unread count badges (11px).
