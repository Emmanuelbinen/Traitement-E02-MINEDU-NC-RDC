# -*- coding: utf-8 -*-
"""Point d'entrée du moteur : lecture, contrôles choisis, export."""

import json
import os
import re

from . import controles, export, lecture
from .lecture import ErreurE02

NOMS_AFFICHES = {
    "doublons": "doublons de candidats",
    "codes": "codes d'établissement",
    "option": "option incorrecte",
    "entetes": "en-têtes incomplets",
    "sexe": "sexe manquant",
    "dates": "dates de naissance",
}


def _nom_sortie(nom_fichier):
    base = os.path.splitext(os.path.basename(nom_fichier or "classeur"))[0]
    base = re.sub(r'[\\/:*?"<>|]+', "-", base).strip() or "classeur"
    return base + "-Resultats.xlsx"


def lancer(chemin_entree, chemin_sortie, nom_fichier, cles_json, rapporter):
    """
    Exécute les contrôles demandés.
    rapporter(pct, libelle) : pour la barre de progression de la page.
    Retourne un texte JSON (résumé) ; le classeur de résultats est écrit dans chemin_sortie.
    """
    cles = json.loads(cles_json)
    choisis = [(cle, fonction) for cle, fonction in controles.CONTROLES if cle in cles]
    if not choisis:
        raise ErreurE02("Aucune vérification sélectionnée.")

    # 1) Lecture (3 % -> 40 %)
    rapporter(2, "Ouverture du classeur…")
    donnees = lecture.lire_classeur(
        chemin_entree, lambda pct, libelle: rapporter(3 + pct * 0.37, libelle))

    if not donnees["blocs"]:
        raise ErreurE02("Aucun en-tête E02 reconnu (PROVINCE, ÉTABLISSEMENT, OPTION…). "
                        "Vérifiez que ce fichier est bien un classeur E02.")

    # 2) Contrôles (40 % -> 92 %)
    resultats, avertissements = [], []
    total = len(choisis)
    for i, (cle, fonction) in enumerate(choisis):
        rapporter(40 + 52 * i / total, "Vérification : %s…" % NOMS_AFFICHES[cle])
        r = fonction(donnees)
        resultats.append(r)
        for a in r["avertissements"]:
            if a not in avertissements:
                avertissements.append(a)

    # 3) Export (93 % -> 99 %)
    rapporter(93, "Écriture du fichier de résultats…")
    infos = {
        "nom": nom_fichier, "feuilles": len(donnees["feuilles"]),
        "blocs": len(donnees["blocs"]), "candidats": len(donnees["candidats"]),
        "avertissements": avertissements,
    }
    export.ecrire_classeur(resultats, infos, chemin_sortie)
    rapporter(99, "Finalisation…")

    return json.dumps({
        "nom_sortie": _nom_sortie(nom_fichier),
        "stats": {"feuilles": infos["feuilles"], "blocs": infos["blocs"],
                  "candidats": infos["candidats"]},
        "resume": [{"cle": r["cle"], "titre": r["titre"], "nb": r["nb"], "detail": r["detail"]}
                   for r in resultats],
        "avertissements": avertissements,
    }, ensure_ascii=False)