/* Effets visuels : halo tricolore sur les boîtes + titre « saisi en direct » (en boucle) */
(function () {
  "use strict";

  /* ---------- 1) Halo qui suit le curseur dans les boîtes ---------- */
  var SELECTEUR = ".carte, .controle, .zone";
  var dernierEvt = null;
  var planifie = false;

  function appliquerHalo() {
    planifie = false;
    var e = dernierEvt;
    if (!e) return;

    var el = e.target;
    while (el && el.nodeType === 1) {
      if (el.matches(SELECTEUR)) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (e.clientX - r.left) + "px");
        el.style.setProperty("--my", (e.clientY - r.top) + "px");
      }
      el = el.parentElement;
    }
  }

  document.addEventListener("pointermove", function (e) {
    dernierEvt = e;
    if (!planifie) {
      planifie = true;
      requestAnimationFrame(appliquerHalo);
    }
  }, { passive: true });

  /* ---------- 2) Titre « saisi en direct », en boucle ---------- */
  var titre = document.getElementById("titre");
  if (!titre) return;

  var P1 = "Plateforme de traitement des ";
  var P2 = "fichiers E02";
  var TOTAL = P1.length + P2.length;

  // Réglages (en millisecondes)
  var PAUSE_TEXTE_COMPLET = 3200;  // le titre reste affiché en entier
  var PAUSE_TEXTE_VIDE = 700;      // pause avant de réécrire
  var DELAI_EFFACEMENT = 28;       // vitesse d'effacement (par lettre)
  var DELAI_MIN = 45;              // vitesse d'écriture : minimum par lettre
  var DELAI_VAR = 55;              // + une part aléatoire, pour un effet « humain »

  // Nom accessible complet, quoi qu'il arrive
  titre.setAttribute("aria-label", P1 + P2);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // Copie invisible du titre complet : elle garde la hauteur de la page stable,
  // même quand l'écran change de taille.
  var fantome = document.createElement("span");
  fantome.setAttribute("aria-hidden", "true");
  fantome.style.display = "block";
  fantome.style.visibility = "hidden";
  var motFantome = document.createElement("span");
  motFantome.className = "mot-cle";
  motFantome.textContent = P2;
  fantome.appendChild(document.createTextNode(P1));
  fantome.appendChild(motFantome);

  // Texte visible, posé par-dessus la copie invisible
  var zoneTexte = document.createElement("span");
  zoneTexte.setAttribute("aria-hidden", "true");
  zoneTexte.style.position = "absolute";
  zoneTexte.style.left = "0";
  zoneTexte.style.top = "0";
  zoneTexte.style.width = "100%";

  var noeud1 = document.createTextNode("");
  var mot = document.createElement("span");
  mot.className = "mot-cle";
  var curseur = document.createElement("span");
  curseur.className = "curseur";

  zoneTexte.appendChild(noeud1);
  zoneTexte.appendChild(curseur);

  titre.textContent = "";
  titre.style.position = "relative";
  titre.appendChild(fantome);
  titre.appendChild(zoneTexte);

  var i = 0;      // nombre de lettres affichées
  var sens = 1;   // 1 = on écrit, -1 = on efface

  function afficher(n) {
    if (n <= P1.length) {
      noeud1.nodeValue = P1.slice(0, n);
      if (mot.parentNode) zoneTexte.removeChild(mot);
      mot.textContent = "";
    } else {
      noeud1.nodeValue = P1;
      if (!mot.parentNode) zoneTexte.insertBefore(mot, curseur);
      mot.textContent = P2.slice(0, n - P1.length);
    }
  }

  function pas() {
    var attente;

    if (sens === 1) {
      i++;
      afficher(i);
      var car = i <= P1.length ? P1.charAt(i - 1) : P2.charAt(i - P1.length - 1);
      attente = DELAI_MIN + Math.random() * DELAI_VAR + (car === " " ? 40 : 0);
      if (i >= TOTAL) { sens = -1; attente = PAUSE_TEXTE_COMPLET; }
    } else {
      i--;
      afficher(i);
      attente = DELAI_EFFACEMENT;
      if (i <= 0) { sens = 1; attente = PAUSE_TEXTE_VIDE; }
    }

    // Le curseur clignote pendant les pauses, il reste fixe quand ça écrit ou efface
    curseur.className = (i >= TOTAL || i <= 0) ? "curseur" : "curseur actif";
    setTimeout(pas, attente);
  }

  setTimeout(pas, 700);
})();