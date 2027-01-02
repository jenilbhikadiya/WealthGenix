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

   Movement: it hovers on a small jet. The jet stretches and leaves sparks when
   the robot flies in, is dragged, glides to the edge, loops or the page
   scrolls fast; arms and antenna swing behind; it lands with a squash and a
   ring. Sparks are a few reused dots, drawn only while it moves (see trail).
   Behaviour: tilts in the scroll direction and gets smaller while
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
  const size = () => fab.offsetWidth || 64; // 72 px, 64 on phones (styles.css)
  let uid = 0;

  // ---------------------------------------------------------- the drawing
  // 64 x 64 viewBox. Colours come from the theme (CSS variables).
  function svg(extraClass = "") {
    const id = "wgR" + (++uid);
    return `<svg class="robot-svg ${extraClass}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <g class="rb-all">
    <g class="rb-jet"><path class="rb-flame" d="M26.5 58q1 8.5 5.5 14 4.5-5.5 5.5-14z"/><path class="rb-flame rb-core" d="M29 58q.6 5 3 8.5 2.4-3.5 3-8.500z"/></g>
    <g class="rb-arm rb-arm-l"><rect x="12" y="46" width="7.5" height="11" rx="3.75"/></g>
    <g class="rb-arm rb-arm-r"><rect x="44.5" y="46" width="7.5" height="11" rx="3.75"/></g>
    <rect class="rb-body" x="20" y="44" width="24" height="15.5" rx="7.5"/>
    <circle class="rb-chest-ring" cx="32" cy="52.5" r="3.4"/><circle class="rb-chest" cx="32" cy="52.5" r="2.2"/>
    <g class="rb-head">
      <g class="rb-antenna">
        <line class="rb-stalk" x1="32" y1="13" x2="32" y2="6"/>
        <circle class="rb-bulb-glow" cx="32" cy="5.5" r="5.5"/>
        <circle class="rb-bulb" cx="32" cy="5.5" r="3"/>
      </g>
      <rect class="rb-ear" x="5" y="24" width="6" height="12" rx="3"/>
      <rect class="rb-ear" x="53" y="24" width="6" height="12" rx="3"/>
      <circle class="rb-ear-light" cx="8" cy="30" r="1.3"/><circle class="rb-ear-light" cx="56" cy="30" r="1.3"/>
      <rect class="rb-skull rb-fill" x="9" y="12" width="46" height="36" rx="16"/>
      <path class="rb-shine" d="M15.5 23q1.5-6.5 8.5-7.5"/><circle class="rb-shine-dot" cx="28.5" cy="15.3" r="1.1"/>
      <rect class="rb-rim" x="13.5" y="17.5" width="37" height="26" rx="11.5"/>
      <rect class="rb-face" x="15" y="19" width="34" height="23" rx="10"/>
      <path class="rb-glass" d="M35 19h7l-9 23h-7z"/>
      <g class="rb-eyes">
        <g class="rb-eye" style="--ex:25px">
          <ellipse class="rb-eye-glow" cx="25" cy="29" rx="6" ry="6.5"/>
          <g class="rb-eye-open"><ellipse cx="25" cy="29" rx="3.9" ry="4.7"/><circle class="rb-eye-dot" cx="26.3" cy="27.2" r="1.3"/></g>
          <circle class="rb-eye-spin" cx="25" cy="29" r="3.6"/>
          <path class="rb-eye-x" d="M22.2 26.2l5.6 5.6M27.8 26.2l-5.6 5.6"/>
          <path class="rb-eye-happy" d="M21.8 30.5q3.2-4.4 6.4 0"/>
        </g>
        <g class="rb-eye" style="--ex:39px">
          <ellipse class="rb-eye-glow" cx="39" cy="29" rx="6" ry="6.5"/>
          <g class="rb-eye-open"><ellipse cx="39" cy="29" rx="3.9" ry="4.7"/><circle class="rb-eye-dot" cx="40.3" cy="27.2" r="1.3"/></g>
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
    const x = pos.side === "right" ? w - size() : 0;
    const y = Math.round(pos.y * Math.max(0, h - size()));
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

    if (!reduced()) fab.classList.add("waiting");
    setTimeout(flyIn, 400);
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
    burst({ x: jetAt().x, y: jetAt().y - size() * 0.5 });
    setTimeout(() => { fab.classList.remove("wave"); onOpen(btn); }, 300);
  }

  // ---------------------------------------------------------- movement effects
  // Sparks from the jet while the robot moves. A pool of dots is reused and each
  // one is a single transform/opacity animation, so nothing runs at rest.
  const pool = []; let nextDot = 0;
  function dot(cls, x, y, frames, ms) {
    let d = pool[nextDot];
    if (!d) { d = pool[nextDot] = document.createElement("i"); track.insertBefore(d, fab); }
    nextDot = (nextDot + 1) % 28;
    d.className = "mascot-fx " + cls;
    d.getAnimations().forEach(a => a.cancel());
    d.animate(frames.map(([dx, dy, k, o]) => ({ transform: `translate3d(${(x + dx).toFixed(1)}px, ${(y + dy).toFixed(1)}px, 0) scale(${k})`, opacity: o })), { duration: ms, easing: "ease-out" });
  }
  const rnd = n => (Math.random() - 0.5) * n;
  // Where the jet is now, in the track's own coordinates.
  function jetAt() {
    const r = fabRobot.getBoundingClientRect(), t = track.getBoundingClientRect();
    return { x: r.left - t.left + r.width / 2, y: r.top - t.top + r.height * 0.97 };
  }
  function spark(p, dx = 0, dy = 14) {
    dot(Math.random() < 0.35 ? "fx-star" : "fx-dot", p.x + rnd(12), p.y + rnd(6), [[0, 0, 0.9 + Math.random() * 0.8, 1], [dx * 0.6 + rnd(14), dy * 0.6, 0.8, 0.85], [dx + rnd(24), dy + Math.random() * 16, 0, 0]], 700 + Math.random() * 350);
  }
  function burst(p, n = 12, far = 46) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI + rnd(0.4), d = far * (0.7 + Math.random() * 0.5);
      dot(i % 3 ? "fx-dot" : "fx-star", p.x, p.y, [[0, 0, 0.3, 1], [Math.cos(a) * d, Math.sin(a) * d, 1, 0.9], [Math.cos(a) * d * 1.25, Math.sin(a) * d * 1.25 + 8, 0, 0]], 620);
    }
  }
  function ring(p) { dot("fx-ring", p.x, p.y + 6, [[0, 0, 0.3, 0.7], [0, 0, 2.6, 0]], 480); }
  // Follow the robot for a while: a spark for every few pixels it moves.
  let trailEnd = 0, trailOn = false;
  function trail(ms) {
    if (reduced() || document.hidden) return;
    trailEnd = Math.max(trailEnd, performance.now() + ms);
    if (trailOn) return;
    trailOn = true; fabRobot.classList.add("flying");
    let last = jetAt(), rest = 0;
    const step = now => {
      const p = jetAt(), dx = p.x - last.x, dy = p.y - last.y;
      if ((rest += Math.hypot(dx, dy)) > 9 && !hideReasons.size) { rest = 0; spark(p, -dx * 0.8, 12 - dy * 0.5); }
      last = p;
      if (now < trailEnd) return requestAnimationFrame(step);
      trailOn = false; fabRobot.classList.remove("flying");
    };
    requestAnimationFrame(step);
  }
  // Arms, antenna and jet lag behind the movement (degrees).
  const sway = deg => fabRobot.style.setProperty("--sw", deg.toFixed(1));
  function flyIn() {
    fab.classList.remove("waiting");
    if (reduced() || document.hidden) return;
    fab.classList.add("enter"); trail(1100);
    setTimeout(() => { fab.classList.remove("enter"); if (!hideReasons.size) { ring(jetAt()); trick("wave"); } }, 1100);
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
      if (!dragging) { dragging = true; fab.classList.remove("enter"); fab.classList.add("dragging"); hideBubble(false); setLook(null); }
      const w = track.clientWidth, h = track.clientHeight;
      const x = Math.min(w - size(), Math.max(0, start.x + dx)), y = Math.min(h - size(), Math.max(0, start.y + dy));
      fab.classList.remove("snap");
      fab.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      fab._xy = { x, y };
      // The robot dangles from your finger: it swings against the drag.
      const now = performance.now(), vx = (e.clientX - start.lx) / Math.max(8, now - start.lt);
      start.lx = e.clientX; start.lt = now;
      start.swing = start.swing * 0.6 + Math.max(-28, Math.min(28, -vx * 22)) * 0.4;
      if (!reduced()) motion.style.transform = `rotate(${start.swing.toFixed(1)}deg) scale(1.08)`;
      sway(start.swing * 1.3); trail(140);
    });
    const end = e => {
      if (!start || e.pointerId !== start.id) return;
      if (dragging && fab._xy) {
        const w = track.clientWidth, h = track.clientHeight;
        pos = { side: fab._xy.x + size() / 2 < w / 2 ? "left" : "right", y: h > size() ? +(fab._xy.y / (h - size())).toFixed(4) : 1 };
        try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch (_) {}
        place(true);
        suppressClick = true;
        motion.style.transform = ""; sway(0);
        if (!reduced()) { // glide to the edge, then land
          trail(450);
          setTimeout(() => { fab.classList.remove("land"); void fab.offsetWidth; fab.classList.add("land"); ring(jetAt()); burst(jetAt(), 8, 26); setTimeout(() => fab.classList.remove("land"), 700); }, 430);
        }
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
    let lastY = scrollY, lastT = performance.now(), queued = false, settle = 0, v = 0, lastSpark = 0;
    const apply = () => {
      queued = false;
      const tilt = Math.max(-12, Math.min(12, v * 9));
      const fast = Math.abs(v) > 1.1;
      // It lags a little behind the page, like something that really floats.
      motion.style.transform = `translateY(${Math.max(-14, Math.min(14, -v * 9)).toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scale(${fast ? 0.8 : 1})`;
      sway(-tilt * 1.8);
      const now = performance.now();
      if (fast) { fabRobot.classList.add("flying"); if (now - lastSpark > 45) { lastSpark = now; spark(jetAt(), 0, v > 0 ? 20 : -26); } }
      lookAt(fabRobot, 0, Math.max(-1, Math.min(1, v * 1.5)));
    };
    addEventListener("scroll", () => {
      if (reduced() || hideReasons.size) return;
      const now = performance.now(), y = scrollY, dt = Math.max(8, now - lastT);
      v = v * 0.5 + ((y - lastY) / dt) * 0.5; // px per ms, smoothed
      lastY = y; lastT = now;
      if (!queued) { queued = true; requestAnimationFrame(apply); }
      clearTimeout(settle);
      settle = setTimeout(() => { v = 0; motion.style.transform = ""; sway(0); if (!trailOn) fabRobot.classList.remove("flying"); lookAt(fabRobot, 0, 0); }, 160);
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
  // antenna, waves, hops, dances, spins, flies a small loop or blinks twice. After 40 s with nothing
  // happening it dozes off (half-closed eyes, floating z's) and wakes with a
  // start when you come back.
  const TRICKS = ["look", "wiggle", "wave", "hop", "blink2", "look", "dance", "spin", "loop"];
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
    if (name === "loop") trail(1600);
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
    if (hide) { hideBubble(false); motion.style.transform = ""; sway(0); }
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
