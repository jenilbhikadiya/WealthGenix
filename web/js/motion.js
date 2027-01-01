/* ==========================================================================
   NJ WealthGenix — motion system (no dependencies)
   Particle network, scroll reveals, split-text, 3D tilt, magnetic buttons,
   cursor glow, hide-on-scroll nav, scroll progress, count-up numbers.
   ========================================================================== */
(function (root) {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;

  const isLight = () => document.documentElement.getAttribute("data-theme") === "light";
  function themeToggle() {
    const btn = document.getElementById("themeBtn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const next = isLight() ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("xray_theme", next); } catch (_) {}
    });
  }

  // ---------------------------------------------------------- particle network
  function particles() {
    const c = document.getElementById("bgCanvas");
    if (!c || reduced) return;
    const ctx = c.getContext("2d");
    let w, h, dpr, pts = [], mouse = { x: -9999, y: -9999 };
    // Kept light so scrolling stays smooth: 1x resolution, ~30 fps, paused
    // while the page scrolls or is hidden (glass cards blur whatever is
    // behind them, so a moving canvas makes every scroll frame expensive).
    function size() {
      dpr = 1;
      w = c.width = innerWidth; h = c.height = innerHeight;
      const n = Math.round(Math.min(60, (innerWidth * innerHeight) / 22000));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25, r: Math.random() * 1.4 + .4 }));
    }
    size(); addEventListener("resize", size);
    addEventListener("mousemove", e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
    let scrolling = 0, lastT = 0;
    addEventListener("scroll", () => { clearTimeout(scrolling); scrolling = setTimeout(() => { scrolling = 0; }, 180); }, { passive: true });
    const link = 130;
    let lastLight = null, rgb = "";
    (function frame(t) {
      requestAnimationFrame(frame);
      if (scrolling || document.hidden || t - lastT < 32) return;
      lastT = t;
      const light = isLight();
      if (light !== lastLight) { lastLight = light; rgb = (getComputedStyle(document.documentElement).getPropertyValue("--particle-rgb") || "").trim() || (light ? "13,148,136" : "45,212,191"); }
      const dot = `rgba(${rgb},${light ? .32 : .5})`, op = light ? .11 : .15;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = dot;
      for (const p of pts) {
        p.x += p.vx * 2; p.y += p.vy * 2;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 140 && d > 0) { p.x += dx / d * 1.2; p.y += dy / d * 1.2; }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
      }
      ctx.lineWidth = .8;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], dx = a.x - b.x, dy = a.y - b.y;
        if (Math.abs(dx) > link || Math.abs(dy) > link) continue;
        const d = Math.hypot(dx, dy);
        if (d < link) { ctx.strokeStyle = `rgba(${rgb},${(1 - d / link) * op})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    })(0);
  }

  // ---------------------------------------------------------- reveals
  let io;
  function observe(el) { if (io) io.observe(el); else el.classList.add("in"); }
  function reveals() {
    io = "IntersectionObserver" in root ? new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { threshold: 0.15, rootMargin: "0px 0px -60px 0px" }) : null;
    document.querySelectorAll(".reveal, .steps").forEach(observe);
  }

  function splitText() { document.querySelectorAll("[data-split]").forEach(split); }
  function split(el) {
    {
      if (el.dataset.splitDone) return;
      el.dataset.splitDone = "1";
      let i = 0;
      const walk = node => {
        [...node.childNodes].forEach(n => {
          if (n.nodeType === 3) {
            const frag = document.createDocumentFragment();
            n.textContent.split(/(\s+)/).forEach(t => {
              if (!t) return;
              if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(t)); return; }
              const w = document.createElement("span"); w.className = "w";
              const s = document.createElement("span"); s.textContent = t; s.style.setProperty("--i", i++);
              w.appendChild(s); frag.appendChild(w);
            });
            n.replaceWith(frag);
          } else if (n.nodeType === 1) walk(n);
        });
      };
      walk(el);
      requestAnimationFrame(() => setTimeout(() => el.classList.add("in"), 60));
    }
  }

  // ---------------------------------------------------------- 3D tilt + spotlight
  function tilt(scope = document) {
    if (!fine || reduced) return;
    scope.querySelectorAll(".tilt").forEach(el => {
      if (el._tilt) return; el._tilt = 1;
      el.addEventListener("mousemove", e => {
        const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.transform = `perspective(1000px) rotateX(${(.5 - y) * 10}deg) rotateY(${(x - .5) * 12}deg) translateZ(0)`;
        el.style.setProperty("--mx", x * 100 + "%"); el.style.setProperty("--my", y * 100 + "%");
      });
      el.addEventListener("mouseleave", () => { el.style.transform = ""; });
    });
  }

  function magnetic(scope = document) {
    if (!fine || reduced) return;
    scope.querySelectorAll(".magnetic").forEach(el => {
      if (el._mag) return; el._mag = 1;
      el.addEventListener("mousemove", e => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--bx", (e.clientX - r.left - r.width / 2) * .25 + "px");
        el.style.setProperty("--by", (e.clientY - r.top - r.height / 2) * .35 + "px");
      });
      el.addEventListener("mouseleave", () => { el.style.setProperty("--bx", "0px"); el.style.setProperty("--by", "0px"); });
    });
  }

  function chrome() {
    const glow = document.getElementById("cursorGlow");
    if (fine && glow && !reduced) addEventListener("mousemove", e => { glow.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`; }, { passive: true });
    const nav = document.getElementById("nav"), bar = document.getElementById("scrollProgress");
    let last = scrollY, ticking = false;
    addEventListener("scroll", () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = scrollY;
        nav.classList.toggle("hide", y > last && y > 300);
        nav.classList.toggle("scrolled", y > 8);
        last = y;
        bar.style.transform = `scaleX(${Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - innerHeight))})`;
      });
    }, { passive: true });
    // One clear call to action: the header's "Scan your portfolio" only appears
    // once the hero's own "Scan my portfolio" button has scrolled away.
    const heroCta = document.querySelector(".hero-cta");
    if (heroCta && "IntersectionObserver" in root) {
      new IntersectionObserver(([e]) => nav.classList.toggle("show-cta", !e.isIntersecting), { rootMargin: "-80px 0px 0px 0px" }).observe(heroCta);
    } else nav.classList.add("show-cta");
    // Hero card: show tags after the first scan sweep.
    const card = document.getElementById("heroCard");
    if (card) setTimeout(() => card.classList.add("scanned"), 1700);
  }

  // ---------------------------------------------------------- utilities
  function countUp(el, to, { dur = 1600, prefix = "", suffix = "", format = v => Math.round(v).toLocaleString("en-IN") } = {}) {
    if (reduced) { el.textContent = prefix + format(to) + suffix; return; }
    const t0 = performance.now(), from = 0;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = prefix + format(from + (to - from) * e) + suffix;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  function typeText(el, text, speed = 18) {
    return new Promise(res => {
      el.classList.remove("done"); el.textContent = "";
      if (reduced) { el.textContent = text; el.classList.add("done"); return res(); }
      let i = 0;
      el._finish = () => { i = text.length - 1; tick(); }; // printing shows the whole text
      function tick() {
        if (i >= text.length) return;
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(tick, speed); else { el._finish = null; el.classList.add("done"); res(); }
      }
      tick();
    });
  }

  // Stat counters ([data-count]) count up the first time they scroll into view.
  function counters() {
    const els = [...document.querySelectorAll("[data-count]")];
    if (!els.length) return;
    const run = el => countUp(el, +el.dataset.count, { dur: 1400 });
    if (!("IntersectionObserver" in root)) return els.forEach(run);
    const cio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { cio.unobserve(e.target); run(e.target); } }), { threshold: 0.6 });
    els.forEach(el => cio.observe(el));
  }

  document.addEventListener("DOMContentLoaded", () => { themeToggle(); particles(); splitText(); reveals(); tilt(); magnetic(); chrome(); counters(); });
  root.Motion = { observe, tilt, magnetic, countUp, typeText, reduced, split };
})(window);
