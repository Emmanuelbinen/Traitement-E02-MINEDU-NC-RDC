# -*- coding: utf-8 -*-
"""
Les 6 contrôles. Chacun reçoit les données lues par lecture.lire_classeur()
et retourne un dictionnaire "résultat" que export.py sait écrire dans Excel.
"""

import re
from collections import defaultdict
from datetime import datetime, date

from .lecture import nettoyer, norm

# --------------------------------------------------------------------------
# RÉGLAGES
# --------------------------------------------------------------------------
# True : "SANKI NDOLANGA GERARD" et "NDOLANGA SANKI GERARD" = même candidat
IGNORER_ORDRE_DES_NOMS = True

# True : un même code présent dans plusieurs options avec le même nom est listé
LISTER_MEME_ECOLE_PLUSIEURS_OPTIONS = True

AGE_MINIMUM = 16
ANNEE_SESSION_PAR_DEFAUT = 2027   # utilisée si la SESSION n'est pas lisible

CODES_OBLIGATOIRES = (
    ("PROVINCE", "code province"),
    ("MILIEU", "code milieu"),
    ("CENTRE", "code centre"),
    ("ETABLISSEMENT", "code établissement"),
    ("OPTION", "code option"),
    ("GESTION", "code gestion"),
)


# --------------------------------------------------------------------------
# OUTILS COMMUNS
# --------------------------------------------------------------------------
def etab_de(bloc):
    return bloc["info"].get("ETABLISSEMENT", ("", ""))


def _resultat(cle, titre, feuille, colonnes, largeurs, alignements, texte,
              lignes, teintes, nb, detail, avertissements=None):
    return {
        "cle": cle, "titre": titre, "feuille": feuille,
        "colonnes": colonnes, "largeurs": largeurs,
        "alignements": alignements,      # "c" centré, "l" à gauche
        "texte": texte,                  # indices (0, 1, ...) de colonnes à garder en texte
        "lignes": lignes, "teintes": teintes,
        "nb": nb, "detail": detail,
        "avertissements": avertissements or [],
    }


def _feuilles_sans_colonne(donnees, champ, libelle):
    feuilles = []
    for b in donnees["blocs"]:
        if b["tableau"] and champ not in b["cols"] and b["feuille"] not in feuilles:
            feuilles.append(b["feuille"])
    if not feuilles:
        return []
    return ["Colonne %s introuvable dans la feuille %s : tous les candidats de ces "
            "tableaux sont signalés." % (libelle, ", ".join(feuilles))]


# --------------------------------------------------------------------------
# 1) DOUBLONS DE CANDIDATS
# --------------------------------------------------------------------------
def _cle_candidat(nom, postnom, prenom):
    combine = norm("%s %s %s" % (nom, postnom, prenom))
    if IGNORER_ORDRE_DES_NOMS:
        combine = " ".join(sorted(combine.split()))
    return combine


def _norm_date(texte):
    t = nettoyer(texte)
    return re.sub(r"[-.\s]+", "/", t)


def _groupe_meme_date(groupe):
    return len({_norm_date(x["date_txt"]) for x in groupe if x["date_txt"]}) <= 1


def _obs_doublon(groupe, c):
    n = len(groupe)
    codes = [etab_de(x["bloc"])[1] or etab_de(x["bloc"])[0] for x in groupe]
    mon_code = etab_de(c["bloc"])[1] or etab_de(c["bloc"])[0]
    etat = ("Doublon probable (même date de naissance)" if _groupe_meme_date(groupe)
            else "Homonyme possible (dates de naissance différentes) - à vérifier")
    obs = "%s - présent %d fois - Option %s" % (etat, n, c["feuille"])
    if codes.count(mon_code) > 1:
        obs += " - répété dans le même établissement"
    return obs


