// JS entry point for the main window (Steam / Steam Games List in skin.json):
// the loading curtain (first, so it covers the window as early as possible),
// cursor glow, the gap between a menu and its submenu, the Family View PIN cells,
// the 3D tilt of library covers ("Library covers" setting) and their press
// ("Cover press"), the achievement bars
// filling in on a game page, the curtain between pages, the "+" as a
// floating action button, the compact header balance, the theme settings in
// Russian.
import "./boot-reveal.js";
import "./spotlight.js";
import "./menu-gap.js";
import "./pin-slots.js";
import "./cover-tilt.js";
import "./cover-hold.js";
import "./library-scroll.js";
import "./achievement-progress.js";
import "./page-curtain.js";
import "./fab.js";
import "./header-compact.js";
import "./rootmenu-hover.js";
import "./settings-l10n.js";
import "./live-settings.js";
import "./custom-wordmark.js";
import "./extendium-bridge.js";
import "./plugin-toolbar.js";
import "./miniprofile-cache.js";
import "./topbar-miniprofile.js";
import "./sidebar-marquee.js";
import "./notif-preview.js";
import "./notif-unread.js";
// nonsteam-art.js replaced by js/faded-nonsteam.js
