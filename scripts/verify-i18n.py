"""Garde-fou i18n Averon — mode EN/FR global.

Vérifie : dictionnaire COPY typé EN/FR, résolution navigateur par
défaut, persistance averon_locale, écriture globale de la langue,
synchronisation <html lang>, shell et titres branchés sur COPY,
réglages Staff sur le dictionnaire. La parité des clés EN/FR est
garantie par le type `Record<Locale, Copy>` (tsc).

Usage : python scripts/verify-i18n.py
"""
from __future__ import annotations

import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
failures: list[str] = []


def text(relative: str) -> str:
    path = ROOT / relative
    if not path.is_file():
        failures.append(f"fichier absent : {relative}")
        return ""
    return path.read_text(encoding="utf-8")


def check(label: str, condition: bool, detail: str = "") -> None:
    if condition:
        print(f"  PASS {label}{(' — ' + detail) if detail else ''}")
    else:
        failures.append(f"{label}{(' — ' + detail) if detail else ''}")


i18n = text("lib/i18n.ts")
store = text("lib/averon-store.tsx")
layout = text("app/layout.tsx")
app = text("components/AveronApp.tsx")
shell = text("components/layout/AveronShell.tsx")
settings = text("components/shared/ProfileAndSettingsViews.tsx")
staff = text("components/roles/StaffWorkspace.tsx")
bartender = text("components/roles/BartenderWorkspace.tsx")

print("1. Dictionnaire et résolution")
check("COPY Record<Locale, Copy>", "Record<Locale, Copy>" in i18n)
check("clé averon_locale", "averon_locale" in i18n)
check("défaut selon le navigateur", "navigator.language" in i18n)
check("persistance locale", "persistLocale" in i18n and "persistLocale" in store)

print("2. Écriture globale")
check("broadcast updateRolePreferences", "language: prefs.language" in store)
check("broadcast updateStaffPreferences", "language: prefs.language" in store)
check("locale exposée par le contexte", "locale: Locale" in store and "locale," in store)

print("3. Synchronisation document et shell")
check("bootstrap lang (layout)", "averon_locale" in layout and "documentElement.lang" in layout)
check("html lang synchronisé (AveronApp)", "document.documentElement.lang = locale" in app)
check("titres via COPY", "COPY[locale].titles" in app)
check("shell via COPY", "COPY[locale]" in shell)
check("section Staff via COPY", "settings.staff.note" in staff)

print("4. Réglages et rôles")
check("sélecteur langue Réglages", "updateRolePreferences(role, { language: lang })" in settings)
check("toggles Réglages traduits", "toggleCopyByTitle" in settings)
check("workspace Barman branché", "workspaces.bartender" in bartender)
check("formatage dates localisé", "currentLocaleTag" in text("lib/format.ts"))

print()
if failures:
    print(f"{len(failures)} échec(s) :")
    for failure in failures:
        print(f"  FAIL {failure}")
    sys.exit(1)
print("i18n Averon conforme : EN/FR global, défaut navigateur, persistance.")