def doublons_candidats(donnees):
    groupes = defaultdict(list)
    for c in donnees["candidats"]:
        cle = _cle_candidat(c["nom"], c["postnom"], c["prenom"])
        if cle:
            groupes[cle].append(c)
    doublons = {k: v for k, v in groupes.items() if len(v) > 1}

    lignes, teintes = [], []
    numero = 0
    for g, (cle, groupe) in enumerate(sorted(doublons.items())):
        for c in groupe:
            numero += 1
            nom_e, code_e = etab_de(c["bloc"])
            lignes.append([numero, c["nom_complet"], c["lieu"], c["date_txt"], c["sexe"],
                           nom_e, code_e, _obs_doublon(groupe, c)])
            teintes.append("gris" if g % 2 == 1 else None)

    probables = sum(1 for v in doublons.values() if _groupe_meme_date(v))
    homonymes = len(doublons) - probables
    detail = ("%d doublon(s) probable(s) · %d homonyme(s) à vérifier · %d ligne(s) listée(s)"
              % (probables, homonymes, len(lignes))) if doublons else "Aucun doublon détecté"

    return _resultat(
        "doublons", "Doublons de candidats", "Doublons candidats",
        ["N°", "Nom du candidat", "Lieu de naissance", "Date de naissance", "Sexe",
         "Établissement", "Code établissement", "Observation"],
        [6, 38, 20, 16, 8, 34, 18, 70],
        ["c", "l", "l", "c", "c", "l", "c", "l"], [3, 6],
        lignes, teintes, len(doublons), detail)


# --------------------------------------------------------------------------
# 2) CODES D'ÉTABLISSEMENT EN DOUBLE
# --------------------------------------------------------------------------
def codes_etablissement(donnees):
    par_code = defaultdict(list)
    for b in donnees["blocs"]:
        code = re.sub(r"\s+", "", etab_de(b)[1])
        if code:
            par_code[code].append(b)

    lignes, teintes = [], []
    nb_anomalies = nb_normaux = 0
    n = 0

    for code in sorted(par_code):
        groupe = par_code[code]
        if len(groupe) < 2:
            continue

        noms = {norm(etab_de(b)[0]) for b in groupe}
        feuilles = [b["feuille"] for b in groupe]
        repete = len(set(feuilles)) < len(feuilles)

        if len(noms) > 1:
            type_cas, anomalie = "ANOMALIE : même code pour %d noms différents" % len(noms), True
        elif repete:
            type_cas, anomalie = "ANOMALIE : même établissement répété dans la même option", True
        else:
            nb_normaux += 1
            if not LISTER_MEME_ECOLE_PLUSIEURS_OPTIONS:
                continue
            type_cas = ("Même établissement présent dans %d options "
                        "(normal s'il organise plusieurs options)" % len(set(feuilles)))
            anomalie = False

        if anomalie:
            nb_anomalies += 1

        for b in sorted(groupe, key=lambda x: x["feuille"]):
            n += 1
            obs = "%s - Option %s" % (type_cas, b["feuille"])
            centre = b["info"].get("CENTRE", ("", ""))[0]
            if centre:
                obs += " - Centre %s" % centre
            lignes.append([n, etab_de(b)[0], code, obs])
            teintes.append("orange" if anomalie else None)

    detail = ("%d code(s) en anomalie · %d établissement(s) présent(s) dans plusieurs options (normal)"
              % (nb_anomalies, nb_normaux))
    return _resultat(
        "codes", "Codes d'établissement", "Codes établissement",
        ["N°", "Nom établissement", "Code établissement", "Observation"],
        [6, 40, 20, 85], ["c", "l", "c", "l"], [2],
        lignes, teintes, nb_anomalies, detail)


# --------------------------------------------------------------------------
# 3) OPTION INCORRECTE (code option ≠ nom de la feuille)
# --------------------------------------------------------------------------
def _option_conforme(code_option, nom_feuille):
    feuille = re.sub(r"\s+", "", nom_feuille).upper()
    code = code_option.upper()
    if code == feuille:
        return True
    return code in re.findall(r"[A-Z0-9]+", nom_feuille.upper())


