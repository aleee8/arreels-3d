/* ARreels Studio boot. Does nothing for normal visitors.
   With ?studio in the address it loads the admin editor (js/studio.js) after the page is built,
   and shows the latest saved content right away (the public copy can take a few minutes to update). */
(() => {
  if (!new URLSearchParams(location.search).has("studio")) return;
  window.AR3D_STUDIO = true;
  try {
    const s = JSON.parse(localStorage.getItem("arreels3d-studio-site") || "null");
    if (s && s.site && Date.now() - s.t < 30 * 60 * 1000) window.SITE = s.site;
  } catch (e) { /* ignore */ }
  document.addEventListener("DOMContentLoaded", () => {
    const sc = document.createElement("script");
    sc.src = "js/studio.js?v=3";
    document.body.append(sc);
  });
})();
