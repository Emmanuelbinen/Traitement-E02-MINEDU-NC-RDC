/* Traînée « eau » tricolore derrière la souris ou le doigt */
(function () {
  "use strict";

  var canvas = document.getElementById("eau");
  if (!canvas || !canvas.getContext) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var ctx = canvas.getContext("2d");
  var racine = document.documentElement;

  /* ---------- Réglages ---------- */
  var DUREE_MIN = 1300;      // durée de vie d'une tache (ms)
  var DUREE_VAR = 700;       // durée supplémentaire aléatoire (ms)
  var INTENSITE = 0.38;      // opacité maximale des taches (0 à 1)
  var MAX_TACHES = 220;      // limite pour garder la page fluide
  var CYCLE_COULEUR = 1100;  // ms pour passer d'une couleur à la suivante

  var COULEURS = {
    light: [[47, 111, 228], [252, 196, 25], [224, 58, 68]],   // bleu, jaune, rouge
    dark:  [[91, 141, 239], [255, 216, 77], [240, 98, 106]]
  };

  var taches = [];
  var rides = [];
  var dernier = null;
  var derniereRide = 0;
  var enCours = false;
  var L = 0, H = 0;

  function redimensionner() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    L = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(L * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* Couleur qui glisse en continu : bleu -> jaune -> rouge -> bleu... */
  function couleurA(t) {
    var theme = racine.getAttribute("data-theme") === "dark" ? "dark" : "light";
    var pal = COULEURS[theme];
    var x = (t / CYCLE_COULEUR) % 3;
    var i = Math.floor(x);
    var f = x - i;
    var a = pal[i];
    var b = pal[(i + 1) % 3];
    return [
      Math.round(a[0] + (b[0] - a[0]) * f),
      Math.round(a[1] + (b[1] - a[1]) * f),
      Math.round(a[2] + (b[2] - a[2]) * f)
    ];
  }

  function rgba(c, a) {
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(3) + ")";
  }

  function ajouterTache(x, y, vitesse, t) {
    var angle = Math.random() * Math.PI * 2;
    var derive = 0.15 + Math.random() * 0.35;
    taches.push({
      x: x, y: y,
      vx: Math.cos(angle) * derive,
      vy: Math.sin(angle) * derive,
      r0: 12 + Math.min(vitesse * 0.35, 20),
      grandit: 26 + Math.random() * 18,
      nee: t,
      vie: DUREE_MIN + Math.random() * DUREE_VAR,
      c: couleurA(t)
    });
    if (taches.length > MAX_TACHES) taches.splice(0, taches.length - MAX_TACHES);
  }

  function ajouterRide(x, y, t, grande) {
    rides.push({
      x: x, y: y, nee: t,
      vie: grande ? 1500 : 1100,
      max: (grande ? 110 : 55) + Math.random() * 25,
      c: couleurA(t + 700)
    });
    if (rides.length > 14) rides.shift();
  }

  function bouger(x, y) {
    var t = performance.now();

    if (dernier) {
      var dx = x - dernier.x;
      var dy = y - dernier.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var dt = Math.max(t - dernier.t, 1);
      var vitesse = (dist / dt) * 16;

      if (dist > 400) {
        ajouterTache(x, y, vitesse, t);
      } else {
        var n = Math.min(40, Math.max(1, Math.floor(dist / 12)));
        for (var k = 1; k <= n; k++) {
          var f = k / n;
          ajouterTache(dernier.x + dx * f, dernier.y + dy * f, vitesse, t);
        }
      }
    } else {
      ajouterTache(x, y, 0, t);
    }

    if (t - derniereRide > 140) {
      ajouterRide(x, y, t, false);
      derniereRide = t;
    }

    dernier = { x: x, y: y, t: t };
    demarrer();
  }

  function dessiner(t) {
    ctx.clearRect(0, 0, L, H);

    taches = taches.filter(function (p) { return t - p.nee < p.vie; });
    rides = rides.filter(function (r) { return t - r.nee < r.vie; });

    var i, p, r, age, ecoule, a, rayon, x, y, g;

    for (i = 0; i < taches.length; i++) {
      p = taches[i];
      ecoule = Math.max(0, t - p.nee);
      age = Math.min(1, ecoule / p.vie);
      a = INTENSITE * (1 - age) * (1 - age);
      rayon = p.r0 + age * p.grandit;
      x = p.x + p.vx * ecoule * 0.03;
      y = p.y + p.vy * ecoule * 0.03;

      g = ctx.createRadialGradient(x, y, 0, x, y, rayon);
      g.addColorStop(0, rgba(p.c, a));
      g.addColorStop(0.55, rgba(p.c, a * 0.45));
      g.addColorStop(1, rgba(p.c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rayon, 0, Math.PI * 2);
      ctx.fill();
    }

    for (i = 0; i < rides.length; i++) {
      r = rides[i];
      age = Math.min(1, Math.max(0, (t - r.nee) / r.vie));
      rayon = r.max * (1 - (1 - age) * (1 - age));
      a = 0.5 * (1 - age);

      ctx.lineWidth = 2.2 * (1 - age) + 0.5;
      ctx.strokeStyle = rgba(r.c, a);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rayon, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = rgba(r.c, a * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rayon * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function boucle(t) {
    dessiner(t);
    if (taches.length || rides.length) {
      requestAnimationFrame(boucle);
    } else {
      enCours = false;
    }
  }

  function demarrer() {
    if (!enCours) {
      enCours = true;
      requestAnimationFrame(boucle);
    }
  }

  function arreterTrace() { dernier = null; }

  /* ---------- Événements ---------- */
  window.addEventListener("resize", redimensionner);

  window.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;     // le tactile est géré plus bas
    bouger(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "touch") return;
    ajouterRide(e.clientX, e.clientY, performance.now(), true);
    demarrer();
  }, { passive: true });

  window.addEventListener("touchstart", function (e) {
    var p = e.touches[0];
    arreterTrace();
    if (p) {
      ajouterRide(p.clientX, p.clientY, performance.now(), true);
      bouger(p.clientX, p.clientY);
    }
  }, { passive: true });

  window.addEventListener("touchmove", function (e) {
    var p = e.touches[0];
    if (p) bouger(p.clientX, p.clientY);
  }, { passive: true });

  window.addEventListener("touchend", arreterTrace, { passive: true });
  document.addEventListener("mouseleave", arreterTrace);
  window.addEventListener("blur", arreterTrace);

  redimensionner();
})();