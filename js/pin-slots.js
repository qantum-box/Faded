// pin-slots.js — the Family View PIN as four animated cells
// (animated digit slots).
// Imported by js/main.js (the client dialog) and attached by a Patch to store
// and community pages (the "Family View" web page).
//
// Steam's field stays the real input: focus, typing, paste and submit are all
// Steam's (a React-controlled input[type=password]). We only make it see-through
// (.faded-pin-js) and lay a row of cells over it (.faded-pin-slots), mirroring the
// value length every frame while the field is on screen — Steam also clears it
// programmatically after a wrong PIN, which fires no event.
//   typing     — the cell fills with the accent from its center, a dot rises in;
//   erasing    — the dot drops out, the fill shrinks back;
//   wrong PIN  — the dots fall out right to left, the cells flash red;
//   the caret  — glides to the next empty cell, blinks like a terminal.
// Without the script the field is Steam's single box with dashes (components/input.css).

(() => {
  "use strict";
  if (window.__fadedPinSlots) return;
  window.__fadedPinSlots = true;

  const FIELDS = [
    ".GenericConfirmDialog .Body > input.TextInput[type=\"password\"]",   // the client dialog
    "#parental_main_content form input[type=\"password\"]",               // the web page
  ].join(", ");
  const DIGITS = 4;            // Steam PINs are four digits (= --faded-pin-digits)
  const CASCADE = 40;          // ms between cells when they empty together
  const ERROR_HOLD = 900;      // ms the red flash stays
  const WEB_GIVE_UP = 15000;   // web pages: stop looking if no PIN form appears

  const attach = (input) => {
    input.dataset.fadedPin = "";
    const row = document.createElement("span");
    row.className = "faded-pin-slots";
    row.setAttribute("aria-hidden", "true");
    const cells = Array.from({ length: DIGITS }, () => {
      const cell = document.createElement("span");
      cell.className = "faded-pin-cell";
      cell.innerHTML = "<span class=\"faded-pin-fill\"></span><span class=\"faded-pin-dot\"></span>";
      row.append(cell);
      return cell;
    });
    const caret = document.createElement("span");
    caret.className = "faded-pin-caret";
    row.append(caret);
    input.classList.add("faded-pin-js");
    input.after(row);
    // the row is positioned against the field's parent (components/input.css)
    if (input.parentElement) input.parentElement.classList.add("faded-pin-host");
    const pinDlg = input.closest(".GenericConfirmDialog");
    const pinModal = input.closest(".ModalPosition_Content");
    if (pinDlg) pinDlg.classList.add("faded-pin-dialog");
    if (pinModal) pinModal.classList.add("faded-pin-modal");

    const place = () => {
      row.style.left = input.offsetLeft + "px";
      row.style.top = input.offsetTop + "px";
      row.style.width = input.offsetWidth + "px";
      row.style.height = input.offsetHeight + "px";
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(input);
    if (input.parentElement) ro.observe(input.parentElement);

    const errorText = () => input.parentElement?.querySelector(".ErrorText")?.textContent.trim() ||
      input.closest("form")?.querySelector("[class*=rror]")?.textContent.trim() || "";

    let shown = 0, focused = false, errorTimer = 0, pollTimer = 0;
    const setFilled = (i, on, delay = 0) => {
      cells[i].style.setProperty("--faded-pin-delay", delay + "ms");
      cells[i].classList.toggle("is-filled", on);
    };
    const render = (len, drain) => {
      for (let i = 0; i < DIGITS; i++) {
        const on = i < len;
        if (cells[i].classList.contains("is-filled") === on) continue;
        // emptying several at once (a wrong PIN, select-all + delete): right to left
        setFilled(i, on, !on && drain ? (shown - 1 - i) * CASCADE : 0);
      }
      const active = Math.min(len, DIGITS - 1);
      row.style.setProperty("--faded-pin-active", active);
      row.classList.toggle("has-caret", focused && len < DIGITS);
      cells.forEach((c, i) => c.classList.toggle("is-active", focused && i === active));
    };

    const activeCleanupsRef = activeCleanups;
    const stopPoll = () => { if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; } };
    const startPoll = () => { if (!pollTimer && input.isConnected && !document.hidden) pollTimer = setInterval(sync, 150); };
    const onInputVis = () => {
      if (!input.isConnected) { cleanup(); return; }
      if (document.hidden) stopPoll();
      else { sync(); startPoll(); }
    };

    const cleanup = () => {
      stopPoll();
      clearTimeout(errorTimer);
      document.removeEventListener("visibilitychange", onInputVis);
      input.removeEventListener("input", sync);
      input.removeEventListener("focus", sync);
      input.removeEventListener("blur", sync);
      input.removeEventListener("keydown", sync);
      input.removeEventListener("keyup", sync);
      ro.disconnect();
      row.remove();
      if (pinDlg) pinDlg.classList.remove("faded-pin-dialog");
      if (pinModal) pinModal.classList.remove("faded-pin-modal");
      activeCleanupsRef.delete(cleanup);
    };

    const sync = () => {
      if (!input.isConnected) { cleanup(); return; }
      if (document.hidden) return;
      const f = document.activeElement === input;
      const len = Math.min(input.value.length, DIGITS);
      if (len !== shown || f !== focused) {
        focused = f;
        const drain = shown - len > 1;
        if (drain && errorText()) {
          row.classList.add("is-error");
          clearTimeout(errorTimer);
          errorTimer = setTimeout(() => row.classList.remove("is-error"), ERROR_HOLD);
        }
        render(len, drain);
        shown = len;
      }
    };
    shown = Math.min(input.value.length, DIGITS);
    render(shown, false);
    input.addEventListener("input", sync);
    input.addEventListener("focus", sync);
    input.addEventListener("blur", sync);
    input.addEventListener("keydown", sync);
    input.addEventListener("keyup", sync);
    document.addEventListener("visibilitychange", onInputVis);
    activeCleanupsRef.add(cleanup);
    startPoll();
  };

  const activeCleanups = new Set();
  const overlayObservers = [];

  const scan = () => document.querySelectorAll(FIELDS).forEach((el) => {
    if (!("fadedPin" in el.dataset)) attach(el);
  });

  // The client dialog appears any time. It mounts inside .FullModalOverlay (there
  // from the window's start), so a MutationObserver on just that subtree catches
  // it before its first frame — the field never shows its no-script look
  // (components/input.css keeps it hidden until .faded-pin-js). A subtree observer
  // on the whole main window would fire constantly; the overlay is quiet.
  const web = /^(store\.steampowered|steamcommunity)\.com$/.test(location.hostname);
  // On Store & Community web pages, Family View PIN forms only exist on /parental* routes.
  // Skip polling completely on all other Store/Community pages.
  if (web && !/^\/parental/i.test(location.pathname)) return;
  const watched = new WeakSet();
  let watchedOverlays = [];
  const watchOverlays = () => {
    watchedOverlays = watchedOverlays.filter((o) => o.isConnected);
    if (watchedOverlays.length > 0) return watchedOverlays.length;
    document.querySelectorAll(".FullModalOverlay").forEach((o) => {
      if (watched.has(o)) return;
      watched.add(o);
      watchedOverlays.push(o);
      const mo = new MutationObserver(scan);
      mo.observe(o, { childList: true, subtree: true });
      overlayObservers.push(mo);
    });
    return watchedOverlays.length;
  };
  let timer = 0, tries = 0;
  const stopLook = () => { if (timer) { clearInterval(timer); timer = 0; } };
  const look = () => {
    if (document.hidden) return;
    const found = !web && watchOverlays() > 0;
    scan();
    if (found || ++tries >= 10) stopLook();
  };
  const onVis = () => { if (!document.hidden) look(); };
  const onFocusIn = () => {
    if (!web && watchedOverlays.every((o) => !o.isConnected)) look();
  };
  document.addEventListener("visibilitychange", onVis);
  document.addEventListener("focusin", onFocusIn, true);
  timer = setInterval(look, 500);
  look();
  if (web) setTimeout(() => { if (!document.querySelector(".faded-pin-slots")) stopLook(); }, WEB_GIVE_UP);
  window.addEventListener("pagehide", () => {
    stopLook();
    for (const fn of [...activeCleanups]) fn();
    for (const mo of overlayObservers) mo.disconnect();
    overlayObservers.length = 0;
    document.removeEventListener("visibilitychange", onVis);
    document.removeEventListener("focusin", onFocusIn, true);
  }, { once: true });
})();
