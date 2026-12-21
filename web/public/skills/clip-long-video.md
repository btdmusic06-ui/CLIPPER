---
name: clip-long-video
description: Turn a long video or a link into short captioned clips with CLIPPER.
---

# Clip a long video

Use the CLIPPER tools to turn one long video into short clips.

1. Get the source. If the user gave a link, use it. If they described a video, call `search_videos` and let them pick. If the file is on their computer, ask them to upload it in CLIPPER Studio, then find it with `list_projects`.
2. Call `import_video` with the link. Pass what they are looking for as `query`, in their words. Choose `target_length` only if they asked for short, medium or long clips.
3. Call `get_project` every so often until `status` is `complete`. Tell the user which step it is on. If it is `failed`, report the error as written and stop.
4. Call `get_clips`. List each clip with its length, one line on what happens in it, and its download link.
5. Ask which clips to tighten or restyle, and use `edit_clip` for those.

Only clip videos the user has the right to use.
