# Effects

Effects is a section of CLIPEX Studio with original transitions, overlays, color looks, sounds and titles. People preview one, change it, and drag the finished file into any video editor, or make a new video with it on a clip.

## How it works

Every effect is a recipe with settings, not a stock file. `desktop/src/renderer/src/effects/catalog.ts` lists them. CLIPEX draws or synthesises the file on the user's PC.

| Kind | Made by | File |
| --- | --- | --- |
| Transitions, overlays | WebGL shaders (`shaders.ts`) | ProRes 4444 `.mov` with transparency |
| Titles | Canvas (`titles.ts`) | ProRes 4444 `.mov` with transparency |
| Looks | One color function (`looks.ts`) | 33-point `.cube`, for Rec. 709 footage |
| Sounds | Synthesis (`sounds.ts`) | 48 kHz stereo `.wav` |

- The preview and the finished file use the same drawing code.
- A transition is empty on its first and last frames and covers the whole picture in the middle, so its middle goes on the cut.
- Overlays loop without a jump.
- If a recipe changes how it draws, raise `RECIPE_VERSION` in `exporter.ts`. Otherwise older files are reused.

## Files

Finished files go to `Videos/CLIPEX Effects`. Editing projects link to them, so CLIPEX never deletes or changes a finished file. Unfinished files end in `.part`. Set `CLIPPER_EFFECTS_DIR` to use another folder in tests.

The main process (`desktop/src/main/effectFiles.ts`) picks every file name, and only files inside this folder can be dragged out or shown.

Favorites and saved versions are stored in the app's local storage on that PC.

## Origin of the assets

Everything in the catalogue was written for CLIPEX as code. It contains no outside footage, audio, artwork or fonts. Titles are drawn with fonts already installed in Windows.

## Limits

- The web version can preview effects, but saving, dragging and making videos need the Windows app.
- Looks and "Make a video with this effect" expect ordinary (SDR, Rec. 709) footage. HDR clips are not converted.
- Not included yet: music, AI search, Mac.

## Original motion, light, style and sound expansion

The independent expansion adds **40 original recipes** for a total of 178:
45 transitions (+9), 41 overlays (+7), 30 looks (+8), 35 sounds (+8) and
27 titles (+8). The New shelf and individual badges make the pack discoverable;
search, favorite, editable recipe controls and saved versions remain available.
All prior effect IDs, settings, file keys and previously exported files remain
unchanged; no migration, stock asset import or entitlement change.

Inspiration is the broad editing categories (paper/mask/light/camera, nature,
filters, motion typography, sound effects) described by the public CapCut
editing guide, https://www.capcut.com/resource/how-to-use-capcut . These are
independently authored WebGL/Canvas/grade/synthesis programs, not CapCut
templates, fonts, assets or audio. New sounds are original nonmusical
procedural effects, including cloth sweep, latch, air release, snap, glass tap,
reel movement, paper crumple and water drop. No music is included.

Examples:
- Ripped Paper uses a feathered ragged edge, procedural fibers and variable
  paper texture; Aperture Blades, Silk Fold and Ocean Foam use distinct spatial
  fields and animated color shading. Defocus Veil and Radial Rush are optical
  **cover** transitions for a cut, not footage-resampling zoom/blur transitions.
- Northern Lights, water caustics, lens condensation, prismatic reflections,
  celebration bursts, pollen and hologram waves are real time-varying alpha
  overlays; edit density/brightness, appropriate size/softness, timing and
  colors with the same renderer used for export.
- Looks use the shared Rec.709 strength/grade function and full 33³ LUT export;
  the new grades target night, silver portrait, warm food, travel, city neon,
  autumn, porcelain and chrome moods.
- Eight animated Canvas title programs have their own composition and
  entrance/exit: editorial, marker highlight, location, neon, bulletin,
  postcard, stacked headline and cinema credit. Text, color, installed font,
  duration and scale are editable. A local font fallback can differ by OS.
- Sounds are synthesized locally with editable tone, pitch, duration and level,
  and exported as 48kHz stereo WAV through the existing native bridge.

The browser continues to preview and edit recipes; the existing Windows
application is required for native file export/drag/apply. No public activation
or release version is implied by the source candidate.

### Review verification

Cloud review exercised the exact shared renderer via packaged headless Chromium
and the actual EffectFiles / FFmpeg native export backend at bounded 320×180,
13 sampled frames per animated asset. All 40 added recipes passed:
24 visual ProRes 4444 files with alpha and 13 decodable frames; all 9 new
transitions clear first/last and fully cover the midpoint; animated assets have
distinct frames and their edited parameter changed actual pixels. All 8 LUTs
have 33³ entries and all 8 WAVs are 48kHz stereo. The improved Northern Lights
overlay was re-rendered with the same checks after visual review. Actual
EffectsView browser smoke passed the New shelf with 40 recipes, selection,
edited slider, saved custom version, favorite, search and native-export-only
browser restriction, without page errors. The test did not access production
accounts or data. No Windows packaging/installer smoke was attempted while
the personal PC was unavailable.

The pre-existing cloud native FFmpeg test for explicit ProRes color-space tag
expects bt709 but this host's FFmpeg 7.1.6 reports unknown despite existing
export arguments; the rest of the untouched native EffectFiles suite,
including applying effects to footage, passed. That exact version-dependent
metadata assertion remains to be verified with the application's shipped
Windows FFmpeg. Existing export backend and settings were not changed here.
