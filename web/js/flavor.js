/* ==========================================================================
   NJ WealthGenix — build flavor
     "nj"   NJ presentation: everything, including the For NJ business pages,
            the business lens, sample investors and demo shortcuts.
     "user" Real users: the investor product only.
   server.py serves this file with the flavor from XRAY_FLAVOR (or --flavor),
   and build.py bakes it into a static copy. This default is what you get when
   index.html is opened straight from disk.
   ========================================================================== */
window.XRAY_FLAVOR = window.XRAY_FLAVOR || "nj";
document.documentElement.setAttribute("data-flavor", window.XRAY_FLAVOR);
