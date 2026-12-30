"""Garde-fou shell Averon — parité Hub (audit 2026-12-30).

Vérifie : coque ≥768px (shell-desktop), sidebar 228/74, cibles ≥44px
dans le shell, zéro `animate-spin`, gouttière + safe-areas, anti-zoom
iOS 16px, scroll-to-top au re-clic, aria-current, drawer plein
translateX, thème data-theme synchronisé. Aucune connexion requise.

Usage : python scripts/verify-averon-shell.py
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


globals_css = text("app/globals.css")
shell = text("components/layout/AveronShell.tsx")
layout = text("app/layout.tsx")
app = text("components/AveronApp.tsx")
button = text("components/ui/averon-button.tsx")
tsx_sources = "\n".join(
    p.read_text(encoding="utf-8")
    for p in ROOT.rglob("*.tsx")
    if "node_modules" not in p.parts and ".next" not in p.parts
)

print("1. Coque et dimensions (parité Hub)")
check("variante shell-desktop définie", "@custom-variant shell-desktop" in globals_css)
check("variante shell-mobile définie", "@custom-variant shell-mobile" in globals_css)
check("sidebar dès la coque bureau", "shell-desktop:flex" in shell)
check("sidebar 228/74", "w-[228px]" in shell and "w-[74px]" in shell)
check("transition sidebar 280ms token", "duration-[280ms]" in shell)
check("drawer translateX plein", "x: '-100%'" in shell and "calc(100vw-3.5rem)" in shell)
check("drawer dialog", 'role="dialog"' in shell and 'aria-modal="true"' in shell)

print("2. Cibles tactiles et contrôles")
check("contrat .btn 44px", ".btn {" in globals_css and "min-height: 44px" in globals_css)
check("composant bouton 44px (IconButton)", "btn-icon" in button)
check("plus aucun min-h-[40px] dans les composants", "min-h-[40px]" not in tsx_sources)
check("plus aucun min-h-[36px]/[38px]", "min-h-[36px]" not in tsx_sources and "min-h-[38px]" not in tsx_sources)

print("3. Espaces et safe-areas")
check("gouttière token", ".averon-gutter-x" in globals_css and "averon-gutter-x" in shell)
check("safe-area basse consommée", "--averon-safe-bottom" in shell)
check("plus de lg:px-1 dans le shell", "lg:px-1" not in shell)

print("4. Mobile et accessibilité")
check("inputs 16px mobile (!important)", "font-size: 16px !important" in globals_css)
check("scroll-to-top au re-clic", "window.scrollTo({ top: 0, behavior: 'smooth' })" in shell)
check("handleSelectTab branché sur les 3 navs", shell.count("handleSelectTab(item.id)") >= 3,
      f"{shell.count('handleSelectTab(item.id)')} occurrences")
check("aria-current sur la nav active", "aria-current={isActive ? 'page' : undefined}" in shell)

print("5. Motion et thème")
check("plus aucun animate-spin", "animate-spin" not in tsx_sources)
check("spinner tokenisé", ".averon-spinner" in globals_css and "--motion-spin: 900ms" in globals_css)
check("data-theme au bootstrap", "dataset.theme" in layout)
check("data-theme synchronisé au toggle", "dataset.theme" in app)

print()
if failures:
    print(f"{len(failures)} échec(s) :")
    for failure in failures:
        print(f"  FAIL {failure}")
    sys.exit(1)
print("Shell Averon conforme aux garde-fous Hub adaptés.")
