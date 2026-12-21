---
name: hooks-and-thumbnails
description: Write opening hooks for clips and render matching thumbnails.
---

# Hooks and thumbnails

1. Call `get_clips` and read each clip's text.
2. For each clip the user cares about, write three short hooks (under eight words) that the clip really delivers on. Do not invent claims the speaker did not make.
3. Let the user choose, then call `generate_thumbnail` with the chosen hook as `headline`. Use 9:16 for vertical platforms and 16:9 for YouTube.
4. Tell them where to find the images: the thumbnails of that clip in CLIPPER Studio.
