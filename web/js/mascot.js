/* ==========================================================================
   NJ WealthGenix — robot mascot
   A small inline-SVG robot that floats at the bottom corner and opens the
   Ask WealthGenix chat. No image assets: the robot is drawn here and animated
   with CSS (transforms and opacity only, so it stays cheap while scrolling).

   States (one enum drives every robot on the page: the floating button, the
   chat header avatar and the typing indicator):
     idle      gentle float, antenna pulse, eyes blink every 3-5 s
     thinking  eyes spin, antenna blinks fast
     talking   eyes pulse while the answer streams in
     error     eyes turn to "x", head shakes
     happy     smiling eyes and a small hop after an answer

   Behaviour: tilts in the scroll direction and shrinks to 48 px while
   scrolling fast; draggable to either side edge (position remembered);
   one "Need help? Ask me!" bubble per session after 10 s idle; hidden while
   the chat is open or on screen, on the consent screen, the booking modal and
   the scan overlay. Respects prefers-reduced-motion (static robot) and pauses
   when the tab is in the background.
   ========================================================================== */
(function (root) {
  "use strict";
  const STATES = Object.freeze({ IDLE: "idle", THINKING: "thinking", TALKING: "talking", ERROR: "error", HAPPY: "happy" });
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const POS_KEY = "wg_mascot_pos", BUBBLE_KEY = "wg_mascot_bubble";
  const SIZE = 64;
  let uid = 0;

  // ---------------------------------------------------------- the drawing
  // 64 x 64 viewBox. Colours come from the theme (CSS variables), so the
  // robot follows the light and dark themes on its own.
  function svg(extraClass = "") {
    const id = "wgR" + (++uid);
    return `<svg class="robot-svg ${extraClass}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="${id}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="rb-s1"/><stop offset="1" class="rb-s2"/></linearGradient>
  </defs>
  <g class="rb-all">
    <g class="rb-arm rb-arm-l"><rect x="13" y="47" width="7" height="10" rx="3.5"/></g>
    <g class="rb-arm rb-arm-r"><rect x="44" y="47" width="7" height="10" rx="3.5"/></g>
    <rect class="rb-body" x="20" y="45" width="24" height="14" rx="7" fill="url(#${id}h)"/>
    <circle class="rb-heart" cx="32" cy="52" r="2.4"/>
    <g class="rb-head">
      <g class="rb-antenna">
        <line class="rb-stalk" x1="32" y1="13" x2="32" y2="6"/>
        <circle class="rb-bulb-glow" cx="32" cy="5.5" r="5.5"/>
        <circle class="rb-bulb" cx="32" cy="5.5" r="3"/>
      </g>
      <rect class="rb-ear" x="5" y="24" width="6" height="12" rx="3"/>
      <rect class="rb-ear" x="53" y="24" width="6" height="12" rx="3"/>
      <rect class="rb-skull" x="9" y="12" width="46" height="36" rx="15" fill="url(#${id}h)"/>
      <rect class="rb-face" x="15" y="19" width="34" height="23" rx="10"/>
      <g class="rb-eyes">
        <g class="rb-eye" style="--ex:25px">
          <ellipse class="rb-eye-glow" cx="25" cy="29" rx="6" ry="6.5"/>
          <ellipse class="rb-eye-open" cx="25" cy="29" rx="3.6" ry="4.3"/>
          <circle class="rb-eye-spin" cx="25" cy="29" r="3.6"/>
          <path class="rb-eye-x" d="M22.2 26.2l5.6 5.6M27.8 26.2l-5.6 5.6"/>
          <path class="rb-eye-happy" d="M21.8 30.5q3.2-4.4 6.4 0"/>
        </g>
        <g class="rb-eye" style="--ex:39px">
          <ellipse class="rb-eye-glow" cx="39" cy="29" rx="6" ry="6.5"/>
          <ellipse class="rb-eye-open" cx="39" cy="29" rx="3.6" ry="4.3"/>
          <circle class="rb-eye-spin" cx="39" cy="29" r="3.6"/>
          <path class="rb-eye-x" d="M36.2 26.2l5.6 5.6M41.8 26.2l-5.6 5.6"/>
          <path class="rb-eye-happy" d="M35.8 30.5q3.2-4.4 6.4 0"/>
        </g>
      </g>
      <circle class="rb-cheek" cx="19.5" cy="36" r="2"/>
      <circle class="rb-cheek" cx="44.5" cy="36" r="2"/>
      <g class="rb-mouth"><path class="rb-smile" d="M28.5 36.2q3.5 2.6 7 0"/><ellipse class="rb-o" cx="32" cy="37.2" rx="2.2" ry="2.6"/></g>
    </g>
  </g>
  <g class="rb-zzz"><text x="50" y="12">z</text><text x="56" y="5">z</text></g>
</svg>`;
  }
  // A robot element that follows the shared state.
  function create(cls = "") {
    const el = document.createElement("span");
    el.className = "robot " + cls;
    el.dataset.state = state;
    el.innerHTML = svg();
    return el;
  }

  // ---------------------------------------------------------- state machine
  let state = STATES.IDLE, stateTimer = 0;
  const listeners = new Set();
  function setState(next, { hold } = {}) {
    if (!Object.values(STATES).includes(next)) return;
    clearTimeout(stateTimer);
    state = next;
    document.querySelectorAll(".robot").forEach(r => { r.dataset.state = next; });
    listeners.forEach(fn => fn(next));
    // happy and error are short reactions that fall back to idle.
    const back = hold ?? (next === STATES.HAPPY ? 1600 : next === STATES.ERROR ? 2400 : 0);
    if (back) stateTimer = setTimeout(() => setState(STATES.IDLE), back);
  }

  // ---------------------------------------------------------- blinking
  // Eyes blink at a random 3-5 s interval. Skipped when reduced motion is on
  // or the tab is hidden.
  function blinkLoop() {
    setTimeout(() => {
      if (!document.hidden && !reduced() && state === STATES.IDLE) {
        document.querySelectorAll(".robot").forEach(r => r.classList.add("blink"));
        setTimeout(() => document.querySelectorAll(".robot.blink").forEach(r => r.classList.remove("blink")), 160);
      }
      blinkLoop();
    }, 3000 + Math.random() * 2000);
  }

  // ---------------------------------------------------------- floating button
  let fab, btn, motion, bubble, track, fabRobot, onOpen = () => {};
  const hideReasons = new Set();
  let pos = { side: "right", y: 1 }; // y: 0 = top of the track, 1 = bottom
  try { const p = JSON.parse(localStorage.getItem(POS_KEY)); if (p && (p.side === "left" || p.side === "right") && p.y >= 0 && p.y <= 1) pos = p; } catch (_) {}

  function place(animate) {
    const w = track.clientWidth, h = track.clientHeight;
    const x = pos.side === "right" ? w - SIZE : 0;
    const y = Math.round(pos.y * Math.max(0, h - SIZE));
    fab.classList.toggle("snap", !!animate);
    fab.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    fab.dataset.side = pos.side;
  }

  function mount(opts = {}) {
    onOpen = opts.onOpen || onOpen;
    track = document.createElement("div");
    track.className = "mascot-track";
    track.innerHTML = `
      <div class="mascot" id="mascot">
        <div class="mascot-bubble" id="mascotBubble" role="status" hidden>
          <button type="button" class="mb-text" id="mascotBubbleText">Need help? Ask me!</button>
          <button type="button" class="mb-x" id="mascotBubbleX" aria-label="Dismiss">×</button>
        </div>
        <button type="button" class="mascot-btn" id="mascotBtn" aria-label="Open AI assistant" title="Ask WealthGenix">
          <span class="mascot-motion"><span class="mascot-float"></span></span>
          <span class="mascot-shadow" aria-hidden="true"></span>
        </button>
      </div>`;
    document.body.appendChild(track);
    fab = track.querySelector(".mascot");
    btn = track.querySelector(".mascot-btn");
    motion = track.querySelector(".mascot-motion");
    bubble = track.querySelector(".mascot-bubble");
    fabRobot = create("robot-fab");
    track.querySelector(".mascot-float").appendChild(fabRobot);
    place(false);
    addEventListener("resize", () => place(false), { passive: true });

    initDrag(); initScroll(); initBubble(); initVisibility(); initLook(); initTricks();
    document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("mascot-paused", document.hidden));
    blinkLoop();
    if (root.I18N && root.I18N.lang !== "en") root.I18N.apply(track);
  }

  // Tap: a 300 ms wave and bounce, then open the chat.
  function tap() {
    hideBubble(true);
    if (reduced()) return onOpen(btn);
    wake();
    fab.classList.remove("wave"); void fab.offsetWidth; fab.classList.add("wave");
    setTimeout(() => { fab.classList.remove("wave"); onOpen(btn); }, 300);
  }

  // ---------------------------------------------------------- drag & snap
  function initDrag() {
    let start = null, dragging = false, suppressClick = false;
    btn.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      const r = fab.getBoundingClientRect(), tr = track.getBoundingClientRect();
      start = { px: e.clientX, py: e.clientY, x: r.left - tr.left, y: r.top - tr.top, id: e.pointerId, lx: e.clientX, lt: performance.now(), swing: 0 };
      dragging = false;
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      wake();
    });
    btn.addEventListener("pointermove", e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.px, dy = e.clientY - start.py;
      if (!dragging && Math.hypot(dx, dy) < 6) return;
      if (!dragging) { dragging = true; fab.classList.add("dragging"); hideBubble(false); setLook(null); }
      const w = track.clientWidth, h = track.clientHeight;
      const x = Math.min(w - SIZE, Math.max(0, start.x + dx)), y = Math.min(h - SIZE, Math.max(0, start.y + dy));
      fab.classList.remove("snap");
      fab.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      fab._xy = { x, y };
      // The robot dangles from your finger: it swings against the drag.
      const now = performance.now(), vx = (e.clientX - start.lx) / Math.max(8, now - start.lt);
      start.lx = e.clientX; start.lt = now;
      start.swing = start.swing * 0.6 + Math.max(-28, Math.min(28, -vx * 22)) * 0.4;
      if (!reduced()) motion.style.transform = `rotate(${start.swing.toFixed(1)}deg) scale(1.08)`;
    });
    const end = e => {
      if (!start || e.pointerId !== start.id) return;
      if (dragging && fab._xy) {
        const w = track.clientWidth, h = track.clientHeight;
        pos = { side: fab._xy.x + SIZE / 2 < w / 2 ? "left" : "right", y: h > SIZE ? +(fab._xy.y / (h - SIZE)).toFixed(4) : 1 };
        try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (_) {}
        place(true);
        suppressClick = true;
        motion.style.transform = "";
        if (!reduced()) { fab.classList.remove("land"); void fab.offsetWidth; fab.classList.add("land"); setTimeout(() => fab.classList.remove("land"), 700); }
      }
      fab.classList.remove("dragging");
      try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
      start = null; dragging = false;
    };
    btn.addEventListener("pointerup", end);
    btn.addEventListener("pointercancel", end);
    btn.addEventListener("click", e => {
      if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
      tap();
    });
  }

  // ---------------------------------------------------------- scroll tilt
  // One passive listener; work is batched into a single rAF per frame and
  // only touches the transform of one small element.
  function initScroll() {
    let lastY = scrollY, lastT = performance.now(), queued = false, settle = 0, v = 0;
    const apply = () => {
      queued = false;
      const tilt = Math.max(-12, Math.min(12, v * 9));
      const fast = Math.abs(v) > 1.1;
      motion.style.transform = `rotate(${tilt.toFixed(1)}deg) scale(${fast ? 0.75 : 1})`;
      lookAt(fabRobot, 0, Math.max(-1, Math.min(1, v * 1.5)));
    };
    addEventListener("scroll", () => {
      if (reduced() || hideReasons.size) return;
      const now = performance.now(), y = scrollY, dt = Math.max(8, now - lastT);
      v = v * 0.5 + ((y - lastY) / dt) * 0.5; // px per ms, smoothed
      lastY = y; lastT = now;
      if (!queued) { queued = true; requestAnimationFrame(apply); }
      clearTimeout(settle);
      settle = setTimeout(() => { v = 0; motion.style.transform = ""; lookAt(fabRobot, 0, 0); }, 160);
      activity();
    }, { passive: true });
  }

  // ---------------------------------------------------------- speech bubble
  let idleTimer = 0;
  function seen() { try { return sessionStorage.getItem(BUBBLE_KEY) === "1"; } catch (_) { return false; } }
  function activity() {
    if (seen()) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(showBubble, 10000);
  }
  function showBubble() {
    if (seen() || hideReasons.size || document.hidden) return activity();
    try { sessionStorage.setItem(BUBBLE_KEY, "1"); } catch (_) {}
    bubble.hidden = false;
    requestAnimationFrame(() => bubble.classList.add("show"));
    setTimeout(() => hideBubble(false), 12000);
  }
  function hideBubble(mark) {
    if (mark) { try { sessionStorage.setItem(BUBBLE_KEY, "1"); } catch (_) {} }
    clearTimeout(idleTimer);
    bubble.classList.remove("show");
    setTimeout(() => { if (!bubble.classList.contains("show")) bubble.hidden = true; }, 250);
  }
  function initBubble() {
    ["pointerdown", "keydown", "touchstart", "wheel"].forEach(ev => addEventListener(ev, activity, { passive: true }));
    activity();
    track.querySelector("#mascotBubbleX").addEventListener("click", () => hideBubble(true));
    track.querySelector("#mascotBubbleText").addEventListener("click", () => tap());
  }

  // ---------------------------------------------------------- eyes follow you
  // Every robot on the page looks toward the pointer (mouse, or the last
  // tap on touch screens). One passive listener, at most one update a frame,
  // and only two CSS variables change per robot.
  function lookAt(r, x, y) {
    if (!r) return;
    r.style.setProperty("--lx", x.toFixed(2));
    r.style.setProperty("--ly", y.toFixed(2));
  }
  let pointer = null, lookQueued = false;
  function setLook(p) { pointer = p; if (!lookQueued) { lookQueued = true; requestAnimationFrame(applyLook); } }
  function applyLook() {
    lookQueued = false;
    document.querySelectorAll(".robot").forEach(r => {
      if (r.classList.contains("listening")) return;
      if (!pointer || !r.isConnected) return lookAt(r, 0, 0);
      const b = r.getBoundingClientRect(); if (!b.width) return;
      const dx = pointer.x - (b.left + b.width / 2), dy = pointer.y - (b.top + b.height * 0.45), d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 160); // close = small move, far = full look
      lookAt(r, (dx / d) * k, (dy / d) * k);
    });
  }
  function initLook() {
    if (reduced()) return;
    let lastLook = 0, rest = 0;
    const move = e => {
      if (document.hidden || fab.classList.contains("dragging")) return;
      const now = performance.now();
      if (now - lastLook < 33) return; // ~30 updates a second is plenty
      lastLook = now;
      setLook({ x: e.clientX, y: e.clientY });
      clearTimeout(rest); rest = setTimeout(() => setLook(null), 4000); // look back ahead when you stop
      wake();
    };
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", move, { passive: true });
    document.addEventListener("pointerleave", () => setLook(null));
  }

  // ---------------------------------------------------------- idle tricks
  // When left alone the robot entertains itself: looks around, wiggles its
  // antenna, waves, hops or does a double blink. After 40 s with nothing
  // happening it dozes off (half-closed eyes, floating z's) and wakes with a
  // start when you come back.
  const TRICKS = ["look", "wiggle", "wave", "hop", "blink2", "look", "wiggle"];
  let trickTimer = 0, sleepTimer = 0, asleep = false;
  function canPlay() { return !reduced() && !document.hidden && state === STATES.IDLE && !hideReasons.size && !fab.classList.contains("dragging") && !asleep; }
  function trick(name) {
    if (!canPlay()) return;
    name = name || TRICKS[Math.floor(Math.random() * TRICKS.length)];
    if (name === "blink2") {
      [0, 260].forEach(d => setTimeout(() => { fabRobot.classList.add("blink"); setTimeout(() => fabRobot.classList.remove("blink"), 140); }, d));
      return;
    }
    const cls = "trick-" + name;
    fabRobot.classList.remove(cls); void fabRobot.offsetWidth; fabRobot.classList.add(cls);
    setTimeout(() => fabRobot.classList.remove(cls), 1700);
  }
  function scheduleTrick() {
    clearTimeout(trickTimer);
    trickTimer = setTimeout(() => { trick(); scheduleTrick(); }, 7000 + Math.random() * 6000);
  }
  function wake() {
    clearTimeout(sleepTimer);
    if (asleep) {
      asleep = false;
      fabRobot.classList.remove("sleepy");
      if (!reduced()) { fabRobot.classList.add("startle"); setTimeout(() => fabRobot.classList.remove("startle"), 650); }
    }
    if (!reduced()) sleepTimer = setTimeout(() => { if (canPlay()) { asleep = true; fabRobot.classList.add("sleepy"); } }, 40000);
  }
  function initTricks() {
    if (reduced()) return;
    scheduleTrick(); wake();
    ["keydown", "scroll", "touchstart"].forEach(ev => addEventListener(ev, wake, { passive: true }));
    // Hover: the robot notices you and gives a tiny wave.
    btn.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { wake(); fabRobot.classList.add("perk"); } });
    btn.addEventListener("pointerleave", () => fabRobot.classList.remove("perk"));
  }

  // While someone types in the chat the robots "listen": eyes down to the
  // input, antenna pulsing quicker.
  let listenTimer = 0;
  function listen() {
    document.querySelectorAll(".robot").forEach(r => { r.classList.add("listening"); lookAt(r, 0, 0.9); });
    clearTimeout(listenTimer);
    listenTimer = setTimeout(() => document.querySelectorAll(".robot.listening").forEach(r => { r.classList.remove("listening"); lookAt(r, 0, 0); }), 1200);
  }
  // A poke on a robot avatar: a giggle.
  function poke() { setState(STATES.HAPPY); }

  // ---------------------------------------------------------- hide rules
  function setHidden(reason, on) {
    if (on) hideReasons.add(reason); else hideReasons.delete(reason);
    const hide = hideReasons.size > 0;
    fab.classList.toggle("away", hide);
    btn.tabIndex = hide ? -1 : 0;
    fab.setAttribute("aria-hidden", hide ? "true" : "false");
    if (hide) { hideBubble(false); motion.style.transform = ""; }
  }
  function initVisibility() {
    // Screens where a floating robot would get in the way: consent and booking
    // (the site's equivalent of login and payment), the scan overlay, and the
    // chat itself when it is on screen in the report.
    const io = new IntersectionObserver(es => es.forEach(e => setHidden("io:" + e.target.id, e.isIntersecting)), { threshold: 0.15 });
    ["consentCard", "chat"].forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
    const watchHidden = id => {
      const el = document.getElementById(id); if (!el) return;
      const check = () => setHidden("open:" + id, !el.hidden);
      new MutationObserver(check).observe(el, { attributes: true, attributeFilter: ["hidden"] });
      check();
    };
    ["leadModal", "scanOverlay"].forEach(watchHidden);
  }

  root.Mascot = {
    STATES, mount, create, setState, setHidden, listen, poke, trick,
    get state() { return state; },
    onState(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get button() { return btn; },
    focus() { if (btn && !hideReasons.size) btn.focus(); },
  };
})(window);
