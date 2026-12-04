/* ==========================================================================
   NJ Wealth X-Ray — motion system (no dependencies)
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
    function size() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      w = c.width = innerWidth * dpr; h = c.height = innerHeight * dpr;
      const n = Math.round(Math.min(90, (innerWidth * innerHeight) / 16000));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .25 * dpr, vy: (Math.random() - .5) * .25 * dpr, r: (Math.random() * 1.4 + .4) * dpr }));
    }
    size(); addEventListener("resize", size);
    addEventListener("mousemove", e => { mouse.x = e.clientX * dpr; mouse.y = e.clientY * dpr; });
    const link = 130;
    (function frame() {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 140 * dpr) { p.x += dx / d * .6; p.y += dy / d * .6; }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fillStyle = isLight() ? "rgba(13,148,136,.35)" : "rgba(120,220,210,.55)"; ctx.fill();
      }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < link * dpr) { ctx.strokeStyle = `rgba(${isLight() ? "13,148,136" : "45,212,191"},${(1 - d / (link * dpr)) * (isLight() ? .12 : .16)})`; ctx.lineWidth = dpr * .8; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      requestAnimationFrame(frame);
    })();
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
    if (fine && glow && !reduced) addEventListener("mousemove", e => { glow.style.left = e.clientX + "px"; glow.style.top = e.clientY + "px"; });
    const nav = document.getElementById("nav"), bar = document.getElementById("scrollProgress");
    let last = scrollY;
    addEventListener("scroll", () => {
      const y = scrollY;
      nav.classList.toggle("hide", y > last && y > 300);
      last = y;
      bar.style.width = (y / (document.documentElement.scrollHeight - innerHeight)) * 100 + "%";
    }, { passive: true });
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
      (function tick() {
        el.textContent = text.slice(0, ++i);
        if (i < text.length) setTimeout(tick, speed); else { el.classList.add("done"); res(); }
      })();
    });
  }

  document.addEventListener("DOMContentLoaded", () => { themeToggle(); particles(); splitText(); reveals(); tilt(); magnetic(); chrome(); });
  root.Motion = { observe, tilt, magnetic, countUp, typeText, reduced, split };
})(window);
