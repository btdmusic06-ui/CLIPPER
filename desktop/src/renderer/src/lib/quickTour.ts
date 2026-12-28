export type TourDestination = 'home' | 'projects' | 'socials';

export interface QuickTourStep {
  id: 'import' | 'review' | 'edit' | 'export' | 'publish';
  title: string;
  description: string;
  previewLabel: string;
  previewControls: readonly string[];
  tip: string;
  destination: TourDestination;
  destinationLabel: string;
}

export const QUICK_TOUR_STEPS: readonly QuickTourStep[] = [
  {
    id: 'import',
    title: 'Start with a video',
    description: 'From Home, paste a direct downloadable video-file URL or choose Upload to select a video from your device. Choose a recipe if you want, then select Start creating.',
    previewLabel: 'Clip a link / upload',
    previewControls: ['Upload', 'Recipe', 'Start creating'],
    tip: 'Only use videos you have permission to edit. If link import is unavailable, choose Upload.',
    destination: 'home',
    destinationLabel: 'Open Home',
  },
  {
    id: 'review',
    title: 'Find the best clips',
    description: 'Open My projects and select your completed project. Preview the generated clips, compare their scores and choose Edit clip on the one you want to improve.',
    previewLabel: 'Project results',
    previewControls: ['Preview clips', 'Edit clip'],
    tip: 'Project processing may take time. Scores help you compare clips; they are not a guarantee of views.',
    destination: 'projects',
    destinationLabel: 'Open My projects',
  },
  {
    id: 'edit',
    title: 'Make the clip yours',
    description: 'In the editor, adjust captions, framing and audio. Split, trim or reorder the source intervals in Edit order, then use Save & Render to see the finished revision.',
    previewLabel: 'Editor',
    previewControls: ['Captions', 'Framing & reframe', 'Audio', 'Save & Render'],
    tip: 'Use Original preview when changing source timing. Render your changes before checking the final result.',
    destination: 'projects',
    destinationLabel: 'Open My projects',
  },
  {
    id: 'export',
    title: 'Save the finished video',
    description: 'Check the rendered preview and choose Export in the editor. Select a resolution available on your engine and export MP4. Use Export All (.ZIP) in project results to save several clips together.',
    previewLabel: 'Export',
    previewControls: ['Export resolution', 'MP4', 'Export All (.ZIP)'],
    tip: 'You can download and share your video even if no social account is connected.',
    destination: 'projects',
    destinationLabel: 'Open My projects',
  },
  {
    id: 'publish',
    title: 'Share when you are ready',
    description: 'If you want to publish from CLIPEX, open Social accounts and connect YouTube Shorts or TikTok. Return to your clip, choose Publish, then review the account, caption and publishing options before confirming.',
    previewLabel: 'Optional: Social accounts',
    previewControls: ['YouTube Shorts', 'TikTok', 'Publish'],
    tip: 'Nothing is posted by this tour. You choose whether to publish; TikTok may require finishing an inbox draft in TikTok.',
    destination: 'socials',
    destinationLabel: 'Open Social accounts',
  },
];

export function moveTourStep(current: number, direction: -1 | 1): number {
  return Math.min(QUICK_TOUR_STEPS.length - 1, Math.max(0, current + direction));
}
