#!/usr/bin/env python3
"""Insère l'entrée node_modules/jsqr dans le package-lock.json du frontend.

jsqr@1.4.0 : zéro dépendance, entrée verrouillée au hash d'intégrité officiel
du registre npm (https://registry.npmjs.org/jsqr/1.4.0).
"""
import json
import sys

LOCK = "/home/z/my-project/dev-work/frontend/package-lock.json"

INTEGRITE = "sha512-dxLob7q65Xg2DvstYkRpkYtmKm2sPJ9oFhrhmudT1dZvNFFTlroai3AWSpLey/w5vMcLBXRgOJsbXpdN9HzU/A=="

with open(LOCK, encoding="utf-8") as f:
    lock = json.load(f)

paquets = lock.get("packages", {})
if "node_modules/jsqr" in paquets:
    print("jsqr déjà présent dans le lock — rien à faire")
    sys.exit(0)

entree = {
    "version": "1.4.0",
    "resolved": "https://registry.npmjs.org/jsqr/-/jsqr-1.4.0.tgz",
    "integrity": INTEGRITE,
    "license": "MIT",
}
paquets["node_modules/jsqr"] = entree

# On réinsère les paquets triés (npm écrit le lock trié) pour garder la
# lisibilité de l'outil.
lock["packages"] = {cle: paquets[cle] for cle in sorted(paquets, key=lambda c: (c != "", c))}

with open(LOCK, "w", encoding="utf-8") as f:
    json.dump(lock, f, indent=2, ensure_ascii=False)
    f.write("\n")

print("node_modules/jsqr inséré :", entree["resolved"])
