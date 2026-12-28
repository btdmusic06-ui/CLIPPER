export type Lane = 'comedy' | 'lessons' | 'games';
export type Tier = 'free' | 'budget_cloud' | 'cinematic_cloud';

export type Concept = {
  id: string;
  lane: Lane;
  slug: string;
  title: string;
  hook: string;
  premise: string;
  takeaway: string;
  tags: string[];
  status: string;
  mp4_path?: string | null;
  project_id?: string | null;
  youtube_url?: string | null;
  scheduled_publish_at?: string | null;
};

const LANES: Lane[] = ['comedy', 'lessons', 'games'];

const SAMPLES: Array<Pick<Concept, 'lane' | 'title' | 'hook' | 'premise' | 'takeaway'>> = [
  {
    lane: 'comedy',
    title: 'Stickman vs One Tiny Mosquito',
    hook: 'Camping feels perfect until one tiny mosquito shows up.',
    premise: 'He tries to swat it and misses. The mosquito slips into his ear and the campsite panics.',
    takeaway: 'The tiniest bug always wins the trip.',
  },
  {
    lane: 'lessons',
    title: 'Share The Last Cookie',
    hook: 'Two friends find one cookie and both want the last bite.',
    premise: 'They argue, then split it. Sharing turns the snack into a laugh.',
    takeaway: 'A shared cookie is twice as sweet.',
  },
  {
    lane: 'games',
    title: 'The Countdown Race',
    hook: 'The game show clock starts and the stickman has ten seconds.',
    premise: 'He guesses wrong, then spots the hidden clue. The buzzer saves him.',
    takeaway: 'Look twice before the clock hits zero.',
  },
];

export function slugify(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug.slice(0, 60) || 'short';
}

export function sampleConcepts(count = 30): Concept[] {
  return Array.from({ length: count }, (_, index) => {
    const sample = SAMPLES[index % SAMPLES.length]!;
    const title = index < SAMPLES.length ? sample.title : `${sample.title} ${index + 1}`;
    return {
      id: String(index + 1).padStart(2, '0'),
      lane: sample.lane,
      slug: slugify(title),
      title,
      hook: sample.hook,
      premise: sample.premise,
      takeaway: sample.takeaway,
      tags: ['#stickman', `#${sample.lane}`, '#shorts'],
      status: 'pending',
    };
  });
}

export function nextPending(concepts: Concept[], limit = 3): Concept[] {
  return concepts.filter((concept) => concept.status !== 'done').slice(0, limit);
}

export function parseManifest(text: string): Concept[] {
  const data = JSON.parse(text) as { concepts?: unknown };
  if (!data || !Array.isArray(data.concepts) || data.concepts.length === 0) {
    throw new Error('Manifest needs a concepts list.');
  }
  return data.concepts.map((raw, index) => {
    const item = raw as Partial<Concept>;
    const lane = LANES.includes(item.lane as Lane) ? (item.lane as Lane) : 'comedy';
    const title = String(item.title || `Short ${index + 1}`);
    return {
      id: String(item.id || String(index + 1).padStart(2, '0')),
      lane,
      slug: slugify(String(item.slug || title)),
      title,
      hook: String(item.hook || title),
      premise: String(item.premise || ''),
      takeaway: String(item.takeaway || title),
      tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
      status: String(item.status || 'pending'),
      mp4_path: item.mp4_path ?? null,
      project_id: item.project_id ?? null,
      youtube_url: item.youtube_url ?? null,
      scheduled_publish_at: item.scheduled_publish_at ?? null,
    };
  });
}

/** datetime-local values have no offset. RFC 3339 with Z is accepted by the scheduler. */
export function toRfc3339(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Choose a publish time.');
  return date.toISOString();
}