def option_incorrecte(donnees):
    lignes, teintes = [], []
    nb_err = nb_man = 0

    for b in donnees["blocs"]:
        if "ETABLISSEMENT" not in b["info"]:
            continue
        nom_e, code_e = etab_de(b)
        opt_nom, opt_code = b["info"].get("OPTION", ("", ""))

        if not opt_code:
            obs = "Code option introuvable dans l'en-tête - à vérifier (feuille %s)" % b["feuille"]
            teinte = "jaune"
            nb_man += 1
        elif not _option_conforme(opt_code, b["feuille"]):
            intitule = " (%s)" % opt_nom if opt_nom else ""
            obs = ("Probablement dans la mauvaise option : placé dans la feuille %s, "
                   "mais son code option est %s%s" % (b["feuille"], opt_code, intitule))
            teinte = "orange"
            nb_err += 1
        else:
            continue

        lignes.append([len(lignes) + 1, nom_e, code_e, b["feuille"], opt_code, obs])
        teintes.append(teinte)

    detail = "%d mauvaise(s) option(s) · %d code(s) option manquant(s)" % (nb_err, nb_man)
    return _resultat(
        "option", "Option incorrecte", "Option incorrecte",
        ["N°", "Nom établissement", "Code établissement", "Option (feuille)",
         "Code option (en-tête)", "Observation"],
        [6, 40, 20, 14, 16, 85], ["c", "l", "c", "c", "c", "l"], [2, 3, 4],
        lignes, teintes, nb_err + nb_man, detail)


# --------------------------------------------------------------------------
# 4) EN-TÊTES INCOMPLETS
# --------------------------------------------------------------------------
def entetes_incomplets(donnees):
    lignes, teintes = [], []

    for b in donnees["blocs"]:
        info = b["info"]
        manques = []

        for lab, libelle in CODES_OBLIGATOIRES:
            if lab not in info:
                manques.append("%s (ligne %s absente)" % (libelle, lab))
            elif not info[lab][1]:
                manques.append(libelle)

        nom_e, code_e = etab_de(b)
        if not nom_e:
            manques.append("nom de l'établissement")

        if manques:
            repere = " ".join(x for x in info.get("CENTRE", ("", "")) if x)
            obs = "Éléments manquants : " + " ; ".join(manques)
            if repere:
                obs += " - Centre " + repere
            lignes.append([len(lignes) + 1, nom_e or "(nom manquant)",
                           code_e or "(code manquant)", b["feuille"], b["ligne"], obs])
            teintes.append("orange")

    detail = "%d en-tête(s) incomplet(s) sur %d" % (len(lignes), len(donnees["blocs"]))
    return _resultat(
        "entetes", "En-têtes incomplets", "En-têtes incomplets",
        ["N°", "Nom établissement", "Code établissement", "Feuille",
         "Ligne de l'en-tête", "Observation"],
        [6, 40, 20, 12, 14, 90], ["c", "l", "c", "c", "c", "l"], [2, 3],
        lignes, teintes, len(lignes), detail)


# --------------------------------------------------------------------------
# 5) SEXE MANQUANT
# --------------------------------------------------------------------------
def sexe_manquant(donnees):
    lignes = []
    for c in donnees["candidats"]:
        if not c["sexe"]:
            nom_e, code_e = etab_de(c["bloc"])
            lignes.append([len(lignes) + 1, c["matricule"], c["nom_complet"], c["lieu"],
                           c["date_txt"], nom_e, code_e, c["feuille"], c["ligne"],
                           "Sexe manquant"])

    detail = ("%d candidat(s) sans sexe sur %d" % (len(lignes), len(donnees["candidats"])))
    return _resultat(
        "sexe", "Sexe manquant", "Sexe manquant",
        ["N°", "N° matricule", "Nom du candidat", "Lieu de naissance", "Date de naissance",
         "Établissement", "Code établissement", "Feuille (option)", "Ligne", "Observation"],
        [6, 13, 38, 20, 16, 34, 18, 14, 8, 18],
        ["c", "c", "l", "l", "c", "l", "c", "c", "c", "l"], [1, 4, 6, 7],
        lignes, [None] * len(lignes), len(lignes), detail,
        _feuilles_sans_colonne(donnees, "sexe", "SEXE"))


