import './faceless-desk.css';
import { FacelessCaptionPicker } from './FacelessCaptionPicker';
import FacelessPicture from './FacelessPicture';
import { STEPS, TOPICS, splitStoryboard, type DeskStep } from '../lib/facelessPlan';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Download,
  Loader2,
  Music2,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import * as api from '../lib/api';
import { cloudAiApi, type CloudProviderId, type CloudStatus } from '../lib/cloudAi';
import { shareOrSaveMediaUrl } from '../lib/files';
import type { FacelessJob, FacelessOptions, FacelessVisualModeId, RenderEngineId, ScriptDraft, ScriptDraftScene } from '../lib/types';

const STORY_FORMATS: Array<{ id: string; label: string }> = [
  { id: 'story', label: 'Story Arc' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'explainer', label: 'How It Works' },
  { id: 'listicle', label: 'Top Points' },
  { id: 'myth', label: 'Myth vs Fact' },
  { id: 'motivation', label: 'Mindset' },
  { id: 'history', label: 'History' },
  { id: 'comedy', label: 'Relatable' },
];

const STORY_TONES: Array<{ id: string; label: string }> = [
  { id: 'gripping', label: 'Gripping' },
  { id: 'conversational', label: 'Conversational' },
  { id: 'documentary', label: 'Documentary' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'calm', label: 'Calm' },
  { id: 'funny', label: 'Witty' },
];

const STORY_LENGTHS = [15, 30, 45, 60, 90, 120] as const;

const SCRIPT_LANGUAGES = [
  'English', 'Spanish', 'French', 'German', 'Portuguese', 'Arabic', 'Hindi',
  'Indonesian', 'Japanese', 'Korean', 'Chinese (Simplified)', 'Turkish',
  'Russian', 'Italian', 'Vietnamese', 'Dutch', 'Polish', 'Swahili',
];

const STARTER_SCRIPTS: Array<{
  label: string;
  hook: string;
  script: string;
  theme: string;
  visualAnchor: string;
  scenes: ScriptDraftScene[];
}> = [
  {
    label: 'The Quiet Mistake',
    hook: 'He tracked every dollar for a year, yet one silent leak still drained his savings.',
    script:
      'It was not big purchases that broke his budget. Every Friday, small automatic charges hit his card while he slept, each under fifteen dollars. Once he canceled three unused renewals and checked his statement every Sunday morning, he saved enough in six months to cover an entire emergency fund. You do not need a higher paycheck to stop leaking money—you need a weekly five-minute check.',
    theme: 'midnight_noir',
    visualAnchor: 'warm moody apartment desk at night, laptop screen glow, shallow depth of field, cinematic 35mm film look',
    scenes: [
      { role: 'Hook', narration: 'He tracked every dollar for a year, yet one silent leak still drained his savings.', visual: 'Close-up of a wooden desk with coffee mug and open notebook beside a glowing laptop at night, no text' },
      { role: 'Setup', narration: 'It was not big purchases. Small automatic charges hit his card every Friday while he slept.', visual: 'Dark bedroom nightstand lit softly by a faint phone glow next to a wristwatch, atmospheric rain window behind, no text' },
      { role: 'Turning Point', narration: 'He canceled three unused renewals and checked his statement every Sunday morning.', visual: 'Morning sunlight hitting the same tidy desk, person hands holding a ceramic mug reviewing clean paper sheets, no text' },
      { role: 'Payoff', narration: 'Six months later that weekly five-minute habit covered a full emergency fund.', visual: 'Wide peaceful shot of a calm sunlit desk with a neat envelope and thriving small plant, crisp warm shadows, no text' },
    ],
  },
  {
    label: 'Why Roads Last',
    hook: 'Ancient Roman roads still hold up after 2,000 years, while modern asphalt cracks in five.',
    script:
      'Modern crews rush cheap flat layers over soft soil. Roman engineers did the opposite: they dug deep trenches, drained water sideways with angled stone, and mixed volcanic ash into mortar that actually hardened more when rain hit it. Because water is what destroys a road from underneath, their drainage turned weather from an enemy into a preservative. Good systems outlast shortcuts because they plan for stress before day one.',
    theme: 'fiery_pulse',
    visualAnchor: 'ancient stone road meeting weathered Mediterranean hills, golden hour sunlight, grounded documentary cinematography',
    scenes: [
      { role: 'Hook', narration: 'Ancient Roman roads still hold up after 2,000 years, while modern asphalt cracks in five.', visual: 'Low dramatic wide shot of an ancient cobblestone Roman road stretching across sunlit green hills, deep shadows, no text' },
      { role: 'Setup', narration: 'Modern crews rush flat layers over soft soil, leaving trapped water underneath.', visual: 'Close-up of cracked wet asphalt highway reflecting stormy gray sky, shallow depth of field, no text' },
      { role: 'Turning Point', narration: 'Roman engineers dug deep stone layers with angled drainage and volcanic ash mortar.', visual: 'Detailed cutaway-style macro view of fitted volcanic stone blocks, gravel layers, and rainwater draining cleanly along stone edge, no text' },
      { role: 'Payoff', narration: 'Good systems outlast shortcuts because they plan for stress before day one.', visual: 'Aerial golden hour view of an enduring curved ancient stone road winding toward distant mountains, crisp warm light, no text' },
    ],
  },
  {
    label: '3-Second Rule',
    hook: 'Your video fails before the viewer even hears your name.',
    script:
      'Most creators spend ten seconds introducing themselves while viewers stare at a blank opening. Instead, drop straight into the tension, show the result or mistake on frame one, and cut every pause between sentences. Once viewers feel the answer is only seconds away, they stop scrolling and stay until the end.',
    theme: 'electric_cyber',
    visualAnchor: 'sleek dark home editing desk, dual monitors bathed in cool blue and violet light, shallow depth of field',
    scenes: [
      { role: 'Hook', narration: 'Your video fails before the viewer even hears your name.', visual: 'Close-up of a glowing dark studio microphone on a desk with blue rim light and moody shadows, no text' },
      { role: 'Setup', narration: 'Most creators waste ten seconds introducing themselves while viewers stare at a blank opening.', visual: 'Dim room over-the-shoulder view of an editor leaning back looking thoughtfully at blurred timeline shapes on a monitor, no text' },
      { role: 'Turning Point', narration: 'Drop straight into tension, show the payoff on frame one, and cut every pause.', visual: 'Dynamic close-up of hands adjusting a crisp metal dial and keyboard keys under cool blue and violet light, no text' },
      { role: 'Payoff', narration: 'When the answer feels seconds away, viewers stop scrolling and stay to the end.', visual: 'Wide confident cinematic shot of a neat dark desk with balanced studio key light and glowing lens flare, no text' },
    ],
  },
];

