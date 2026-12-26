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
