# Design Plan: triage-flywheel Web & Agency Dashboard

## 1. Color Tokens

The palette is intentionally restrained: crisp white canvas, cool slate surface, deep ink, hairline rules, and a single institutional navy accent. Dark mode adapts the same tokens through `prefers-color-scheme: dark` with no neon shifts.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#0E1116` | Page background |
| `--surface` | `#F6F7F9` | `#161B22` | Table headers, code blocks, subtle panels |
| `--ink` | `#12161C` | `#F0F3F6` | Headings and primary body text |
| `--text-muted` | `#4B5563` | `#9CA3AF` | Secondary text, axis labels, metadata (AA contrast) |
| `--rule` | `#E2E5EA` | `#2A313C` | 1 px borders, table dividers, panel frames |
| `--accent` | `#1F4E8C` | `#5B92DC` | Primary buttons, links, focus ring, primary chart series |
| `--accent-ink` | `#FFFFFF` | `#0E1116` | Text on accent fill |

### Status Tokens (paired with text or icon, never color alone)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--success` | `#1F7A4D` | `#3FB978` | Verified claims, indexed docs, operational status |
| `--warn` | `#9A6700` | `#D99B26` | Expiring docs, SLA warning, pending state |
| `--danger` | `#B42318` | `#F05248` | Expired docs, failed ingestion, destructive actions |

### Chart Tier Tints (single-accent family + text labels)

- **Low tier:** `var(--accent)` (`#1F4E8C`)
- **Moderate tier:** `#5B82B8` (light) / `#4A74B0` (dark)
- **Hard tier (escalated):** `#A9C0DE` (light) / `#2B466E` (dark)

---

## 2. Typography

- **UI and body:** `Public Sans` (self-hosted via `@fontsource/public-sans`, `font-display: swap`, metric-matched fallback).
- **Code, keys, IDs:** `JetBrains Mono` (self-hosted via `@fontsource/jetbrains-mono`, used strictly for API keys, code snippets, ticket/document IDs, and HTTP paths—never for ordinary UI labels).
- **Scale:** `14px` (table cells, metadata, helper text), `16px` (body, `line-height: 1.5`, max line length `< 72ch`), `18px` (subheads, lead), `24px` (section headings), `32px` (page titles), `48px` (landing hero headline only).
- **Numbers:** `font-variant-numeric: tabular-nums` on all tables, SLA countdowns, and statistics.
- **Radius & Elevation:** `6px` on controls, `4px` on tables, `0` shadow on cards/panels (1 px `--rule` borders only). One soft shadow (`0 4px 16px rgba(18, 22, 28, 0.08)`) reserved for menus and dialogs.
- **Icons:** Lucide (`1.5px` stroke), used only when they clarify an action. Zero emoji anywhere.

---

## 3. Layout Concept & ASCII Wireframes

### 3.1 Landing Page (`/`)

Max content width `1120px`, generous vertical rhythm, no background gradients or decorative shapes. Boldness is spent once: in the hero's live-behavior **Example** panel pair.

```text
+-------------------------------------------------------------------------+
| triage-flywheel          How it works  Docs  Pricing  Security   Log in |
|                                                        [Get your API key]|
+-------------------------------------------------------------------------+
|                                                                         |
|  Grounded customer support from your agency's own documents             |
|  Connect your support channels to an engine that cites your policies,   |
|  checks facts before replying, and routes edge cases to your team.      |
|  [Get your API key]   [Read API docs]                                   |
|                                                                         |
|  +---------------------------------+ +--------------------------------+ |
|  | Example: Customer question      | | Example: Grounded response     | |
|  | "Can I waive the late fee on    | | Verified against your docs:    | |
|  |  my municipal water bill?"      | | "One late-fee waiver is allowed| |
|  |                                 | |  per 12-month cycle [1][2]."   | |
|  | ─────────────────────────────── | | Sources: Billing Policy §4.2,  | |
|  | "My meter was replaced Tuesday  | |          Fee Schedule (2026)   | |
|  |  and billing doubled."          | | ────────────────────────────── | |
|  |                                 | | Status: Sent to your team      | |
|  |                                 | | Reason: No policy covers meter | |
|  +---------------------------------+ +--------------------------------+ |
|                                                                         |
+-------------------------------------------------------------------------+
|  Three tiers, one rule: verify before answering                         |
|  ---------------------------------------------------------------------  |
|  Tier        | How it is handled                  | Typical outcome     |
|  Low         | Direct search over active docs     | Cited answer        |
|  Moderate    | Guided questions and read-only     | Verified answer or  |
|              | checks against your tools          | team escalation     |
|  Hard        | Unverified or complex cases        | Human queue + draft |
+-------------------------------------------------------------------------+
|  How it works                                                           |
|  1. Upload service documents   2. Send customer questions               |
|  3. Deliver verified answers   4. Review escalations in your queue      |
+-------------------------------------------------------------------------+
|  Tenant isolation and data handling                                     |
|  • Per-agency row-level isolation  • API keys shown once, stored hashed |
|  • Expired policies excluded       • Full deletion on request           |
+-------------------------------------------------------------------------+
|  Status  Security  Terms  Privacy               triage-flywheel         |
+-------------------------------------------------------------------------+
```

