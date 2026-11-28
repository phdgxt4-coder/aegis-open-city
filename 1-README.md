# AEGIS Open City (phone-first HTML5 3D game)

Open-world Nova City prototype. Egyptian Arabic UI, landscape layout, plain static files (three.js r180 included in vendor/, no build step, no API keys).

## Run
ES modules need http, not file://.

    cd aegis-open-city
    python3 -m http.server 8000
    # open http://localhost:8000

Phone: left half of the screen is a floating stick, right half drags the camera, the "مسح" button scans. Desktop: WASD, Shift to run, Q/E camera, F scan.

## Current content
Missions: Lost Signal, collect parts (Pulse Pistol), Security Drone, circuit puzzle, AEGIS machines, Financial District (reach). Save: localStorage key aegis_open_v2.
fallback_n3/open.js is the previous mission chain. Copy it over open.js to restore it.

## Excluded on purpose
- Mixkit mp3 files (not redistributable). This build does not use any: all sound is generated in audio.js.
- No secrets or tokens exist in these files.
- The old 4-district build and 2D build are separate and not included.

## Licences (be honest before publishing)
- vendor/: three.js r180 and addons, MIT. Keep the licence notice.
- models/body.glb, ual.glb, outfit.glb, gear.glb, hair_buzzed.glb are the character and animation models. Their per-file source and licence rows are NOT recorded in the project's ASSETS_LICENSES.md (only RobotExpressive, Knight and the Quaternius mechs are, and some of those were not re-checked on the source page). Verify each file's source and licence before making the repo public, or remove them.
- Drones, robots, buildings, signs and effects are generated in code.
