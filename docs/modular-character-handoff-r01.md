# FEED DAYS modular character handoff — Starter E R01

Owner approved FD-STARTER-EQUIP-E-P01 and explicitly authorized game import.
Baseline commit before import: 6fd70966c86f7d32d3e9f1c4993124987059ebe7
This release adds the approved E-facing male starter outfit as cosmetic idle/run only, for unarmed or single supported one-handed sword. The existing game remains responsible for actual equipment, combat, collision, save data and movement. Legacy render paths remain for other directions (including W), female characters, attacks, mounts, helmets, armor, other equipped gear and dual wield. `?modular=0` disables the new renderer. No new inventory item or stats have been introduced.

## Locked source standards
- Head: original purple-haired E atlas; existing idle/blink clock. Approved full body FD-FULL-E-P05; head alignment from P04.
- Lower body FD-LOWER-E-4PART-P05; P04 proportions: waist 46x34, thigh 27x62, shin 22x58, foot 39x23 pixels. Hip-knee 44 px, knee-ankle 42 px. No scaling per frame.
- Equip anchors FD-E-EQUIP-ANCHORS-R01. Starter P01: black striped shorts and sandals, existing white tank. Grip hand default; relax hand retained for future.
- 384x384 source canvas, feet anchor (192,368), runtime scale 1.3, run 4 frames at 150ms. Two-direction future design E/W; W NOT approved/imported yet.
- Runtime module stores lossless compiled body atlases with separate head. Source approved armed idle + four run frames reconstructed pixel-exact locally before export. Unarmed version omits only the test sword layer. Armed sprite uses the approved generic sword; actual gameplay weapon is unchanged.
- Source backups in personal Library /Feed Days/: FD-STARTER-EQUIP-E-P01(1).zip; FD-E-EQUIP-ANCHORS-R01(1).zip; FD-LOWER-E-4PART-P05-skin-pack(1).zip; starter-modular-e-r01.js.
- Equipment is precomposited in runtime art for now; independent equipment switching is NOT implemented for the new rig. Do not claim new attack or W art complete. Preserve approved pixels and source proportions. Next: in-game iPad check, W visual, attack approval, item-driven equipment overlays; benchmark before expanding. Do not redraw approved assets without owner request.

## Validation
Local source compositor checked exact reconstruction for five approved poses, alpha and visible pixels retained in lossless WebP. JS syntax and mock draw/eligibility checks passed; actual browser/iPad play and FPS not yet verified.
