/* Thème : Auto / Clair / Sombre — chargé dans <head> pour éviter le flash */
(function () {
  "use strict";

  var CLE = "e02-theme-mode";
  var MODES = ["auto", "light", "dark"];
  var racine = document.documentElement;
  var systemeSombre = window.matchMedia("(prefers-color-scheme: dark)");

  function lireStockage() {
    try {
      var v = localStorage.getItem(CLE);
      return MODES.indexOf(v) !== -1 ? v : "auto";
    } catch (e) {
      return "auto";
    }
  }

  var courant = lireStockage();

  function appliquer(mode) {
    var theme = mode === "auto" ? (systemeSombre.matches ? "dark" : "light") : mode;
    racine.setAttribute("data-mode", mode);
    racine.setAttribute("data-theme", theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0a1020" : "#f5f7fc");
  }

  function definir(mode) {
    if (MODES.indexOf(mode) === -1) return;
    courant = mode;
    try { localStorage.setItem(CLE, mode); } catch (e) {}
    appliquer(mode);
  }

  function lire() {
    return courant;
  }

  function surChangementSysteme() {
    if (courant === "auto") appliquer("auto");
  }
  if (systemeSombre.addEventListener) {
    systemeSombre.addEventListener("change", surChangementSysteme);
  } else if (systemeSombre.addListener) {
    systemeSombre.addListener(surChangementSysteme);
  }

  appliquer(courant);
  window.E02Theme = { lire: lire, definir: definir };
})();