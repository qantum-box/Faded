# Faded

A sleek dark minimalist theme for Steam ([Millennium](https://steambrew.app)) · `V0.6.0` · by **qantum_box**

Adaptive game-art accents in **Gradient** mode, a clean 3-color **Flat (Minimalist)** mode, and performance-tuned styling across Library, Store, Community, Friends & Chat, Market, and Desktop Notifications.

## Highlights

- **Adaptive Library & Store** — blurred game-art backdrop with dynamic accent extraction, sleek matte cards, and customizable hero banners.
- **Flat & Gradient Modes** — switch between live adaptive colors and a minimal 3-color palette, with optional Windows system accent support.
- **Redesigned Pages** — Store Wishlist, Search, Community Market, Multibuy, Badges/Gamecards, Friends list, Notifications, and non-Steam game manager modal.
- **Customizable Layout** — 10 selectable fonts, corner roundness, panel opacity, top bar placement/compact/classic modes, sidebar placement, and play bar alignment.
- **Performance Modes** — `Full`, `Balanced` (default), and `Low`, built to keep scrolling and navigation smooth on Steam CEF.
- **Settings & UI Languages** — Auto (follows Steam language, English fallback) + 11 dynamically loaded languages: English, Türkçe, Русский, 简体中文, Español, Português - Brasil, Deutsch, 日本語, Français, 한국어, Polski.

> *Not: glass dusk ve aika temalarından esintiler taşır, temayı ileri ki zamanlarda daha özgün bir hale getireceğim, tek ihtiyacım olan biraz zaman.*  
> *Note: It is inspired by glass dusk and aika themes, I will make the theme more original in the future, all I need is a little time.*

## What's New in v0.6.0

- **Market Contents v2 redesign** — all-game rarity frames, 18th gold special card, 11-language filter chips, fast stale-while-revalidate loading with parallel price fetches, and accurate wear badges.
- **Route-based CSS splitting** — split webkit styles into `webkit-core-fast.css`, `webkit-store-fast.css`, `webkit-market-fast.css`, `webkit-community-fast.css`, and `login-fast.css` (−44.5% to −85.5% CSS load, Login requests 16 → 2, 0 missing rules).
- **Titlebar contrast & Linux/Hyprland fix** — dynamic bright-profile titlebar contrast (WCAG AA light ink + zero-blur matte scrim) and opaque window root fix.
- **Notifications & polish** — persistent unread Notification Bell LED with `✓✓` header button, full-size Market Inspect modal stage (0 blur), Community Screenshot modal fix, Library `.gd-continue` hover/shadow clipping fix, Store startup boot-reveal optimization, Wishlist multi-language sort label & audit fixes.
- **Tests** — 28/28 unit tests passing.

## Installation

1. Install [Millennium](https://steambrew.app).
2. Download the latest release or clone this repository into your Steam Millennium themes directory:
   - **Windows:** `C:\Program Files (x86)\Steam\millennium\themes\Faded`
   - **Linux:** `~/.local/share/Steam/millennium/themes/Faded`
3. Open Steam → **Millennium** → **Themes** → select **Faded** and enable theme scripts.
4. Fully restart Steam.

## Building Fast CSS Bundles

After editing source stylesheets:

```sh
node tools/build-fast-css.mjs
```

## Credits & Licenses

- **Inspiration** — inspired by **Glass Dusk** (by Yareli; see MIT notice in `docs/faded-library-LICENSE.txt`) and **Aika**.
- **Theme License** — MIT License (see `LICENSE`).
- **Fonts** — fonts in `assets/fonts/` (and JetBrains Mono notice in `assets/faded/OFL-JetBrainsMono.txt`) are licensed under the SIL Open Font License 1.1 (see `OFL-*.txt`).
- **Library utilities notice** — see `docs/faded-library-LICENSE.txt`.

## Screenshots

![Library Home](previews/library-home.png)
![Wishlist](previews/Wishlist.png)
![Community Market](previews/Market.png)
![Store Home](previews/store-home.png)
![Store App](previews/store-app.png)
![Profile](previews/Profile.png)
![Customization](previews/customization.png)
![Custom Background Editor](previews/bg-editor.png)