const THEME_GRADIENTS: Record<string, string> = {
  natural_documentary: 'linear-gradient(135deg, #343d3a, #7d9690 52%, #cbb38e)',
  electric_cyber: 'linear-gradient(135deg, #060a1a 0%, #1d4ed8 48%, #7c3aed 100%)',
  fiery_pulse: 'linear-gradient(135deg, #160711 0%, #ea580c 46%, #7c3aed 100%)',
  iridescent_nebula: 'linear-gradient(135deg, #0f0722 0%, #7c3aed 48%, #0284c7 100%)',
  midnight_noir: 'linear-gradient(135deg, #090a0f 0%, #2563eb 52%, #ea580c 100%)',
};

const FALLBACK_OPTIONS: FacelessOptions = {
  available: false,
  tts_primary: null,
  tts_fallback: null,
  nvenc: true,
  default_visual_mode: 'ai_scenes',
  visual_modes: [
    {
      id: 'ai_scenes',
      label: 'AI Scenes (Fast)',
      engine: 'sdxl-turbo',
      description: 'Local SDXL-Turbo scene artwork with smooth Ken Burns camera motion & crossfades.',
      speed_badge: '~35s · SDXL-Turbo',
      available: false,
    },
    {
      id: 'ai_motion',
      label: 'AI Motion Video (LTX)',
      engine: 'ltx-video-0.9.5',
      description: 'Local LTX-Video 2B animated video clips per scene stitched with crossfades.',
      speed_badge: '~4m · LTX-Video 2B',
      available: false,
    },
  ],
  themes: [
    {
      id: 'electric_cyber',
      label: 'Electric Horizon',
      description: 'Electric blue plasma waves, kinetic grid, and violet bloom.',
      accent_hex: '#38BDF8',
      orb_a: [56, 189, 248],
      orb_b: [168, 85, 247],
    },
    {
      id: 'fiery_pulse',
      label: 'Fiery Pulse',
      description: 'Fiery orange light streaks, violet halo, and rising embers.',
      accent_hex: '#FF6B2B',
      orb_a: [255, 107, 43],
      orb_b: [168, 85, 247],
    },
    {
      id: 'iridescent_nebula',
      label: 'Iridescent Nebula',
      description: 'Iridescent violet nebula with electric blue starlight.',
      accent_hex: '#A855F7',
      orb_a: [168, 85, 247],
      orb_b: [56, 189, 248],
    },
    {
      id: 'midnight_noir',
      label: 'Midnight Editorial',
      description: 'Obsidian slate with crisp blue-orange rim lighting.',
      accent_hex: '#38BDF8',
      orb_a: [59, 130, 246],
      orb_b: [255, 107, 43],
    },
    {
      id: 'natural_documentary',
      label: 'Natural Documentary',
      description: 'Quiet, real-world details, natural light and restrained colors.',
      accent_hex: '#38BDF8',
      orb_a: [131, 147, 143],
      orb_b: [202, 177, 142],
    },
  ],
  voices: [],
  caption_styles: [
    'karaoke', 'pop', 'bounce', 'box-highlight', 'bold', 'clean',
    'neon-glow', 'cinema', 'viral-punch', 'glass-pill',
    'editorial-serif', 'retro-vhs', 'brutalist', 'underline-accent',
  ],
  highlight_colors: [
    { id: '#38BDF8', label: 'Electric Blue' },
    { id: '#FF6B2B', label: 'Fiery Orange' },
    { id: '#A855F7', label: 'Iridescent Violet' },
  ],
  aspect_ratios: [
    { id: '9:16', width: 1080, height: 1920 },
    { id: '16:9', width: 1920, height: 1080 },
    { id: '1:1', width: 1080, height: 1080 },
  ],
};

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FacelessView({
  offline,
  nativeCloud = false,
  initialScript = '',
  initialBrief = '',
  onNotify,
}: {
  offline: boolean;
  nativeCloud?: boolean;
  initialScript?: string;
  /** A plain description from Home; the local AI model turns it into a hook and script to review. */
  initialBrief?: string;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [options, setOptions] = useState<FacelessOptions>(FALLBACK_OPTIONS);
  const [jobs, setJobs] = useState<FacelessJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hook, setHook] = useState('');
  const [script, setScript] = useState(initialScript);
  const [theme, setTheme] = useState('electric_cyber');
  const [voice, setVoice] = useState('');
  const [checkingVoices, setCheckingVoices] = useState(false);
  const [voiceCheckNote, setVoiceCheckNote] = useState('');
  const [captionStyle, setCaptionStyle] = useState('karaoke');
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [highlightColor, setHighlightColor] = useState('#38BDF8');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [mode, setMode] = useState<'video'|'picture'>('video');
  const [step, setStep] = useState<DeskStep>('Topic');
  const [count, setCount] = useState(4);
  const [pictures,setPictures]=useState<Record<number,File>>({});
  const [soundtrack,setSoundtrack]=useState<File|null>(null);
  const [soundtrackRights,setSoundtrackRights]=useState(false);
  const [soundtrackVolume,setSoundtrackVolume]=useState(20);
  const [soundtrackDucking,setSoundtrackDucking]=useState(true);
  const [soundtrackPreview,setSoundtrackPreview]=useState('');
  const [soundtrackPreviewError,setSoundtrackPreviewError]=useState('');
  const soundtrackAudio=useRef<HTMLAudioElement|null>(null);
  const soundtrackInput=useRef<HTMLInputElement|null>(null);
  const [pictureVisited,setPictureVisited]=useState(false);
  const [category, setCategory] = useState('Everyday');
  const [checked, setChecked] = useState(false);
  const [visualMode, setVisualMode] = useState<FacelessVisualModeId>('ai_scenes');
  const [renderEngine, setRenderEngine] = useState<RenderEngineId>('ffmpeg');
  const [renderTemplate, setRenderTemplate] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [savingVideo, setSavingVideo] = useState(false);
  const [error, setError] = useState('');
  const pollRef = useRef<number | null>(null);
  const [drafting, setDrafting] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftCloud, setDraftCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus | null>(null);
  const [cloudChoice, setCloudChoice] = useState<CloudProviderId | 'local'>('local');
  const [storyTopic, setStoryTopic] = useState(initialBrief);
  const [storyStyle, setStoryStyle] = useState('story');
  const [storyTone, setStoryTone] = useState('gripping');
  const [storySeconds, setStorySeconds] = useState<number>(30);
  const [storyLanguage, setStoryLanguage] = useState('English');
  const [visualAnchor, setVisualAnchor] = useState('');
  const [storyboard, setStoryboard] = useState<ScriptDraftScene[]>([]);
  const briefStarted = useRef(false);

  const soundtrackLocal = typeof window !== 'undefined' && (
    (window.location.protocol === 'app:' && window.location.hostname === 'clipper') ||
    (window.location.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname))
  );
  const soundtrackAvailable=Boolean(soundtrackLocal && options.soundtrack_import_available);
  useEffect(()=>{
    if(!soundtrack){setSoundtrackPreview('');return}
    const url=URL.createObjectURL(soundtrack);
    setSoundtrackPreview(url);setSoundtrackPreviewError('');
    return ()=>{soundtrackAudio.current?.pause();URL.revokeObjectURL(url)};
  },[soundtrack]);
  useEffect(()=>{
    if(soundtrackAudio.current)soundtrackAudio.current.volume=soundtrackVolume/100;
  },[soundtrackVolume,soundtrackPreview]);
  useEffect(()=>{
    if(step!=='Music')soundtrackAudio.current?.pause();
  },[step]);
  function clearSoundtrack(){
    soundtrackAudio.current?.pause();
    setSoundtrack(null);setSoundtrackRights(false);setSoundtrackPreviewError('');
    if(soundtrackInput.current)soundtrackInput.current.value='';
  }
  function chooseSoundtrack(file: File|null){
    clearSoundtrack();
    if(!file)return;
    if(!soundtrackAvailable || !file.size || file.size>32*1024*1024 ||
       !/\.(wav|mp3|m4a|aac|flac|ogg|opus)$/i.test(file.name)){
      setError('Choose a local WAV, MP3, M4A, AAC, FLAC, OGG or Opus file up to 32 MiB.');
      return;
    }
    setError('');setSoundtrack(file);
  }

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedId) ?? jobs[0] ?? null,
    [jobs, selectedId],
  );

  const wordCount = useMemo(() => {
    const combined = `${hook} ${script}`.trim();
    return combined ? combined.split(/\s+/).length : 0;
  }, [hook, script]);

  const estSeconds = useMemo(() => Math.max(2, Math.round(wordCount / 2.6)), [wordCount]);

  const loadJobs = useCallback(async () => {
    if (offline) return;
    try {
      const list = await api.listFacelessJobs();
      setJobs(list);
      setSelectedId((prev) => prev || (list[0]?.id ?? null));
    } catch {
      // Keep UI usable when backend isn't reachable yet
    }
  }, [offline]);

  useEffect(() => {
    if (offline) return;
    void api.getFacelessOptions().then((opts) => {
      if (opts?.themes?.length) {
        setOptions(opts); setChecked(true);
        setVoice(current => opts.voices.some(v=>v.id===current)?current:opts.voices.find(v=>v.id.startsWith('windows:')||v.id.startsWith('local:'))?.id||'');
      }
    }).catch(() => {});
    void loadJobs();
  }, [offline, loadJobs]);

  useEffect(() => {
    if (offline || !nativeCloud) return;
    let current=true;
    void cloudAiApi.status().then(value=>{if(current)setCloudStatus(value);}).catch(()=>{});
    return ()=>{current=false;};
  },[offline,nativeCloud]);

  const showDraft = useCallback(
    (draft: ScriptDraft | null, failure?: string, cloud = false) => {
      setDrafting('');
      setDraftId(null);
      if (draft?.status === 'done' && draft.result) {
        setHook(draft.result.hook.slice(0, 180));
        setScript(draft.result.script);
        setVisualAnchor(draft.result.visual_anchor || '');
        setStoryboard(draft.result.scenes || []);setPictures({});
        const count = draft.result.scenes?.length || 0;
        const sceneLabel = count ? ` · ${count} scenes` : '';
        setDraftNote(
          `Written by ${draft.model || 'AI writer'}${sceneLabel} (~${draft.result.estimated_seconds}s). Review the script and scene visuals below before rendering.`,
        );
        onNotify('Your storyline and storyboard are ready to review.', 'success');
        return;
      }
      const fallback = storyTopic.trim() || initialBrief.trim();
      if (fallback && !cloud) setScript((current) => current || fallback);
      setDraftNote(
        cloud ? `${draft?.error || failure || 'The cloud storyline could not be written.'} Your existing script is unchanged. Check provider usage and confirm a new request only if desired.`
          : (draft?.error || failure || 'The local storyline could not be written. Check Ollama or edit your script directly.'),
      );
    },
    [initialBrief, onNotify, storyTopic],
  );
  // The poller reads the latest showDraft without restarting when the parent re-renders.
  const showDraftRef = useRef(showDraft);
  showDraftRef.current = showDraft;

  const runStoryWriter = useCallback(
    (mode: 'generate' | 'rewrite') => {
      if (offline) {
        setError('Local CLIPEX backend is offline. Start the app engine and try again.');
        return;
      }
      const sourceText = mode === 'rewrite' ? `${hook}\n${script}`.trim() : storyTopic.trim();
      if (sourceText.length < 4) {
        setError(
          mode === 'rewrite'
            ? 'Paste a draft script first so I can tighten its storyline.'
            : 'Describe your video topic or idea first (at least 4 characters).',
        );
        return;
      }
      const choice = cloudChoice === 'local' ? null : cloudStatus?.providers.find(p=>p.id===cloudChoice&&p.configured);
      if (cloudChoice !== 'local' && !choice) { setError('Save a provider key in AI settings first, or choose Local Ollama.'); return; }
      if (choice && !window.confirm(`Send this ${mode==='rewrite'?'current script':'topic'} to ${choice.label} (${choice.host}) using ${choice.model}?\n\nCLIPEX sends only the typed text and storyboard instructions, not your files, footage, audio or automatically read transcripts. The provider may retain the text according to its terms and charge your API account (including failed requests). This sends one request with up to ${cloudStatus?.max_output_tokens || 4096} output tokens; no automatic retry or fallback.`)) return;
      setError(''); setDraftCloud(Boolean(choice)); setDrafting(sourceText); setDraftNote('');
      const opts={scene_count:count,style:storyStyle,tone:storyTone,language:storyLanguage,mode};
      const writing=choice?cloudAiApi.start(choice,sourceText,storySeconds,opts,cloudStatus?.owner_scope || ''):api.startScriptDraft(sourceText,storySeconds,opts);
      writing.then(draft=>draft.status==='working'?setDraftId(draft.id):showDraft(draft,undefined,Boolean(choice)))
        .catch(e=>showDraft(null,e instanceof Error?e.message:undefined,Boolean(choice)));
    },
    [count, hook, offline, script, showDraft, storyLanguage, storySeconds, storyStyle, storyTone, storyTopic, cloudChoice, cloudStatus],
  );

  // Start writing a script once for a description handed over from Home or Trend research.
  useEffect(() => {
    const brief = initialBrief.trim();
    if (!brief || offline || briefStarted.current) return;
    briefStarted.current = true;
    setStoryTopic(brief);
    setDraftCloud(false);
    setDrafting(brief);
    setDraftNote('');
    api
      .startScriptDraft(brief, undefined, { style: 'story', tone: 'gripping', language: 'English', mode: 'generate' })
      .then((draft) => (draft.status === 'working' ? setDraftId(draft.id) : showDraft(draft)))
      .catch((e) => showDraft(null, e instanceof Error ? e.message : undefined));
  }, [initialBrief, offline, showDraft]);

  // Follow the draft until the model answers; safe to stop and start again.
  useEffect(() => {
    if (!draftId) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      try {
        const draft = await (draftCloud ? cloudAiApi.get(draftId) : api.getScriptDraft(draftId));
        if (stopped) return;
        if (draft.status === 'working') timer = window.setTimeout(tick, 2000);
        else showDraftRef.current(draft,undefined,draftCloud);
      } catch (e) {
        if (!stopped) showDraftRef.current(null, e instanceof Error ? e.message : undefined,draftCloud);
      }
    };
    timer = window.setTimeout(tick, 2000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [draftId,draftCloud]);

  useEffect(() => {
    const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'processing');
    if (!hasActive || offline) {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }
    if (pollRef.current !== null) return;
    pollRef.current = window.setInterval(() => {
      void loadJobs();
    }, 1200);
    return () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [jobs, offline, loadJobs]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (offline) {
      setError('Local CLIPEX backend is offline. Start the server and try again.');
      return;
    }
    if (step !== 'Finish') return;
    if (problems.length) {setError(problems[0]!);return}
    const cleanScript = script.trim();
    const cleanHook = hook.trim();
    if ((cleanScript || cleanHook).length < 8) {
      setError('Type a hook or short script (at least 8 characters) to generate your video.');
      return;
    }
    setSubmitting(true);
    try {
      const params = {
        hook: cleanHook,
        script: cleanScript || cleanHook,
        theme,
        voice,
        caption_style: captionsEnabled ? captionStyle : 'none',
        captions_enabled: captionsEnabled,
        highlight_color: highlightColor,
        aspect_ratio: aspectRatio,
        ambient_music: false,
        visual_mode: visualMode,
        engine: renderEngine,
        template: renderEngine === 'ffmpeg' ? '' : renderTemplate,
        ...(storyboard.some((s) => s.visual.trim())
          ? { scene_visuals: storyboard.map((s) => s.visual.trim()).filter(Boolean) }
          : {}),
        ...(visualAnchor.trim() ? { visual_anchor: visualAnchor.trim() } : {}),
      };
      let created:FacelessJob;
      if(soundtrack){
        const photos=visualMode==='owned_stills'?storyboard.map((_,i)=>pictures[i]!):[];
        created=await api.createFacelessSoundtrackJob(params,soundtrack,soundtrackRights,soundtrackVolume,soundtrackDucking,photos);
      }else if(visualMode==='owned_stills'){
        const data=new FormData();data.append('story',JSON.stringify(params));
        storyboard.forEach((_,i)=>data.append('photos',pictures[i]!));
        created=await api.request<FacelessJob>('/api/faceless/imported-jobs',{method:'POST',body:data});
      }else created=await api.createFacelessJob(params);
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)]);
      setSelectedId(created.id);
      onNotify(visualMode === 'ai_motion' ? 'Faceless video queued — preparing local narration and motion scenes.' : 'Faceless video queued — preparing local narration and visuals.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start faceless video generation.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await api.deleteFacelessJob(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
      if (selectedId === id) setSelectedId(null);
      onNotify('Faceless video deleted.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  function applyStarter(starter: (typeof STARTER_SCRIPTS)[number]) {
    setHook(starter.hook);
    setScript(starter.script);
    setTheme(starter.theme);
    setVisualAnchor(starter.visualAnchor);
    setStoryboard(starter.scenes);setPictures({});
    setDraftNote(`Loaded “${starter.label}” with ${starter.scenes.length} matched scenes.`);
    const match = options.themes.find((t) => t.id === starter.theme);
    if (match) setHighlightColor(match.accent_hex);
    setError('');
  }

  const neuralVoice=options.neural_voice;
  const localVoices=options.voices.filter(v=>v.id.startsWith('windows:')||v.id.startsWith('local:'));
  const neuralVoices=localVoices.filter(v=>v.id.startsWith('local:kokoro:'));
  const selectedVoice=localVoices.find(v=>v.id===voice);
  const voiceGroups=[
    {label:'Kokoro · American English', voices:neuralVoices.filter(v=>v.locale==='en-US')},
    {label:'Kokoro · British English', voices:neuralVoices.filter(v=>v.locale==='en-GB')},
    {label:'Installed offline speech', voices:localVoices.filter(v=>!v.id.startsWith('local:kokoro:')&&v.id!=='local:captions')},
    {label:'No narration', voices:localVoices.filter(v=>v.id==='local:captions')},
  ];
  const checkVoices=async()=>{
    setCheckingVoices(true);setVoiceCheckNote('');
    try {
      const updated=await api.getFacelessOptions();
      if(!updated?.themes?.length) throw new Error('Unavailable');
      setOptions(updated);setChecked(true);
      // Do not silently substitute another narrator if the selected preset disappeared.
      if(voice&&!updated.voices.some(v=>v.id===voice)){
        setVoice('');setVoiceCheckNote('Your selected voice is no longer available. Choose an offline voice again.');
      }else setVoiceCheckNote('Updated local voice availability.');
    }catch{setVoiceCheckNote('Could not check the local voice setup. Try again when the engine is ready.');}
    finally{setCheckingVoices(false);}
  };
  const problems=[
    ...(soundtrack&&(!soundtrackAvailable||!soundtrackRights)?['Confirm your local soundtrack rights in Music, or remove the track.']:[]),
    ...(offline?['Start the local CLIPEX engine to render.']:!checked?['Local engine capabilities have not been verified.']:[]),
    ...(!localVoices.some(v=>v.id===voice)?['Select an installed offline voice in Voice.']:[]),
    ...((script.trim()||hook.trim()).length<8?['Add a script of at least eight characters in Topic.']:[]),
    ...(visualMode==='owned_stills' && (!storyboard.length || storyboard.length>6 || storyboard.some((v,i)=>!v.visual.trim() || !pictures[i]))?['In Topic, plan one to six shots; then choose one picture for each in Motion.']:[]),
    ...(renderEngine==='ffmpeg'&&!options.visual_modes?.find(v=>v.id===visualMode)?.available?['Local visual model unavailable. Select another installed engine in Motion, or prepare the model separately.']:[]),
  ];
  const isRendering = selectedJob?.status === 'queued' || selectedJob?.status === 'processing';

  return (
    <div className="fd-desk mx-auto max-w-[1220px] space-y-6 pb-12">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-layer-1 p-6 sm:p-6">
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            background:
              'radial-gradient(600px circle at 12% 10%, rgba(56,189,248,0.28), transparent 60%), radial-gradient(520px circle at 88% 20%, rgba(168,85,247,0.28), transparent 60%), radial-gradient(480px circle at 58% 100%, rgba(255,107,43,0.22), transparent 65%)',
          }}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-sky-400/35 bg-gradient-to-br from-sky-500/20 via-violet-500/20 to-orange-500/20 text-sky-300">
              <Clapperboard className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Faceless workshop
                </h1>
                <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-violet-200">
                  No link needed
                </span>
              </div>
              <p className="mt-1 text-sm text-zinc-300">
                Build a narrated sequence or make a single picture. Your script and artwork stay with the desktop engine.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="fd-modes" aria-label="Faceless output"><button type="button" aria-pressed={mode==='video'} onClick={()=>setMode('video')}>Whole video</button><button type="button" aria-pressed={mode==='picture'} onClick={()=>{setPictureVisited(true);setMode('picture')}}>One picture</button></div>
      <div hidden={mode!=='picture'}>{pictureVisited&&<FacelessPicture offline={offline}/>}</div>
      <section hidden={mode!=='video'} className="space-y-4" aria-label="Whole video workspace">
      <nav className="fd-steps" aria-label="Video creation steps">{STEPS.map((item,i)=><button type="button" key={item} aria-current={step===item?'step':undefined} onClick={()=>setStep(item)}>{i+1}. {item}</button>)}</nav>
      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
        {/* Left: Script & Style Controls */}
        <form
          onSubmit={(e) => void handleGenerate(e)}
          className="space-y-6 rounded-[24px] border border-white/[0.08] bg-layer-1 p-6 sm:p-6"
        >
          <div hidden={step!=='Topic'} className="space-y-4">
          <div className="fd-plan"><p className="fd-kicker">IDEA SHELF</p><h2>Start with a moment</h2>
            <div className="fd-chips">{Object.keys(TOPICS).map(k=><button type="button" key={k} aria-pressed={k===category} onClick={()=>setCategory(k)}>{k}</button>)}</div>
            <div className="fd-chips">{TOPICS[category]?.map(v=><button type="button" key={v} onClick={()=>setStoryTopic(v)}>{v}</button>)}</div>
          </div>
          {/* AI Storyline Builder */}
          <div className="space-y-3 rounded-2xl border border-sky-400/20 bg-gradient-to-br from-sky-500/[0.06] via-violet-500/[0.05] to-transparent p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-sky-300" />
                <h2 className="text-xs font-semibold text-white">AI Storyline Builder</h2>
              </div>
              <span className="font-mono text-[10px] text-zinc-400">Hook · Arc · Matched visuals</span>
            </div>

            {nativeCloud&&cloudStatus?.available&&<div className="rounded-xl bg-layer-2 p-3">
              <label className="block text-xs font-medium text-zinc-100">Story writer<select aria-label="Story writer" value={cloudChoice} disabled={Boolean(drafting)} onChange={e=>setCloudChoice(e.target.value as CloudProviderId|'local')} className="mt-1 w-full rounded-lg border border-white/15 bg-layer-3 p-2 text-sm text-zinc-100">
                <option value="local">Local Ollama (no cloud request)</option>{cloudStatus.providers.filter(p=>p.configured).map(p=><option key={p.id} value={p.id}>{p.label} · {p.model}</option>)}
              </select></label>
              <p className="fd-status mt-2">{cloudChoice==='local'?'Local is the default. Add optional text API keys in AI settings.':'Cloud writing sends only the topic or draft text and may bill your provider account. You must confirm every request.'}</p>
            </div>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={600}
                value={storyTopic}
                onChange={(e) => setStoryTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runStoryWriter('generate');
                  }
                }}
                placeholder="Describe your idea (e.g. Why Roman concrete outlasts modern roads)"
                className="min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-black/30 px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-sky-400/60"
              />
              <button
                type="button"
                disabled={Boolean(drafting) || offline}
                onClick={() => runStoryWriter('generate')}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-sky-400 disabled:opacity-50"
              >
                {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                Write storyline
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STORY_FORMATS.map((fmt) => {
                const active = storyStyle === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setStoryStyle(fmt.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                        : 'border-white/[0.08] bg-black/25 text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-black/25 p-1">
                {STORY_LENGTHS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setStorySeconds(sec)}
                    className={`flex-1 rounded-lg py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                      storySeconds === sec
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <label className="text-xs text-zinc-300">Scenes in brief <select aria-label="Scene target" value={count} onChange={e=>setCount(Number(e.target.value))} className="rounded bg-layer-2 p-1">{[3,4,5,6].map(n=><option key={n}>{n}</option>)}</select></label>
              <select
                value={storyTone}
                onChange={(e) => setStoryTone(e.target.value)}
                aria-label="Story tone"
                className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white outline-none focus:border-sky-400/60"
              >
                {STORY_TONES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label} tone</option>
                ))}
              </select>
              <select
                value={storyLanguage}
                onChange={(e) => setStoryLanguage(e.target.value)}
                aria-label="Script language"
                className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-1.5 text-xs text-white outline-none focus:border-sky-400/60"
              >
                {SCRIPT_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>{lang}</option>
                ))}
              </select>
            </div>

            {script.trim().length >= 8 ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={Boolean(drafting) || offline}
                  onClick={() => runStoryWriter('rewrite')}
                  className="text-[11px] font-medium text-violet-300 transition-colors hover:text-violet-200 disabled:opacity-50"
                >
                  Tighten &amp; improve current script →
                </button>
              </div>
            ) : null}
          </div>

          {/* Starter Scripts */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Example arcs
            </span>
            {STARTER_SCRIPTS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => applyStarter(s)}
                className="rounded-full border border-white/[0.1] bg-layer-2 px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-sky-400/50 hover:text-sky-200"
              >
                <Wand2 className="mr-1 inline h-3 w-3 text-violet-300" />
                {s.label}
              </button>
            ))}
          </div>

          {drafting ? (
            <div role="status" className="flex items-start gap-3 rounded-xl border border-violet-400/30 bg-violet-500/10 px-4 py-3 text-xs text-violet-100">
              <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              <div>
                <p className="font-semibold">Building a coherent storyline &amp; scene prompts…</p>
                <p className="mt-0.5 text-violet-200/80">“{drafting.slice(0, 140)}” · Uses an installed local Ollama model. No online fallback.</p>
              </div>
            </div>
          ) : draftNote ? (
            <p className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-[11px] text-zinc-300">{draftNote}</p>
          ) : null}

          {/* Hook Input */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>Opening Hook <span className="text-zinc-500">(optional badge + first spoken line)</span></span>
              <span className="font-mono text-[10px] text-zinc-500">{hook.length}/180</span>
            </label>
            <input
              type="text"
              maxLength={180}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              placeholder="e.g. Most creators lose 70% of viewers in the first two seconds."
              className="w-full rounded-xl border border-white/[0.09] bg-layer-2 px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-sky-400/60"
            />
          </div>

          {/* Script Textarea */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-zinc-200">
              <span>Spoken script</span>
              <span className="font-mono text-[10px] text-zinc-400">
                {wordCount} words · ~{estSeconds}s · {script.length}/4000
              </span>
            </label>
            <textarea
              rows={5}
              maxLength={4000}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Write what the narrator should say. Each sentence becomes a synced visual beat with dynamic captions — no face on screen."
              className="w-full resize-y rounded-xl border border-white/[0.09] bg-layer-2 px-4 py-3 text-sm leading-relaxed text-white placeholder:text-zinc-500 outline-none transition-colors focus:border-violet-400/60"
            />
          </div>

          <button type="button" className="fd-primary" disabled={Boolean(storyboard.length)||!splitStoryboard([hook,script].join(' '),count).length}
            onClick={()=>{setStoryboard(splitStoryboard([hook,script].join(' '),count));setDraftNote('Split into editable shots. Replace the suggested visual text with the shot you want to show.')}}>Plan {count} shots from my own script</button>
          {/* Scene-by-Scene Visual Storyboard */}
          {storyboard.length > 0 ? (
            <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-layer-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Scene Storyboard ({storyboard.length} matched visuals)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStoryboard([]);setPictures({});
                    setVisualAnchor('');
                  }}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Clear (auto-plan)
                </button>
              </div>
              <label className="block space-y-1">
                <span className="text-[10.5px] font-medium text-zinc-400">
                  Shared Visual Anchor <span className="text-zinc-500">(keeps all scenes in the same world)</span>
                </span>
                <input
                  type="text"
                  maxLength={220}
                  value={visualAnchor}
                  onChange={(e) => setVisualAnchor(e.target.value)}
                  placeholder="e.g. dark wooden editing desk, cool blue rim light, 35mm documentary look"
                  className="w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 py-1.5 text-[11.5px] text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-sky-400/50"
                />
              </label>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {storyboard.map((scene, idx) => (
                  <div key={idx} className="space-y-1.5 rounded-xl border border-white/[0.07] bg-black/25 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200">
                        Scene {idx + 1} · {scene.role}
                      </span>
                      <span className="truncate text-[10.5px] text-zinc-400">{scene.narration}</span>
                    </div>
                    <input
                      type="text"
                      maxLength={280}
                      value={scene.visual}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStoryboard((prev) => prev.map((s, i) => (i === idx ? { ...s, visual: val } : s)));
                      }}
                      aria-label={`Scene ${idx + 1} visual prompt`}
                      placeholder="Describe what the camera sees in this scene (in English, no text in image)"
                      className="w-full rounded-lg border border-white/[0.08] bg-black/30 px-2.5 py-1.5 text-[11.5px] text-zinc-100 outline-none focus:border-violet-400/50"
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          </div><div hidden={step!=='Look'} className="space-y-4">
          {/* Visual Themes */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-zinc-200">Visual Theme</span>
              <span className="text-[10px] text-zinc-400">{options.themes.length} looks</span>
            </div>
            <p className="fd-status">{visualMode==='owned_stills'
              ? 'Your own pictures are animated, not redrawn. This look applies if you switch to local AI scenes.'
              : renderEngine!=='ffmpeg'
                ? 'Motion templates use their own design. Choose FFmpeg with local AI scenes or AI motion to apply a prompt-based look.'
                : 'The selected look directs the local AI scene prompts together with your storyboard. These color swatches are palette previews, not generated frames.'}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {options.themes.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    title={t.description}
                    onClick={() => {
                      setTheme(t.id);
                      setHighlightColor(t.accent_hex);
                    }}
                    className={`group flex items-center gap-2 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-sky-400/65 bg-sky-500/10'
                        : 'border-white/[0.08] bg-layer-2 hover:border-white/20'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-14 w-14 shrink-0 rounded-lg border border-white/15 shadow-inner"
                      style={{ background: THEME_GRADIENTS[t.id] || `linear-gradient(135deg, rgb(${t.orb_a.join(',')}) 0%, rgb(${t.orb_a.join(',')}) 35%, rgb(${t.orb_b.join(',')}) 65%, rgb(${t.orb_b.join(',')}) 100%)` }}
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-white">{t.label}</span>
                      <span className="mt-1 block text-[10.5px] leading-snug text-zinc-400">{t.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          </div><div hidden={step!=='Voice'}>
          {/* Voice + Aspect Ratio */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Volume2 className="h-3.5 w-3.5 text-sky-300" />
                Voiceover
              </label>
              <select
                aria-label="Offline narration voice" value={voice} disabled={checkingVoices}
                onChange={(e) => {setVoice(e.target.value);setVoiceCheckNote('');}}
                className="w-full rounded-xl border border-white/[0.09] bg-layer-2 px-3 py-2.5 text-xs font-medium text-white outline-none focus:border-sky-400/60"
              >
                {!voice&&<option value="">Choose an offline voice</option>}
                {voiceGroups.filter(group=>group.voices.length).map(group=>(
                  <optgroup key={group.label} label={group.label}>
                    {group.voices.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <p className="fd-status">Choose a local voice or timed captions without speech. No script is sent to a cloud voice provider.</p>
            {selectedVoice?.style&&<p className="fd-status"><strong>{selectedVoice.gender} · {selectedVoice.locale==='en-GB'?'British English':'American English'} · {selectedVoice.style}</strong></p>}
            </div>
            <div className="fd-plan"><p className="fd-kicker">KOKORO NEURAL VOICES · THIS COMPUTER</p>
              <p className="fd-status">{neuralVoice?.available?((neuralVoice.voice_count??neuralVoices.length)+' local English presets detected. '):''}{neuralVoice?.reason||'Local neural voice availability has not been checked.'}</p>
              {neuralVoice?.available&&<p className="fd-status">{neuralVoice.timing==='whisper-if-matched'?'Captions use local Whisper timings when the recognized words match your script. Otherwise timing is estimated per spoken phrase.':'Caption timing is estimated per spoken phrase.'}</p>}
              {!neuralVoice?.available&&<details><summary>Set up local neural voices</summary>
                <p className="fd-status">An engine operator can place the compatible Kokoro v1 ONNX model and normal voice pack in the engine model folder under <code>kokoro/</code>, named <code>kokoro-v1.0.onnx</code> and <code>voices-v1.0.bin</code> (or <code>voices-v1.0.npz</code>).</p>
                <p className="fd-status">The local engine needs an existing compatible Kokoro CPU runtime. The operator can also configure CLIPPER_KOKORO_MODEL, CLIPPER_KOKORO_VOICES and CLIPPER_KOKORO_PYTHON, then restart the engine. CLIPEX does not download files or let a browser choose executables.</p>
              </details>}
              <button type="button" className="fd-primary" disabled={offline||checkingVoices} onClick={()=>void checkVoices()}>{checkingVoices?'Checking local voices…':'Check local voices again'}</button>
              {voiceCheckNote&&<p className="fd-status" role="status">{voiceCheckNote}</p>}
            </div>

          </div></div><div hidden={step!=='Look'}>
          <div><div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-200">Aspect Ratio</span>
              <div className="grid grid-cols-3 gap-2">
                {options.aspect_ratios.map((ar) => {
                  const active = aspectRatio === ar.id;
                  return (
                    <button
                      key={ar.id}
                      type="button"
                      onClick={() => setAspectRatio(ar.id)}
                      className={`rounded-xl border py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-orange-400/65 bg-orange-500/15 text-orange-100'
                          : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      {ar.id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          </div><div hidden={step!=='Motion'} className="space-y-4">
          {/* Visual Mode Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="block text-xs font-medium text-zinc-200">Visual Engine</span>
              <span className="font-mono text-[10px] text-zinc-400">Local renderer</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(options.visual_modes && options.visual_modes.length > 0
                ? options.visual_modes
                : FALLBACK_OPTIONS.visual_modes!
              ).map((vm) => {
                const active = visualMode === vm.id;
                const disabled = !vm.available;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {setVisualMode(vm.id); if(vm.id==='owned_stills')setRenderEngine('ffmpeg')}}
                    className={`rounded-xl border px-4 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/15 text-white'
                        : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                    } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{vm.label}</span>
                      <span className="rounded-md border border-white/10 bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                        {vm.speed_badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-zinc-400">{vm.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {visualMode==='owned_stills'&&<section className="fd-plan"><h2>One original picture per shot</h2><p className="fd-status">Choose PNG, JPEG or WebP files (6 MB each). They are cropped to fill your chosen canvas. CLIPEX won’t generate or replace them.</p>
            {!storyboard.length&&<button type="button" className="fd-primary" onClick={()=>setStep('Topic')}>Plan shots in Topic</button>}
            {storyboard.map((v,i)=><label key={i} className="block my-2 text-xs">Shot {i+1}: {v.role} · {pictures[i]?.name||'No file chosen'}
              <input aria-label={'Picture for shot '+(i+1)} className="block mt-1" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>6*1024**2){setError('Each picture must be 6 MB or less. Your previous choice was not changed.');e.target.value='';return}setError('');setPictures(p=>({...p,[i]:f}))}}/></label>)}</section>}
          {/* Pluggable Render Engine (FFmpeg / Remotion / HyperFrames) */}
          {(() => {
            const engineMap = options.render_engines?.engines;
            const availableEngines = engineMap
              ? (['ffmpeg', 'remotion', 'hyperframes'] as RenderEngineId[])
                  .map((id) => engineMap[id])
                  .filter((e): e is NonNullable<typeof e> => Boolean(e && e.available))
              : [
                  {
                    id: 'ffmpeg' as RenderEngineId,
                    label: 'FFmpeg (Default)',
                    available: true,
                    templates: [],
                  },
                ];
            const activeMeta = availableEngines.find((e) => e.id === renderEngine) ?? availableEngines[0];
            const templates = (activeMeta?.templates || []).filter((t) => t.available !== false);

            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="block text-xs font-medium text-zinc-200">Render Engine</span>
                  <span className="font-mono text-[10px] text-zinc-400">FFmpeg default &amp; final muxer</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableEngines.filter(eng=>visualMode!=='owned_stills'||eng.id==='ffmpeg').map((eng) => {
                    const active = renderEngine === eng.id;
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => {
                          setRenderEngine(eng.id);
                          const firstTpl = (eng.templates || []).find((t) => t.available !== false)?.id || '';
                          setRenderTemplate(eng.id === 'ffmpeg' ? '' : firstTpl);
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-sky-400/70 bg-sky-500/15 text-white'
                            : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                        }`}
                      >
                        {eng.label}
                      </button>
                    );
                  })}
                </div>
                {renderEngine !== 'ffmpeg' && templates.length > 0 && (
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-zinc-400">Motion Template</span>
                    <div className="flex flex-wrap gap-2">
                      {templates.map((tpl) => {
                        const active = (renderTemplate || templates[0]?.id) === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setRenderTemplate(tpl.id)}
                            title={tpl.description}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              active
                                ? 'border-purple-400/70 bg-purple-500/15 text-white'
                                : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20'
                            }`}
                          >
                            {tpl.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          </div><div hidden={step!=='Captions'} className="space-y-3">
          <label className="flex items-center justify-between rounded-xl border border-white/10 bg-layer-2 px-4 py-3">
            <span>Burn narration captions into video</span>
            <input type="checkbox" checked={captionsEnabled} onChange={e=>setCaptionsEnabled(e.target.checked)} />
          </label>
          {!captionsEnabled&&<p className="fd-status">Narration captions are disabled. Text that belongs to a visual template may remain. A no-voice render will be silent.</p>}
          <FacelessCaptionPicker options={options} enabled={captionsEnabled} style={captionStyle}
            color={highlightColor} ratio={aspectRatio} nativePreview={nativeCloud && !offline}
            onStyle={setCaptionStyle} onColor={setHighlightColor} />

          </div><section hidden={step!=='Music'} className="fd-plan">
            <p className="fd-kicker">SOUNDTRACK</p>
            <h2><Music2 className="mr-2 inline h-4 w-4"/>{soundtrack?'Your soundtrack':'No added music'}</h2>
            <p className="fd-status">Use your own licensed audio file. It stays on this computer and is mixed into your video only when you render. No bundled, generated or downloaded songs.</p>
            {!soundtrackAvailable?<p className="fd-status">Soundtrack import requires the installed local CLIPEX engine with FFmpeg.</p>:<>
              <label className="mt-4 block text-sm font-medium text-zinc-100" htmlFor="faceless-soundtrack">Choose audio</label>
              <input ref={soundtrackInput} id="faceless-soundtrack" type="file" accept=".wav,.mp3,.m4a,.aac,.flac,.ogg,.opus" disabled={submitting} onChange={e=>chooseSoundtrack(e.target.files?.[0]??null)} className="mt-2 block w-full text-sm text-zinc-200"/>
              <p className="fd-status">Audio only · maximum 32 MiB and 10 minutes.</p>
              {soundtrack&&<div className="mt-4 space-y-3">
                <p className="break-all text-sm font-semibold text-zinc-100">{soundtrack.name} · {formatBytes(soundtrack.size)}</p>
                {soundtrackPreview&&<audio key={soundtrackPreview} ref={soundtrackAudio} src={soundtrackPreview} controls preload="metadata" className="w-full" onError={()=>setSoundtrackPreviewError('This browser cannot preview the file. The local renderer will validate its audio before export.')}/>}
                {soundtrackPreviewError&&<p role="status" className="fd-status">{soundtrackPreviewError}</p>}
                <label className="block text-sm text-zinc-100" htmlFor="soundtrack-volume">Background volume: {soundtrackVolume}%</label>
                <input id="soundtrack-volume" aria-label="Soundtrack volume" type="range" min={0} max={100} value={soundtrackVolume} disabled={submitting} onChange={e=>setSoundtrackVolume(Number(e.target.value))} className="w-full"/>
                <label className="flex items-start gap-2 text-sm text-zinc-200"><input type="checkbox" checked={soundtrackDucking} disabled={submitting} onChange={e=>setSoundtrackDucking(e.target.checked)}/> Lower music when narration is speaking</label>
                <p className="fd-status">Preview plays the original track at your chosen volume; ducking is applied during rendering. Longer tracks are trimmed; shorter ones end naturally without looping. The narration sets the video length.</p>
                <label className="flex items-start gap-2 text-sm text-zinc-100"><input type="checkbox" checked={soundtrackRights} disabled={submitting} onChange={e=>setSoundtrackRights(e.target.checked)}/> I own this audio or have permission to use it in the video.</label>
                <button type="button" className="rounded-lg border border-white/15 px-3 py-2 text-sm" disabled={submitting} onClick={clearSoundtrack}>Remove soundtrack</button>
              </div>}
            </>}
          </section>
          <div hidden={step!=='Finish'}><div className="fd-plan"><p className="fd-kicker">LOCAL EXPORT</p><h2>Ready to render?</h2>
            {problems.length?<ul>{problems.map(v=><li key={v}>{v}</li>)}</ul>:<p className="fd-status">Your local tools are configured. Hardware availability is checked during rendering.</p>}
            <p className="fd-status">{voice||'No voice selected'} · {aspectRatio} · {captionsEnabled ? captionStyle + ' captions' : 'No narration captions'} · {soundtrack ? 'Imported soundtrack ('+soundtrackVolume+'%)' : 'No soundtrack'}</p></div>
          {error ? (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || problems.length>0}
            className="studio-cta flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white shadow-lg transition-transform active:scale-[0.99] disabled:opacity-55"
            style={{
              background: 'linear-gradient(90deg, #2563eb 0%, #7c3aed 50%, #ff6b2b 100%)',
            }}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Queueing generation…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Faceless Video
              </>
            )}
          </button>
          </div><div className="fd-nav"><button type="button" disabled={step==='Topic'} onClick={()=>setStep(STEPS[Math.max(0,STEPS.indexOf(step)-1)]!)}>Back</button>
          {step!=='Finish'&&<button type="button" className="fd-primary" onClick={()=>setStep(STEPS[STEPS.indexOf(step)+1]!)}>Next: {STEPS[STEPS.indexOf(step)+1]}</button>}</div>
          {error && step!=='Finish' && <p role="alert" className="fd-error">{error}</p>}
        </form>

        {/* Story plan is text, never presented as a generated preview. */}
        <div className="space-y-6">
          <div className="fd-plan" aria-live="polite"><p className="fd-kicker">BEFORE THE RENDER</p><h2>Story plan</h2>
          <p className="fd-status">{storyTopic||hook||'Choose an idea or write a script to start.'}</p>
          <dl><dt>Target</dt><dd>{storySeconds} seconds · {count} planned shots · about {Math.round(storySeconds/count)}s each</dd>
          <dt>Spoken length</dt><dd>{wordCount?'~'+estSeconds+'s from '+wordCount+' words':'No script yet'}</dd>
          <dt>Canvas</dt><dd>{aspectRatio} · {options.themes.find(t=>t.id===theme)?.label}</dd></dl>
          {storyboard.length>0&&<ol>{storyboard.map((v,i)=><li key={i}>{v.role}: {v.visual||v.narration}</li>)}</ol>}
          <p className="fd-status">Planning estimates only. The saved MP4 uses the actual narration length.</p></div>
          <div className="rounded-[24px] border border-white/[0.08] bg-layer-1 p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Preview & Export</h2>
              {selectedJob?.status === 'complete' && selectedJob.has_output ? (
                <button
                  type="button"
                  disabled={savingVideo}
                  onClick={async () => {
                    if (!selectedJob) return;
                    setSavingVideo(true);
                    try {
                      const outcome = await shareOrSaveMediaUrl(
                        api.facelessMediaUrl(selectedJob.id, 'video', true),
                        `clipper-faceless-${selectedJob.id.slice(0, 8)}.mp4`,
                        selectedJob.hook || 'CLIPEX Faceless Video',
                      );
                      if (outcome === 'shared') {
                        onNotify('Opened iPhone Share Sheet — tap Save Video to add to Photos.', 'success');
                      } else if (outcome === 'downloaded') {
                        onNotify('Downloading faceless MP4…', 'success');
                      }
                    } finally {
                      setSavingVideo(false);
                    }
                  }}
                  className="inline-flex min-h-[40px] sm:min-h-0 items-center gap-2 rounded-xl sm:rounded-lg border border-sky-400/40 bg-sky-500/15 px-4 py-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 disabled:opacity-60"
                >
                  {savingVideo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  {savingVideo ? 'Preparing…' : 'Save / Download MP4'}
                </button>
              ) : null}
            </div>

            {selectedJob ? (
              isRendering ? (
                <div className="space-y-4 rounded-2xl border border-violet-400/30 bg-layer-2 p-6 text-center">
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-sky-400/35 bg-sky-500/15">
                    <Loader2 className="h-6 w-6 animate-spin text-sky-300" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white capitalize">
                      {selectedJob.stage.replace(/_/g, ' ')} — {selectedJob.progress}%
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">{selectedJob.message}</p>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(6, selectedJob.progress)}%`,
                        background: 'linear-gradient(90deg, #38bdf8 0%, #a855f7 55%, #ff6b2b 100%)',
                      }}
                    />
                  </div>
                </div>
              ) : selectedJob.status === 'failed' ? (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-6 text-xs text-rose-200">
                  <p className="font-semibold text-rose-100">Generation failed</p>
                  <p className="mt-1">{selectedJob.error || 'Unknown rendering error'}</p>
                </div>
              ) : selectedJob.has_output ? (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-black">
                    <video
                      key={selectedJob.id}
                      src={api.facelessMediaUrl(selectedJob.id, 'video')}
                      poster={selectedJob.has_poster ? api.facelessMediaUrl(selectedJob.id, 'poster') : undefined}
                      controls
                      playsInline
                      className={`mx-auto w-full object-contain ${
                        selectedJob.aspect_ratio === '9:16' ? 'max-h-[460px]' : 'max-h-[340px]'
                      }`}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2 font-mono text-[10.5px]">
                    <span className="rounded-md border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-sky-200">
                      {selectedJob.width}×{selectedJob.height}
                    </span>
                    <span className="rounded-md border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-violet-200">
                      {selectedJob.duration_s?.toFixed(1)}s
                    </span>
                    <span className="rounded-md border border-orange-400/25 bg-orange-500/10 px-2 py-0.5 text-orange-200">
                      {selectedJob.encoder || 'h264'}
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300">
                      {formatBytes(selectedJob.file_size)}
                    </span>
                    {selectedJob.tts_engine ? (
                      <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300">
                        {selectedJob.tts_engine}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null
            ) : (
              <div className="grid min-h-[260px] place-items-center rounded-2xl border border-dashed border-white/[0.12] bg-layer-2 p-6 text-center">
                <div className="space-y-2">
                  <Clapperboard className="mx-auto h-8 w-8 text-violet-300/70" />
                  <p className="text-sm font-medium text-zinc-200">Your faceless video will appear here</p>
                  <p className="text-xs text-zinc-400">
                    Pick a starter script or write your own, then hit Generate.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Recent History */}
          {jobs.length > 0 ? (
            <div className="rounded-[24px] border border-white/[0.08] bg-layer-1 p-6 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Recent Faceless Videos ({jobs.length})
              </h3>
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {jobs.map((job) => {
                  const active = selectedJob?.id === job.id;
                  return (
                    <div
                      key={job.id}
                      onClick={() => setSelectedId(job.id)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 transition-colors ${
                        active
                          ? 'border-sky-400/50 bg-sky-500/10'
                          : 'border-white/[0.07] bg-layer-2 hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">
                          {job.hook || job.script}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                          {job.aspect_ratio} · {job.caption_style} · {job.status}
                          {job.duration_s ? ` · ${job.duration_s.toFixed(1)}s` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(job.id);
                        }}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div></section>
    </div>
  );
}
