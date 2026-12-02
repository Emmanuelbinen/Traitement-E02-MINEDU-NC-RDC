# -*- coding: utf-8 -*-
"""Écriture du classeur de résultats : une feuille "Résumé" + une feuille par contrôle."""

from datetime import datetime

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

POLICE = Font(name="Arial", size=10)
GRAS = Font(name="Arial", size=10, bold=True)
TITRE = Font(name="Arial", size=14, bold=True)
GRIS_NOTE = Font(name="Arial", size=10, italic=True, color="666666")
FOND_ENTETE = PatternFill("solid", start_color="D9D9D9")
TEINTES = {
    "orange": PatternFill("solid", start_color="FCE4D6"),
    "jaune": PatternFill("solid", start_color="FFF2CC"),
    "gris": PatternFill("solid", start_color="F2F2F2"),
}
FIN = Side(style="thin", color="999999")
BORDURE = Border(left=FIN, right=FIN, top=FIN, bottom=FIN)


def _entetes(ws, ligne, titres):
    for i, t in enumerate(titres, start=1):
        c = ws.cell(row=ligne, column=i, value=t)
        c.font, c.fill, c.border = GRAS, FOND_ENTETE, BORDURE
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def _ecrire_feuille(ws, r):
    colonnes = r["colonnes"]
    _entetes(ws, 1, colonnes)
    derniere = len(colonnes)

    for n, valeurs in enumerate(r["lignes"], start=2):
        teinte = TEINTES.get(r["teintes"][n - 2]) if r["teintes"] else None
        for col, v in enumerate(valeurs, start=1):
            c = ws.cell(row=n, column=col, value=v)
            c.font, c.border = POLICE, BORDURE
            if (col - 1) in r["texte"]:
                c.number_format = "@"
            c.alignment = Alignment(
                vertical="center",
                wrap_text=(col == derniere),
                horizontal="center" if r["alignements"][col - 1] == "c" else "left")
            if teinte:
                c.fill = teinte

    if not r["lignes"]:
        c = ws.cell(row=2, column=1, value="Aucune anomalie détectée.")
        c.font = GRIS_NOTE

    for i, w in enumerate(r["largeurs"], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    if r["lignes"]:
        ws.auto_filter.ref = "A1:%s%d" % (get_column_letter(derniere), len(r["lignes"]) + 1)


def _ecrire_resume(ws, resultats, infos):
    ws["A1"] = "Résultats de la vérification — fichiers E02"
    ws["A1"].font = TITRE
    ws["A2"] = "Fichier analysé : %s" % infos["nom"]
    ws["A3"] = "Date du traitement : %s" % datetime.now().strftime("%d/%m/%Y %H:%M")
    ws["A4"] = ("%d feuille(s) · %d en-tête(s) d'établissement · %d candidat(s) lus"
                % (infos["feuilles"], infos["blocs"], infos["candidats"]))
    for ref in ("A2", "A3", "A4"):
        ws[ref].font = POLICE

    _entetes(ws, 6, ["Vérification", "Anomalies", "Détail", "Feuille des résultats"])
    ligne = 7
    for r in resultats:
        valeurs = [r["titre"], r["nb"], r["detail"], r["feuille"]]
        for col, v in enumerate(valeurs, start=1):
            c = ws.cell(row=ligne, column=col, value=v)
            c.font, c.border = POLICE, BORDURE
            c.alignment = Alignment(vertical="center", wrap_text=(col == 3),
                                    horizontal="center" if col == 2 else "left")
            if col == 2 and r["nb"] > 0:
                c.font = Font(name="Arial", size=10, bold=True, color="C42A34")
        ligne += 1

    if infos["avertissements"]:
        ligne += 1
        ws.cell(row=ligne, column=1, value="À noter").font = GRAS
        for texte in infos["avertissements"]:
            ligne += 1
            c = ws.cell(row=ligne, column=1, value=texte)
            c.font, c.fill = POLICE, TEINTES["jaune"]
            ws.merge_cells(start_row=ligne, start_column=1, end_row=ligne, end_column=4)
            c.alignment = Alignment(wrap_text=True, vertical="top")
            ws.row_dimensions[ligne].height = 30

    for i, w in enumerate([34, 12, 80, 26], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def ecrire_classeur(resultats, infos, chemin):
    """resultats : liste de résultats (controles.py) ; infos : nom, feuilles, blocs, candidats."""
    wb = Workbook()
    resume = wb.active
    resume.title = "Résumé"
    _ecrire_resume(resume, resultats, infos)
    for r in resultats:
        _ecrire_feuille(wb.create_sheet(r["feuille"]), r)
    wb.save(chemin)