### 3.2 Overview Page (`/app`)

Fixed left sidebar (`220px`, role-filtered) + top bar (`56px`) with agency name, persistent expiry/failure alert bar, and user menu. Content max-width `1200px`.

```text
+----------------+--------------------------------------------------------+
| triage-flywheel| MetroWater Board        [!] 2 docs expired   [Admin v] |
+----------------+--------------------------------------------------------+
| Overview       | Overview                                               |
| Tickets        | [Range: Last 30 days v]  [Service: All services v]     |
| Human queue  4 |                                                        |
| Knowledge base | Raised   Auto-resolved  Human-resolved  Open  Escalated|
| Expiry       2 |  142        94 (66%)       31              11    48      |
| Coverage gaps  | ------------------------------------------------------ |
| Runbooks       |                                                        |
| Settings       | Tickets by tier over time        [Chart] [Table view]  |
| Test console   | +----------------------------------------------------+ |
|                | |  Stacked bar: Low / Moderate / Hard by day         | |
|                | +----------------------------------------------------+ |
|                |                                                        |
|                | Resolution funnel                Median time by tier   |
|                | Raised -> Auto / Escalated       Low: 4s  Mod: 28s     |
|                |        -> Human-resolved         Hard: 42m             |
+----------------+--------------------------------------------------------+
```

### 3.3 Knowledge Base Page (`/app/knowledge`)

```text
+----------------+--------------------------------------------------------+
| [Sidebar]      | Knowledge base       [Import FAQ CSV] [Upload docs]    |
+----------------+--------------------------------------------------------+
|                | [Documents]  [Services]                                |
|                |                                                        |
|                | [Search title...] [Service: All v] [Status: All v]     |
|                | 2 selected: [Re-index] [Delete]                        |
|                | ------------------------------------------------------ |
|                | [ ] Title              Service       Type   Status  Exp|
|                | [ ] Billing Policy     Billing       PDF    Indexed 30d|
|                | [ ] Leak Dispatch      Leak report   DOCX   Parsing  - |
|                | [ ] Winter Shutoff     Billing       PDF    Failed!  - |
|                |     └ Reason: Scanned PDF (NEEDS_OCR). Upload text PDF. |
|                | ------------------------------------------------------ |
|                | Drag & drop modal: file list with per-file Service,    |
|                | Doc Type, and Valid Until before upload starts.        |
+----------------+--------------------------------------------------------+
```

---

## 4. Design Principles

1. **Trust through restraint:** No marketing hype, no invented metrics, no decorative cards. Tables and hairline rules carry structure.
2. **One primary action per view:** Every empty state, error state, and table row states what happened and the next step.
3. **Fail-safe clarity:** Drafts are visibly marked *Draft, human approval required*; expired documents surface across the shell; destructive actions name the exact target and state what cannot be undone.
4. **Enforced visibility:** Navigation hiding is backed by Next.js middleware, server-side session checks, and MSW/API role enforcement.

---

## 5. Critique Against the "Avoid" List & Changes Made

Reviewing the initial instincts against `PROMPT_Website.md`:

1. **Avoided card grids on the landing page:** Initial draft had 3-column rounded cards for the three tiers and 4 cards for security guarantees. **Changed to:** a clean bordered comparison table for the three tiers and a tight two-column list with hairline rules for security statements.
2. **Avoided KPI tile boxes on Overview:** Initial draft placed the 6 overview metrics inside 6 bordered cards with icons. **Changed to:** a compact horizontal row of plain-text tabular figures separated by vertical rules, keeping visual weight for the charts below.
3. **Avoided numbered steps outside the sequence:** Removed `01 / 02 / 03` markers from tiers and security. Kept `1–4` numbering strictly on the "How it works" sequence.
4. **Avoided eyebrow tags, middle-dot metadata, and button arrows:** Stripped ALL-CAPS eyebrow labels above headings, removed `·` separators, and removed `→` from links and CTA buttons.
5. **Avoided external font CDNs & decorative motion:** Replaced Google Fonts links with self-hosted `@fontsource/public-sans` and `@fontsource/jetbrains-mono`; restricted motion to the single hero **Example** transition (with `prefers-reduced-motion` showing the final state immediately) and direct UI state transitions (dialogs, row expansion, toast).
