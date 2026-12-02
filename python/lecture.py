# -*- coding: utf-8 -*-
"""
Lecture UNIQUE du classeur E02.

Chaque feuille = une option. Chaque feuille contient plusieurs blocs :
    en-tête (PROVINCE ... SESSION)  +  tableau des candidats.
Ce module découpe le classeur en blocs et en candidats. Les contrôles
(controles.py) travaillent ensuite sur ces données, sans relire le fichier.
"""

import re
import unicodedata
from datetime import datetime, date

from openpyxl import load_workbook

LABELS_ENTETE = ("PROVINCE", "TERRITOIRE", "MILIEU", "CENTRE", "ETABLISSEMENT",
                 "OPTION", "ORDRE", "GESTION", "SESSION")


class ErreurE02(Exception):
    """Erreur dont le message est destiné à l'utilisateur."""


# --------------------------------------------------------------------------
# OUTILS
# --------------------------------------------------------------------------
def nettoyer(v):
    """Valeur de cellule -> texte propre."""
    if v is None:
        return ""
    if isinstance(v, (datetime, date)):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r"\s+", " ", str(v)).strip()


def norm(texte):
    """Majuscules, sans accents, espaces simplifiés (pour comparer)."""
    t = unicodedata.normalize("NFD", nettoyer(texte))
    t = "".join(c for c in t if unicodedata.category(c) != "Mn").upper()
    t = re.sub(r"[^A-Z0-9 ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def nom_label(texte):
    """'MILIEU*:' -> 'MILIEU' ; None si la cellule n'est pas un label."""
    brut = nettoyer(texte)
    if not brut.endswith(":"):
        return None
    lab = norm(brut.replace("*", ""))
    return lab if (lab in LABELS_ENTETE or lab == "CODE") else None


def valeur_apres(textes, i):
    for j in range(i + 1, len(textes)):
        if textes[j]:
            return textes[j], j
    return "", len(textes)


def lire_valeur_et_code(textes, i):
    """'LABEL: valeur CODE: code' -> (valeur, code). Tolère valeur ou code vides."""
    valeur, j = valeur_apres(textes, i)
    if valeur and nom_label(valeur):
        if nom_label(valeur) == "CODE":           # pas de valeur, directement CODE:
            code, _ = valeur_apres(textes, j)
            return "", re.sub(r"\s+", "", code)
        return "", ""                             # label suivant : rien à lire
    code = ""
    k, kj = valeur_apres(textes, j)
    if k and nom_label(k) == "CODE":
        code, _ = valeur_apres(textes, kj)
        if nom_label(code):
            code = ""
    return valeur, re.sub(r"\s+", "", code)


def detecter_colonnes(textes):
    """Si la ligne est l'en-tête du tableau, retourne {champ: index}."""
    normes = [norm(t) for t in textes]
    if "NOM" in normes and "POSTNOM" in normes and "PRENOM" in normes:
        cols = {"nom": normes.index("NOM"),
                "postnom": normes.index("POSTNOM"),
                "prenom": normes.index("PRENOM")}
        for idx, t in enumerate(normes):
            if "MATRICULE" in t:
                cols["matricule"] = idx
            elif "LIEU" in t:
                cols["lieu"] = idx
            elif "DATE" in t:
                cols["date"] = idx
            elif t == "SEXE":
                cols["sexe"] = idx
        return cols
    return None


def val(textes, cols, champ):
    idx = cols.get(champ)
    return textes[idx] if idx is not None and idx < len(textes) else ""


# --------------------------------------------------------------------------
# LECTURE
# --------------------------------------------------------------------------
def lire_classeur(chemin, rapporter=None):
    """
    Lit tout le classeur et retourne :
        {"feuilles": [...], "blocs": [...], "candidats": [...]}

    bloc     : {"feuille", "ligne", "info": {LABEL: (valeur, code)}, "cols", "tableau", "nb_candidats"}
    candidat : {"bloc", "feuille", "ligne", "matricule", "nom", "postnom", "prenom",
                "nom_complet", "lieu", "date_brut", "date_txt", "sexe"}

    `rapporter(pct, libelle)` reçoit un pourcentage de 0 à 100 pour la lecture.
    """
    rapporter = rapporter or (lambda pct, libelle: None)

    try:
        wb = load_workbook(chemin, read_only=True, data_only=True)
    except Exception as e:
        raise ErreurE02("Impossible d'ouvrir le fichier : ce n'est pas un classeur "
                        "Excel (.xlsx) valide.") from e

    feuilles = list(wb.worksheets)
    n = max(len(feuilles), 1)
    blocs, candidats = [], []

    for k, ws in enumerate(feuilles):
        base = k / n
        part = 1 / n
        libelle = "Lecture de la feuille « %s »…" % ws.title
        rapporter(base * 100, libelle)

        total = getattr(ws, "max_row", None)
        total = total if isinstance(total, int) and total > 0 else None
        courant = None

        for num, ligne in enumerate(ws.iter_rows(min_row=1, values_only=True), start=1):
            if total and num % 500 == 0:
                rapporter((base + part * min(num / total, 1)) * 100, libelle)

            brutes = list(ligne)
            textes = [nettoyer(c) for c in brutes]
            if not any(textes):
                continue

            # 1) En-tête des colonnes du tableau
            cols = detecter_colonnes(textes)
            if cols:
                if courant is None:      # tableau sans en-tête de bloc : on le garde quand même
                    courant = {"feuille": ws.title, "ligne": num, "info": {},
                               "cols": {}, "tableau": False, "nb_candidats": 0}
                    blocs.append(courant)
                courant["cols"] = cols
                courant["tableau"] = True
                continue

            # 2) Ligne d'en-tête de bloc (PROVINCE, ETABLISSEMENT, ...)
            lab, pos = None, 0
            for i, t in enumerate(textes):
                l = nom_label(t) if t else None
                if l and l != "CODE":
                    lab, pos = l, i
                    break
            if lab:
                if courant is None or courant["tableau"] or lab in courant["info"]:
                    courant = {"feuille": ws.title, "ligne": num, "info": {},
                               "cols": {}, "tableau": False, "nb_candidats": 0}
                    blocs.append(courant)
                courant["info"][lab] = lire_valeur_et_code(textes, pos)
                continue

            # 3) Ligne candidat
            if courant is None or not courant["tableau"]:
                continue
            cols = courant["cols"]
            nom, postnom, prenom = (val(textes, cols, c) for c in ("nom", "postnom", "prenom"))
            if not (nom or postnom or prenom):
                continue

            idx_date = cols.get("date")
            courant["nb_candidats"] += 1
            candidats.append({
                "bloc": courant, "feuille": ws.title, "ligne": num,
                "matricule": val(textes, cols, "matricule"),
                "nom": nom, "postnom": postnom, "prenom": prenom,
                "nom_complet": re.sub(r"\s+", " ", "%s %s %s" % (nom, postnom, prenom)).strip(),
                "lieu": val(textes, cols, "lieu"),
                "date_brut": brutes[idx_date] if idx_date is not None and idx_date < len(brutes) else None,
                "date_txt": val(textes, cols, "date"),
                "sexe": val(textes, cols, "sexe"),
            })

    wb.close()
    rapporter(100, "Lecture terminée")
    return {"feuilles": [ws.title for ws in feuilles], "blocs": blocs, "candidats": candidats}