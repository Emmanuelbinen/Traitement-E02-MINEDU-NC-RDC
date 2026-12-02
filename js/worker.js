/* Worker : charge Python (Pyodide) + openpyxl, puis exécute le moteur E02 (dossier python/).
   Tout se passe ici, dans un processus séparé : la page reste fluide pendant le traitement. */
"use strict";

var PYODIDE_VERSION = "0.29.3";
var PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v" + PYODIDE_VERSION + "/full/";
var MODULES = ["lecture.py", "controles.py", "export.py", "moteur.py"];
var DOSSIER = "/e02pkg";

var pyodide = null;
var moteur = null;

function etat(pct, message) {
  self.postMessage({ type: "etat", pct: pct, message: message });
}

// Garde seulement la dernière ligne utile d'une erreur Python
function messageErreur(e) {
  var texte = String((e && e.message) || e || "Erreur inconnue").trim();
  var lignes = texte.split("\n").filter(function (l) { return l.trim(); });
  var derniere = lignes.length ? lignes[lignes.length - 1] : texte;
  return derniere.replace(/^[A-Za-z_][\w.]*(Error|Exception|E02):\s*/, "");
}

async function chargerOpenpyxl() {
  try {
    await pyodide.loadPackage("openpyxl");
    await pyodide.runPythonAsync("import openpyxl");
  } catch (e) {
    // Secours : installation depuis PyPI
    etat(60, "Installation d'openpyxl (méthode de secours)…");
    await pyodide.loadPackage("micropip");
    var micropip = pyodide.pyimport("micropip");
    await micropip.install("openpyxl");
    await pyodide.runPythonAsync("import openpyxl");
  }
}

async function installerModules(base, version) {
  pyodide.FS.mkdirTree(DOSSIER + "/e02");
  pyodide.FS.writeFile(DOSSIER + "/e02/__init__.py", "");

  for (var i = 0; i < MODULES.length; i++) {
    var url = base + "python/" + MODULES[i] + "?v=" + encodeURIComponent(version || "1");
    var reponse = await fetch(url);
    if (!reponse.ok) {
      throw new Error("Fichier introuvable : python/" + MODULES[i] + " (code " + reponse.status + ")");
    }
    pyodide.FS.writeFile(DOSSIER + "/e02/" + MODULES[i], await reponse.text());
  }

  pyodide.runPython(
    "import sys\n" +
    "if '" + DOSSIER + "' not in sys.path:\n" +
    "    sys.path.insert(0, '" + DOSSIER + "')\n"
  );
  moteur = pyodide.pyimport("e02.moteur");
}

async function initialiser(base, version) {
  try {
    etat(3, "Chargement de Python…");
    importScripts(PYODIDE_URL + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: PYODIDE_URL });

    etat(50, "Chargement d'openpyxl…");
    await chargerOpenpyxl();

    etat(85, "Chargement du moteur E02…");
    await installerModules(base, version);

    etat(100, "Prêt");
    self.postMessage({ type: "pret" });
  } catch (e) {
    self.postMessage({ type: "erreur_init", message: messageErreur(e) });
  }
}

async function analyser(m) {
  var entree = "/tmp/entree.xlsx";
  var sortie = "/tmp/resultats.xlsx";

  try {
    if (!moteur) throw new Error("Le moteur Python n'est pas encore prêt.");

    pyodide.FS.writeFile(entree, new Uint8Array(m.buffer));

    var rapporter = function (pct, libelle) {
      self.postMessage({ type: "progression", pct: pct, libelle: libelle });
    };

    var json = moteur.lancer(entree, sortie, m.nom, JSON.stringify(m.controles), rapporter);
    var resume = JSON.parse(json);

    var copie = pyodide.FS.readFile(sortie).slice();
    self.postMessage({ type: "termine", resume: resume, classeur: copie.buffer }, [copie.buffer]);
  } catch (e) {
    self.postMessage({ type: "erreur", message: messageErreur(e) });
  } finally {
    try { pyodide.FS.unlink(entree); } catch (e1) {}
    try { pyodide.FS.unlink(sortie); } catch (e2) {}
  }
}

self.onmessage = function (e) {
  var m = e.data || {};
  if (m.type === "init") initialiser(m.base, m.version);
  else if (m.type === "analyser") analyser(m);
};