/* ==========================================================================
   NJ WealthGenix — Partner app: starts the page. The desk is in desk.js.
   ========================================================================== */
document.addEventListener("DOMContentLoaded", async () => {
  const AI = window.XRayAI, P = window.WGPage;
  const aiReady = AI.health().catch(() => null);
  P.initLang();
  P.initLegal();
  // The robot opens the Partner Copilot side panel.
  window.Mascot.mount({ onOpen: () => window.PartnerDesk.openCopilot(true) });
  window.XRayData.load().catch(() => {});
  window.NJRoles.mountDemoLogin();
  window.PartnerDesk.init({ toast: P.toast });
  await aiReady;
  P.showAI(AI.status);
});
