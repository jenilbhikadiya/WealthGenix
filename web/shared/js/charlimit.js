/* Question length limit for the chat boxes (General / E-Wealth #chatInput,
   Partner #pdChatInput).

   jenil 2026-12-21: "add some max limit of characters like user should not be
   able to enter anything above that limit". The box stops taking characters at
   MAX (maxlength), a counter shows from 80% of it, and a paste that was too
   long says so instead of being cut silently. Questions that do not come from
   the box (chips, voice, retries) are clipped with clip(). The server refuses
   anything longer (XRAY_MAX_QUESTION in server.py, same default). */
(function (root) {
  "use strict";
  const MAX = 500;
  const L = () => root.I18N, t = s => (L() ? L().t(s) : s);

  function attach(input, form) {
    if (!input || !form || input.dataset.limit) return;
    input.dataset.limit = "1";
    input.maxLength = MAX;
    const note = document.createElement("p");
    note.className = "chat-limit";
    note.hidden = true;
    note.setAttribute("aria-live", "polite");
    form.insertAdjacentElement("afterend", note);
    let cut = false;
    const show = () => {
      const n = input.value.length;
      note.classList.toggle("full", n >= MAX);
      if (cut) {
        note.textContent = t("Questions can be up to {n} characters, so the end of what you pasted was left out.").replace("{n}", MAX);
      } else if (n >= MAX * 0.8) {
        note.textContent = `${n} / ${MAX}`;
      } else {
        note.hidden = true;
        return;
      }
      note.hidden = false;
    };
    input.addEventListener("paste", e => {
      const text = (e.clipboardData && e.clipboardData.getData("text")) || "";
      const selected = (input.selectionEnd || 0) - (input.selectionStart || 0);
      cut = text.length > MAX - (input.value.length - selected);
      setTimeout(show);
    });
    input.addEventListener("input", () => { if (input.value.length < MAX) cut = false; show(); });
    form.addEventListener("submit", () => setTimeout(() => { cut = false; show(); }));
  }

  const clip = q => String(q == null ? "" : q).slice(0, MAX);

  root.XRayLimit = { MAX, attach, clip };
})(typeof window !== "undefined" ? window : globalThis);
