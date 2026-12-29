export type Center = 'learning' | 'help';

export interface Guide {
  id: string;
  section: string;
  title: string;
  steps: readonly string[];
  tip: string;
  keywords: string;
}

// Bundled with Studio: reading a guide never calls the engine, a provider or a support service.
export const CENTER_NAMES: Record<Center, string> = { learning: 'Learning center', help: 'Help center' };
export const GUIDES: Record<Center, readonly Guide[]> = {
  learning: [
    { id: 'first-clip', section: 'First edit', title: 'Turn a video on your PC into a clip',
      steps: ['On Home, choose Upload and select a video you own or have permission to edit. Choose Start creating.',
        'Open My projects and select the completed project. Preview a clip, then choose Edit clip.',
        'Trim the start and end, check the framing, and use Export to save an MP4. Play the saved file before sharing it.'],
      tip: 'You do not need to connect a social account to export.', keywords: 'import upload cut trim shorts laptop' },
    { id: 'faceless', section: 'Storytelling', title: 'Build a faceless video from your own script',
      steps: ['Open Faceless video. In Topic, describe your idea and enter the words you want read aloud in the script box.',
        'Choose Plan shots from my own script, then check the narration and visual description for each shot.',
        'In Motion, choose My own pictures and add one image per shot. Choose a voice, review the plan in Finish, and render.'],
      tip: 'The story plan is not a finished video. Preview the actual MP4 after the render completes.', keywords: 'faceless storyboard images scenes finish' },
    { id: 'stickman', section: 'Animation', title: 'Make a four-shot Stickman Short',
      steps: ['In desktop builds that include it, open Create → Stickman Creator. In an empty draft, Fill example gives you four lines to edit.',
        'Pick the setting, one or two characters, a local voice and an expression for each shot. Write a brief line for each beat: hook, setup, escalation and payoff.',
        'Review the settings and acknowledgment. When the local engine is ready, choose Generate Short; preview the finished video and choose Download MP4.'],
      tip: 'This is a preset animation tool, not a free-form image generator. Saving the MP4 does not post it.', keywords: 'comic stick figure stickman creator animation cartoon' },
    { id: 'sound', section: 'Audio', title: 'Mix a soundtrack under your narration',
      steps: ['In Faceless video → Voice, select a voice reported by this PC. Choose the no-voice option for timed captions without speech.',
        'In Music, choose an audio file you have rights to use. Start with a low background volume.',
        'Listen to the music preview, then render. Play back a spoken section of the MP4 and lower the music if a word gets lost.'],
      tip: 'No added music is a valid choice. CLIPEX does not include a library of songs.', keywords: 'mp3 wav narration voiceover song volume background' },
  ],
  help: [
    { id: 'socials', section: 'Accounts', title: 'YouTube Shorts or TikTok says “Connection unavailable”',
      steps: ['Open Social accounts and choose Refresh. Read the status for that platform; a button alone does not mean an account is linked.',
        'If it still says Connection unavailable, the sign-in service for that platform is not ready for this installation. A desktop update alone does not guarantee access.',
        'You can still export the MP4. If you choose to share it, upload it yourself in YouTube or TikTok.'],
      tip: 'Never paste a social password, API key or login code into a support message.', keywords: 'publishing social oauth relay connect account cannot post youtube tiktok' },
    { id: 'render', section: 'Rendering', title: 'The local visual model could not render',
      steps: ['Keep your script and storyboard. If another GPU job is running, let it finish before retrying.',
        'To render without generating AI images, open Motion and select My own pictures if it is available.',
        'In Topic, plan one to six shots. In Motion, add one PNG, JPEG or WebP you own to each shot. Review Finish and render.'],
      tip: 'Changing the look alone will not fix a missing model. Imported stills are animated, not redrawn by AI.', keywords: 'failed CUDA VRAM GPU memory offline picture model render error' },
    { id: 'writer', section: 'Writing', title: 'No installed local Ollama writer answered',
      steps: ['If you want local AI writing, start Ollama on this PC and make sure a compatible downloaded model is available. Then retry the local story writer.',
        'To carry on without Ollama, enter the topic and write or paste your own narration in the script box.',
        'Use Plan shots from my own script to split the narration. Review the shot descriptions before rendering.'],
      tip: 'Writing the script yourself does not require an API key.', keywords: 'storyline model writer failed manual script' },
    { id: 'voices', section: 'Audio', title: 'I only see Windows voices',
      steps: ['In Faceless video → Voice, choose Check local voices again.',
        'Kokoro voices appear only when the local model and matching voice pack are configured and available. A voice name marked offline means it runs on this PC.',
        'Use an available Windows voice now, or choose timed captions with no voice.'],
      tip: 'A missing voice pack is separate from the local story writer.', keywords: 'offline david zira kokoro neural narration audio voiceover' },
    { id: 'subtitles', section: 'Captions', title: 'Captions appear twice',
      steps: ['Play the original video outside CLIPEX. Text already visible in the picture is part of the footage.',
        'In the editor, leave the extra caption layer off if the source already displays subtitles. Export a short sample and play the saved file.',
        'If the MP4 has one set but the posted video has two, check the automatic captions in the destination app.'],
      tip: 'Changing a caption style cannot remove text already burned into the source.', keywords: 'double duplicate subtitles TikTok burned baked captions' },
    { id: 'find-stickman', section: 'Desktop setup', title: 'Stickman Creator is missing',
      steps: ['Look under Create in the installed Windows Studio, not on the public website or in a phone browser.',
        'If the entry is missing, check the version in Desktop updates. An older installation can show a stickman visual look without including the separate creator.',
        'If the tool is visible but rendering is unavailable, open it and choose Check engine. Its readiness message explains what this PC is missing.'],
      tip: 'An unreleased build will not appear in the updater. No account connection is needed to read these guides.', keywords: 'missing update download local animation unavailable' },
  ],
};

export function findGuides(center: Center, query = ''): readonly Guide[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return GUIDES[center].filter(g => {
    const haystack = [g.section, g.title, ...g.steps, g.tip, g.keywords].join(' ').toLowerCase();
    return words.every(w => haystack.includes(w));
  });
}
