# Design

How Carte looks and why. The interactive mockup this came from is the "Trade table" design artifact
(https://claude.ai/artifact/BPdgsF38kbWJa9TP6m2MQX, private to the project owner). The code is now the source of truth.

![Trade table](screenshots/trade-negotiating.png)

## Idea

A trade is two people sitting at a table. Each side lays cards down, either can ask for more,
and when one accepts the table freezes. It should feel playful and tactile (pixel font, springy cards)
but read as a professional tool, not a cartoon. Pictures are optional: the look has to hold up
with plain colour blocks, which is also how items look when nobody has added photos.

## Palette

Tokens live at the top of `apps/web/src/styles.css`. Use the variables, not raw hex.

| Token | Hex | Used for |
|---|---|---|
| `--bg` | `#FFFFFF` | Main body. Kept white on purpose so the page isn't wall-to-wall green. |
| `--mint` | `#F3FFE1` | Table zones, pop-ups, subtle fills, light text on dark green |
| `--sprout` | `#D9F7A9` | Top bar, chat panel, money card, tags, "Negotiating" |
| `--lime` | `#A9E34B` | Selected nav, "In play", committed/locked glow, "Completed" |
| `--sky` | `#D6ECFF` | **Item cards**, "Waiting for final accept" |
| `--fern` | `#4F772D` | Primary buttons (Accept), outlines, your chat bubbles |
| `--ink` | `#1F2B18` | Text |
| `--danger` | `#C62828` | Decline and nothing else, so it can never be mistaken for Accept |

Rules:
- **No brown, no yellow/orange.** Both were tried and dropped.
- Placeholder photo colours (in `ItemCard.tsx`) are muted blues, greens, teals and slates so they never clash with the light-blue card.
- Lime means "committed". The frozen table gets a fern ring with a lime glow.
- Dark mode exists (toggle in the Menu) and uses darker versions of the same tokens.

## Type

| Font | Where |
|---|---|
| **Pixelify Sans** | Buttons, people's names, item names, headings in pop-ups. Nothing else. |
| **IBM Plex Sans** | Everything else: body text, chat, descriptions, labels. Its squared-off curves sit well next to a pixel face. |
| **IBM Plex Mono** | Numbers: money, times, counts ("3 photos", "1–4 of 12"). |

Loaded from Google Fonts in `apps/web/index.html`.

## Shape and motion

- Rounded everything: cards 16px, panels 20–24px, pills fully round. No hard rectangles.
- Cards have a fern outline and a soft "lip" shadow underneath (`--card-shadow`).
- Hover makes cards lift and tilt slightly with a spring curve (`--spring`, `cubic-bezier(.34,1.56,.64,1)`); pressing squashes them.
- Pop-ups spring in (`.pop`). All motion is turned off under `prefers-reduced-motion`.
- Icons are 8×8 pixel SVGs drawn inline, recoloured with `currentColor`.

## Navigation: one bar, pages and pop-outs

There is no sidebar. Every page has the same top bar (`components/TopBar.tsx`): a big logo in the middle,
and on the right **Log in**, or **Add item**, the notifications bell (with an unread count) and your initials, then the **Menu** dropdown.
The Menu holds only what isn't already in the bar. On phones Add item shrinks to a + and the initials hide.
Pages without the landing hero give the bar the same rolling bottom edge (`.topbar.curved`).

- **Pages**: Home, Inventory and Trades (the list, the trade table, and building a new trade).
- **Pop-outs**: everything else (log in, sign up, notifications, profiles, settings, item, add/edit item).
  They open centred over the page you were on, and close with ×, Escape, a click outside, or Back.
  Each has its own URL; opening one directly shows it over the homepage. Both lists live in `App.tsx`.
- **Dropdowns** use `components/Select.tsx`, which matches the Menu. Don't use a native `<select>`.

## Trade page layout

```
┌────── CARTE ─── [+ Add item][bell][DR][Menu ▾] ─┐
│ ┌──────────── table ────────────┐ ┌─ chat ─┐    │
│ │ [AL] Alexis   status  2d left │ │ floats │    │
│ │ ┌─ Alexis gives ────────────┐ │ │ right, │    │
│ │ │   cards, centred          │ │ │ centred│    │
│ │ └───────────────────────────┘ │ │ vertic.│    │
│ │ ┌─ You give ────────────────┐ │ │ see-   │    │
│ │ │   cards, centred          │ │ │ through│    │
│ │ └───────────────────────────┘ │ │ sprout │    │
│ │ [More][Done][Decline][Accept] │ │        │    │
│ │ ◀ [Money][card][card][card] ▶ │ │        │    │
│ └───────────────────────────────┘ └────────┘    │
└─────────────────────────────────────────────────┘
```

- **Cards centre and grow from the middle**, like centred text in a document (`.zone-cards`: flex-wrap + justify-center).
- **Inventory row** under the table: arrows at both ends page through all your items. The number per page fits the width.
  Tap a card to play it, tap again to take it back. Cards in another trade are dimmed with a lock and the partner's name.
- **Menu → Trades** lists your active trades (partner + status), oldest first so entries don't jump around.
- **Chat** floats on the right, vertically centred, slightly transparent. Below 1100px wide it drops under the table.

- **Turns**: after "Done with my turn", your zone and inventory grey out until the other trader finishes theirs (`.zone.waiting`).
  The hint under "You give" always says whose turn it is, so grey is never the only signal.

## Homepage

![Homepage](screenshots/home.png)

Under the top bar: a big headline (one word outlined in the pixel font, one underlined with a lime swoosh),
**Find** / **Give** links and a **Sign up** button, and item cards floating and gently bobbing around it.
The cards hold flat SVG drawings (`components/Illustrations.tsx`) in the palette. There's no mascot, to stay professional.
On phones the cards line up in a row above the headline. Then "How it works" in three steps, then Browse.

Browse on phones (640px and below):
- **Categories** show All plus the first three, then **More…** opens the rest. A selected category always stays visible, and picking one closes the list again.
- **Card layout** switch next to the heading: one card, list, or grid (the default). The choice is remembered on the device (`components/CardView.tsx`).

Wider screens show every category and always use the grid.

## Footer

Every page ends with `components/Footer.tsx`: sprout with the top bar's rolling edge flipped, the logo, and links to pages that exist.
The second column is Account when logged out and Your table when logged in. On short pages it stays at the bottom of the window.

## Confirmations

Every action that ends or freezes a trade asks first (`components/Dialog.tsx`):
- **Accept** explains the table will freeze (or, on the second accept, that items change hands).
- **Decline** says it can't be undone, and offers "Ask for more instead" if you haven't asked yet.
- **Cancel**, **Share my contact** and **Report a problem** confirm too.
Adding or removing cards doesn't ask: it's instant and reversible. Ending your turn doesn't ask either; nothing is committed by it.

## Photos

Items can have up to 5 photos (`imageUrls`), uploaded from the item form (`PhotoPicker.tsx`, tiles in the card's 4:3 shape,
the cover ringed in lime) or pasted as links. An item with no photos shows
**3 placeholder shots** in shades of one colour derived from its id (`photosOf()` in `ItemCard.tsx`).
The item pop-up and item page use `PhotoViewer` with thumbnails. Real photos replace the placeholders automatically.
The demo data uses public-domain photos bundled in `apps/web/public/seed/` (sources in `CREDITS.md` there).

## More screenshots

| | |
|---|---|
| ![Frozen](screenshots/trade-locked.png) | ![Switched to Amanda](screenshots/trade-switch-amanda.png) |
| ![Item photos](screenshots/item-photos.png) | ![Inventory](screenshots/inventory.png) |
