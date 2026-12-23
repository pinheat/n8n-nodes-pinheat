# n8n-nodes-pinheat

This is an n8n community node. It lets you check Google Maps rankings with [PinHeat](https://pinheat.com) in your n8n
workflows.

PinHeat is a geo-grid rank tracker. It runs the same Google Maps search from a grid of points around a business and
records the rank at each one, so you see where the business shows up and which competitors rank above it where it
doesn't.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/reference/license/) workflow automation platform.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Usage](#usage) ·
[Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community
nodes documentation. The package name is `n8n-nodes-pinheat`.

## Operations

| Resource | Operation | What it does | Cost |
| --- | --- | --- | --- |
| Scan | Run | Checks where a business ranks for a keyword from every point of a grid | One point per grid point: 5 × 5 is 25 |
| Scan | Get | Reads a scan by its ID | Free |
| Business | Search | Finds a business on Google Maps, one item per match, up to 8 | Free |
| Account | Get | Reads the points balance | Free |

The node is marked usable as a tool, so an n8n AI Agent can call it too. Scan > Run spends points each time it's called.

## Credentials

1. Sign up at [pinheat.com](https://pinheat.com/signup). New accounts get 100 free points, enough for four 5 × 5 scans.
2. Create a key under [API keys](https://pinheat.com/dashboard/api) in the dashboard. Keys start with `ph_live_`.
3. In n8n, create a **PinHeat API** credential and paste the key.

The key can spend the points in your account. Keep it private, and delete it in the dashboard if it leaks.

## Usage

**Scan > Run** needs the business name and city (plus the street for a chain), its country and a keyword. Pick the grid size and the spacing between
points: 1 km suits a city business, 3 to 5 km a service area.

- A scan takes 1 to 5 minutes and the node waits for it. To go on at once, add **Options > Wait for Results**, turn it
  off, and read the scan later with Scan > Get.
- If several businesses match the name, the node stops with an error that lists them, and nothing is spent. Copy the ID
  of the right one into **Options > Google Maps ID (CID)**.
- Searches that fail are refunded.

Each scan returns one item:

| Field | Meaning |
| --- | --- |
| `found`, `points` | Grid points where the business was found, and all grid points |
| `inTop3`, `top3SharePct` | Points where it ranks 1 to 3, as a count and a percentage |
| `averageRankWhereFound` | Average rank over the points where it was found |
| `competitors` | Businesses that hold the top 3 most often, with their average rank |
| `ranks` | Every point with its coordinates and rank. `null` means not in the results checked there |
| `report` | Link to the heatmap, which anyone with the link can open |

A weekly check: **Schedule Trigger → PinHeat (Scan > Run) → Google Sheets (Append Row)** with `keyword`, `inTop3`,
`averageRankWhereFound` and `report`.

## Compatibility

Built and linted with `@n8n/node-cli` 1.6 against `n8n-workflow` 3.6. No run-time dependencies.

## Resources

- [PinHeat's n8n guide](https://pinheat.com/docs/n8n)
- [PinHeat API reference](https://pinheat.com/docs/api)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## About PinHeat

PinHeat is a Google Maps rank tracker (geo-grid) for agencies and local businesses: https://pinheat.com

- **White-label reports on every account, the free one included.** Your agency's name and logo go on the PDF and PNG of
  any scan and on the live page your client opens, in place of PinHeat's. That page's address stays pinheat.com.
  [White-label reports](https://pinheat.com/white-label-reports)
- **One-time packs, no subscription.** From $9 for 2,000 points, and points never expire. A 7×7 scan costs $0.14 to
  $0.22, depending on the pack. [Pricing](https://pinheat.com/pricing)
- **The same features on every pack:** grids from 3×3 to 15×15, ranks checked to #100, scheduled scans, CSV export,
  share links, API and MCP server.
- **Prospects:** up to 100 businesses in an area, with what each listing lacks, such as a website or reviews.
- **AI answers:** whether ChatGPT, Gemini and Google AI Mode name the business.
- **Free check without signup:** a 3×3 grid, 3 a day. [Free rank checker](https://pinheat.com/free-google-maps-rank-checker)

## License

[MIT](LICENSE.md)
