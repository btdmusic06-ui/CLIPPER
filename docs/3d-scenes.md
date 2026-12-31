# 3D scenes

3D scenes is a page of CLIPEX Studio that models and renders a jet flying through a river canyon, using [Three.js](https://threejs.org) (MIT). Everything is drawn on the user's PC, so it works offline and uses no credits.

## Files

All in `desktop/src/renderer/src/scene3d/`:

| File | What it does |
| --- | --- |
| `hardSurface.ts` | The modeling kit. `loft` stretches a skin over cross-sections, `wing` makes a tapered wing, and `jetParts` builds the jet from them |
| `jet.ts` | Puts the parts together, with paint, panel lines, glass and engine flames |
| `shaders.ts` | Rock, sky, water, particles, and the haze, motion blur and bloom passes |
| `jetCanyon.ts` | The scene: flight path, cameras, lighting and drawing |
| `settings.ts` | What people can change, and when each part appears in a build-up |
| `exporter.ts` | Draws every frame in order and saves the video |

The page is `views/Scene3DView.tsx`. The main process (`desktop/src/main/effectFiles.ts`) encodes the frames with FFmpeg.

## Finished videos

Videos are H.264 `.mp4` files without sound, saved in `Videos/CLIPEX Effects/3D Scenes`. Rendering does not have to keep up with real time, so a slow PC gives the same video, only later. The same settings reuse the video already made. If the scene changes how it draws, raise `SCENE_VERSION` in `settings.ts`, or older videos are reused.

## Adding another model

1. Build its parts with `loft` and `wing`, as `jetParts` does.
2. Give it a class like `Jet`, with `paint` and `update`.
3. Add a test for its size and symmetry in `scene3d.test.ts`.

## Limits

- The jet canyon is the only scene. Models cannot be imported or edited by hand.
- The longest video is 20 seconds.
- The web version shows the preview, but saving needs the Windows app.
- It needs WebGL 2.
