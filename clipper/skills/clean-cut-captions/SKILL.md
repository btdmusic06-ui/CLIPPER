---
name: clean-cut-captions
description: Tighten a talking clip by cutting pauses and filler words and adding word-synced captions.
---

# Clean cut with captions

For a talking clip that needs to move faster.

1. Find the project with `list_projects`, then the clip with `get_clips`. Ask if it is not clear which clip.
2. Call `edit_clip` with a prompt such as "tight jump cuts, remove pauses, karaoke captions". Keep the user's caption preference: karaoke, bounce, box highlight or no captions.
3. Use 9:16 for TikTok, Reels and Shorts unless they ask for another shape.
4. Report the new length, what was applied and the download link.
5. For a change, call `edit_clip` again on the same clip with the whole instruction, including what they liked last time. Each call renders a fresh revision from the original clip.
