/* Plateforme E02 — Étape 2 : interface + moteur Python (Pyodide dans un Worker) */
(function () {
  "use strict";

  var VERSION = "4";                       // à changer en même temps que les ?v= de index.html
  var EXTENSIONS = [".xlsx", ".xlsm"];

  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) {
    return Array.prototype.slice.call((ctx || document).querySelectorAll(sel));
  };

  var fichier = null;
  var worker = null;
  var moteurPret = false;
  var enCours = false;
  var urlTelechargement = null;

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

  var moteurEl = $("#moteur");
  var btnLancer = $("#lancer");
  var progression = $("#progression");
  var pctEl = $("#progression-pct");
  var libelleEl = $("#progression-libelle");
  var piste = $("#progression-piste");
  var statut = $("#statut");

  var resultats = $("#resultats");
  var resultatsInfo = $("#resultats-info");
  var resultatsGrille = $("#resultats-grille");
  var avertissementsEl = $("#avertissements");
  var lienTelechargement = $("#telecharger");

  /* ---------- Outils ---------- */
  function creer(tag, classe, texte) {
    var el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texte !== undefined) el.textContent = texte;
    return el;
  }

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

  /* ---------- Résultats ---------- */
  function masquerResultats() {
    resultats.hidden = true;
    if (urlTelechargement) {
      URL.revokeObjectURL(urlTelechargement);
      urlTelechargement = null;
    }
  }

  function afficherResultats(donnees, classeur) {
    resultatsGrille.textContent = "";

    donnees.resume.forEach(function (r) {
      var carte = creer("div", "res" + (r.nb > 0 ? " alerte" : ""));
      carte.appendChild(creer("div", "res-nb", String(r.nb)));
      carte.appendChild(creer("div", "res-titre", r.titre));
      carte.appendChild(creer("div", "res-detail", r.detail));
      resultatsGrille.appendChild(carte);
    });

    var s = donnees.stats;
    resultatsInfo.textContent = s.feuilles + " feuille(s) · " + s.blocs +
      " établissement(s) · " + s.candidats + " candidat(s) lus";

    avertissementsEl.textContent = "";
    donnees.avertissements.forEach(function (a) {
      avertissementsEl.appendChild(creer("li", "", a));
    });
    avertissementsEl.hidden = donnees.avertissements.length === 0;

    if (urlTelechargement) URL.revokeObjectURL(urlTelechargement);
    var blob = new Blob([classeur], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    urlTelechargement = URL.createObjectURL(blob);
    lienTelechargement.href = urlTelechargement;
    lienTelechargement.download = donnees.nom_sortie;

    resultats.hidden = false;
  }

  /* ---------- Moteur Python (Worker) ---------- */
  function etatMoteur(etat, texte) {
    moteurEl.setAttribute("data-etat", etat);
    moteurEl.textContent = texte;
  }

  function surMessage(e) {
    var m = e.data || {};

    if (m.type === "etat") {
      etatMoteur("chargement", "Moteur Python : " + m.message + " (" + Math.round(m.pct) + "\u00A0%)");
    } else if (m.type === "pret") {
      moteurPret = true;
      etatMoteur("pret", "Moteur Python prêt");
      majBouton();
    } else if (m.type === "erreur_init") {
      moteurPret = false;
      etatMoteur("erreur", "Moteur indisponible : " + m.message + " Rechargez la page.");
      majBouton();
    } else if (m.type === "progression") {
      definirProgression(m.pct, m.libelle);
    } else if (m.type === "termine") {
      terminer(m);
    } else if (m.type === "erreur") {
      echec(m.message);
    }
  }

  function demarrerMoteur() {
    etatMoteur("chargement", "Moteur Python : démarrage…");
    try {
      worker = new Worker("js/worker.js?v=" + VERSION);
    } catch (err) {
      etatMoteur("erreur", "Moteur indisponible : " + err.message);
      return;
    }
    worker.onmessage = surMessage;
    worker.onerror = function (err) {
      moteurPret = false;
      enCours = false;
      etatMoteur("erreur", "Erreur du moteur : " + (err.message || "chargement impossible") +
                           ". Ouvrez la page via un serveur (http://localhost:8000).");
      majBouton();
    };
    worker.postMessage({ type: "init", base: new URL("./", document.baseURI).href, version: VERSION });
  }

  function terminer(m) {
    enCours = false;
    definirProgression(100, "Terminé");
    afficherResultats(m.resume, m.classeur);

    var total = m.resume.resume.reduce(function (somme, r) { return somme + r.nb; }, 0);
    afficherStatut(
      total === 0
        ? "Traitement terminé : aucune anomalie détectée."
        : "Traitement terminé : " + total + " anomalie(s) à examiner. Téléchargez le fichier de résultats.",
      "ok"
    );
    majBouton();
    resultats.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function echec(message) {
    enCours = false;
    progression.hidden = true;
    afficherStatut(message || "Le traitement a échoué.", "erreur");
    majBouton();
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
    masquerResultats();
    majBouton();
  }

  function retirerFichier() {
    if (enCours) return;
    fichier = null;
    champ.value = "";
    carteFichier.hidden = true;
    zone.hidden = false;
    afficherErreur("");
    effacerStatut();
    masquerResultats();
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
    btnLancer.disabled = !(fichier && controlesChoisis().length > 0 && moteurPret && !enCours);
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

  /* ---------- Lancer le traitement ---------- */
  btnLancer.addEventListener("click", function () {
    if (btnLancer.disabled) return;

    var f = fichier;
    enCours = true;
    majBouton();
    masquerResultats();
    statut.hidden = true;
    definirProgression(0, "Envoi du fichier au moteur…");
    progression.scrollIntoView({ behavior: "smooth", block: "center" });

    f.arrayBuffer().then(function (buffer) {
      worker.postMessage(
        { type: "analyser", buffer: buffer, nom: f.name, controles: controlesChoisis() },
        [buffer]
      );
    }).catch(function (err) {
      echec("Lecture du fichier impossible : " + (err && err.message ? err.message : err));
    });
  });

  /* ---------- Divers ---------- */
  var annee = $("#annee");
  if (annee) annee.textContent = new Date().getFullYear();

  majCompteur();
  majBouton();
  demarrerMoteur();

  window.E02 = {
    fichier: function () { return fichier; },
    controles: controlesChoisis,
    statut: afficherStatut,
    progression: definirProgression
  };
})();