/* Plateforme E02 — Étape 1 : interface (sans le moteur Python) */
(function () {
  "use strict";

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  };

  var EXTENSIONS = [".xlsx", ".xlsm"];
  var fichier = null;

  /* ---------- Thème ---------- */
  var boutonsTheme = $$(".theme-btn");

  function majBoutonsTheme() {
    var mode = window.E02Theme.lire();
    boutonsTheme.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === mode));
    });
  }

  boutonsTheme.forEach(function (b) {
    b.addEventListener("click", function () {
      window.E02Theme.definir(b.getAttribute("data-mode"));
      majBoutonsTheme();
    });
  });
  majBoutonsTheme();

  /* ---------- Éléments ---------- */
  var champ = $("#champ-fichier");
  var zone = $("#zone");
  var carteFichier = $("#fichier-info");
  var nomEl = $("#fichier-nom");
  var tailleEl = $("#fichier-taille");
  var btnRetirer = $("#fichier-retirer");
  var erreurEl = $("#fichier-erreur");

  var cases = $$('input[name="controle"]');
  var compteur = $("#compteur");
  var btnTout = $("#tout-cocher");

  var btnLancer = $("#lancer");
  var progression = $("#progression");
  var pctEl = $("#progression-pct");
  var libelleEl = $("#progression-libelle");
  var piste = $("#progression-piste");
  var statut = $("#statut");

  /* ---------- Outils ---------- */
  function formaterTaille(octets) {
    if (octets < 1024) return octets + " o";
    if (octets < 1048576) return (octets / 1024).toFixed(1).replace(".", ",") + " Ko";
    return (octets / 1048576).toFixed(1).replace(".", ",") + " Mo";
  }

  function extensionValide(nom) {
    var n = nom.toLowerCase();
    return EXTENSIONS.some(function (e) { return n.slice(-e.length) === e; });
  }

  function afficherErreur(message) {
    erreurEl.textContent = message;
    erreurEl.hidden = !message;
  }

  function afficherStatut(message, type) {
    statut.textContent = message;
    statut.className = "statut" + (type ? " " + type : "");
    statut.hidden = false;
  }

  function effacerStatut() {
    statut.hidden = true;
    progression.hidden = true;
    progression.style.setProperty("--p", 1);
  }

  function definirProgression(pct, libelle) {
    pct = Math.max(0, Math.min(100, pct));
    var arrondi = Math.round(pct);

    progression.hidden = false;
    progression.style.setProperty("--p", Math.max(1, pct));
    pctEl.textContent = arrondi + "\u00A0%";
    piste.setAttribute("aria-valuenow", arrondi);

    // Les trois couleurs suivent l'avancement : bleu, jaune puis rouge
    progression.setAttribute("data-etape", pct < 34 ? "bleu" : pct < 67 ? "jaune" : "rouge");
    progression.classList.toggle("fini", pct >= 100);

    libelleEl.textContent = libelle || (
      pct >= 100 ? "Terminé" :
      pct < 30   ? "Lecture du classeur…" :
      pct < 85   ? "Analyse des vérifications…" :
                   "Préparation des résultats…"
    );
  }

  /* ---------- Fichier ---------- */
  function choisirFichier(f) {
    afficherErreur("");
    if (!f) return;

    if (!extensionValide(f.name)) {
      afficherErreur(
        /\.xls$/i.test(f.name)
          ? "Le format .xls n'est pas pris en charge. Ouvrez-le dans Excel puis enregistrez-le en .xlsx."
          : "Fichier non valide. Choisissez un classeur Excel (.xlsx ou .xlsm)."
      );
      return;
    }

    fichier = f;
    nomEl.textContent = f.name;
    tailleEl.textContent = formaterTaille(f.size);
    zone.hidden = true;
    carteFichier.hidden = false;
    effacerStatut();
    majBouton();
  }

  function retirerFichier() {
    fichier = null;
    champ.value = "";
    carteFichier.hidden = true;
    zone.hidden = false;
    afficherErreur("");
    effacerStatut();
    majBouton();
  }

  champ.addEventListener("change", function () {
    choisirFichier(champ.files && champ.files[0]);
  });
  btnRetirer.addEventListener("click", retirerFichier);

  ["dragenter", "dragover"].forEach(function (t) {
    zone.addEventListener(t, function (e) {
      e.preventDefault();
      zone.classList.add("survol");
    });
  });
  ["dragleave", "drop"].forEach(function (t) {
    zone.addEventListener(t, function (e) {
      e.preventDefault();
      zone.classList.remove("survol");
    });
  });
  zone.addEventListener("drop", function (e) {
    var fs = e.dataTransfer && e.dataTransfer.files;
    if (fs && fs.length) choisirFichier(fs[0]);
  });
  // Évite que le navigateur ouvre le fichier s'il est lâché à côté de la zone
  ["dragover", "drop"].forEach(function (t) {
    window.addEventListener(t, function (e) { e.preventDefault(); });
  });

  /* ---------- Vérifications ---------- */
  function controlesChoisis() {
    return cases.filter(function (c) { return c.checked; })
                .map(function (c) { return c.value; });
  }

  function majCompteur() {
    var n = controlesChoisis().length;
    compteur.textContent = n + " / " + cases.length + " sélectionnée" + (n > 1 ? "s" : "");
    btnTout.textContent = n === cases.length ? "Tout décocher" : "Tout cocher";
  }

  function majBouton() {
    btnLancer.disabled = !(fichier && controlesChoisis().length > 0);
  }

  cases.forEach(function (c) {
    c.addEventListener("change", function () { majCompteur(); majBouton(); });
  });

  btnTout.addEventListener("click", function () {
    var tout = controlesChoisis().length !== cases.length;
    cases.forEach(function (c) { c.checked = tout; });
    majCompteur();
    majBouton();
  });

  /* ---------- Lancer (DÉMO : sera remplacé par le moteur Python à l'étape 2) ---------- */
  var minuteur = null;

  btnLancer.addEventListener("click", function () {
    if (btnLancer.disabled) return;
    clearInterval(minuteur);

    var pct = 0;
    btnLancer.disabled = true;
    statut.hidden = true;
    definirProgression(0);
    progression.scrollIntoView({ behavior: "smooth", block: "center" });

    minuteur = setInterval(function () {
      pct += 1;
      definirProgression(pct);
      if (pct >= 100) {
        clearInterval(minuteur);
        majBouton();
        afficherStatut(
          "Interface prête : " + controlesChoisis().length +
          " vérification(s) sur « " + fichier.name +
          " ». Le moteur Python sera branché à l'étape suivante.",
          "ok"
        );
      }
    }, 70);
  });

  /* ---------- Divers ---------- */
  var annee = $("#annee");
  if (annee) annee.textContent = new Date().getFullYear();

  majCompteur();
  majBouton();

  // Points d'accès pour les étapes suivantes (moteur Python)
  window.E02 = {
    fichier: function () { return fichier; },
    controles: controlesChoisis,
    statut: afficherStatut,
    progression: definirProgression
  };
})();