# --------------------------------------------------------------------------
# 6) DATES DE NAISSANCE
# --------------------------------------------------------------------------
def _date_existe(a, b, annee):
    """True si la date existe en JJ/MM/AAAA ou en MM/JJ/AAAA."""
    for jour, mois in ((a, b), (b, a)):
        try:
            date(annee, mois, jour)
            return True
        except ValueError:
            continue
    return False


def _controle_age(annee, session):
    age = session - annee
    if age < AGE_MINIMUM:
        return ("Trop jeune : né(e) en %d, soit %d an(s) en %d (minimum %d ans)"
                % (annee, age, session, AGE_MINIMUM))
    return None


def _verifier_date(brut, session):
    """Liste des problèmes d'une date de naissance (vide si elle est correcte)."""
    if isinstance(brut, (datetime, date)):          # vraie date Excel
        pb = _controle_age(brut.year, session)
        return [pb] if pb else []

    texte = "" if brut is None else str(brut).strip()
    if not texte:
        return ["Date de naissance manquante"]

    problemes = []
    interdits = sorted({c for c in texte if not (c.isdigit() or c == "/")})
    if interdits:
        affiche = " ".join("espace" if c == " " else "'%s'" % c for c in interdits)
        problemes.append("Caractère(s) non autorisé(s) : %s "
                         "(seuls les chiffres et '/' sont acceptés)" % affiche)

    parties = texte.split("/")
    structure_ok = (
        len(parties) == 3
        and all(p.isdigit() for p in parties)
        and 1 <= len(parties[0]) <= 2
        and 1 <= len(parties[1]) <= 2
        and len(parties[2]) == 4
    )

    if structure_ok:
        a, b, annee = (int(p) for p in parties)
        if not _date_existe(a, b, annee):
            problemes.append("Date inexistante (ni en JJ/MM/AAAA, ni en MM/JJ/AAAA)")
        else:
            pb = _controle_age(annee, session)
            if pb:
                problemes.append(pb)
    else:
        if not interdits:
            problemes.append("Format incorrect (attendu JJ/MM/AAAA ou MM/JJ/AAAA, "
                             "année sur 4 chiffres)")
        m = re.search(r"(?<!\d)(\d{4})(?!\d)", texte)   # on contrôle l'âge si on lit une année
        if m:
            pb = _controle_age(int(m.group(1)), session)
            if pb:
                problemes.append(pb)
    return problemes


def _annee_session(bloc):
    m = re.search(r"\d{4}", bloc["info"].get("SESSION", ("", ""))[0])
    return int(m.group()) if m else ANNEE_SESSION_PAR_DEFAUT


def dates_naissance(donnees):
    lignes = []
    for c in donnees["candidats"]:
        problemes = _verifier_date(c["date_brut"], _annee_session(c["bloc"]))
        if problemes:
            nom_e, code_e = etab_de(c["bloc"])
            lignes.append([len(lignes) + 1, c["matricule"], c["nom_complet"], c["lieu"],
                           nettoyer(c["date_brut"]), c["sexe"], nom_e, code_e,
                           c["feuille"], c["ligne"], " | ".join(problemes)])

    detail = "%d date(s) incorrecte(s) sur %d candidat(s)" % (len(lignes), len(donnees["candidats"]))
    return _resultat(
        "dates", "Dates de naissance", "Dates incorrectes",
        ["N°", "N° matricule", "Nom du candidat", "Lieu de naissance", "Date de naissance",
         "Sexe", "Établissement", "Code établissement", "Feuille (option)", "Ligne",
         "Observation"],
        [6, 13, 36, 20, 16, 8, 32, 18, 14, 8, 80],
        ["c", "c", "l", "l", "c", "c", "l", "c", "c", "c", "l"], [1, 4, 7, 8],
        lignes, [None] * len(lignes), len(lignes), detail,
        _feuilles_sans_colonne(donnees, "date", "DATE"))


# Ordre d'exécution : (clé utilisée par la page, fonction)
CONTROLES = (
    ("doublons", doublons_candidats),
    ("codes", codes_etablissement),
    ("option", option_incorrecte),
    ("entetes", entetes_incomplets),
    ("sexe", sexe_manquant),
    ("dates", dates_naissance),
)