import { isFreeMode } from '../lib/freeMode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  CalendarDays,
  Captions,
  Check,
  ChevronDown,
  Clapperboard,
  Copy,
  Crop,
  Download,
  FileText,
  Film,
  ImageIcon,
  Languages,
  Layers,
  Loader2,
  Lock,
  Minus,
  Monitor,
  MessageSquare,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  SkipBack,
  SkipForward,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import { CaptionLayerControl } from '../components/CaptionLayerControl';
import { addCaptionLayer, canPreviewCaptionLayer, readCaptionMode, type CaptionMode } from '../lib/captionLayer';
import { ManualCaptionEditor } from '../components/ManualCaptionEditor';
import { TimelineTracks } from '../components/TimelineTracks';
import { EditorMediaBin } from '../components/EditorMediaBin';
import { MediaSequenceTimeline } from '../components/MediaSequenceTimeline';
import { MediaSequencePreview } from '../components/MediaSequencePreview';
import { initialMediaDraft,addAssetToDraft,validateMediaDraft,mediaTotal,hasEnhancedMedia,type MediaDraft,type EditorAsset,type EditorAssetKind } from '../lib/mediaTimeline';
import '../components/editor-media-timeline.css';
import { OutputSequenceStrip } from '../components/OutputSequenceStrip';
import { frameSampleTimes } from '../lib/timelineVisuals';
import './pro-editor.css';
import { readSavedEditorDraft } from '../lib/timelineRestore';
import { sourceAudioRegions,withAudioRegions,hasSourceAudioEdits,splitAudioRegion,deleteAudioRegion,trimAudioEdge,trimVideoEdge,sourceAudioPreviewGain,playbackPart,nextPlaybackPart,planDraftPreviewTick,sourcePreviewCanRun,type TrackKind,type TrimEdge } from '../lib/timelineEditing';
import { QuickScheduleModal } from '../components/QuickScheduleModal';
import { SocialPublishModal } from '../components/SocialPublishModal';
import { UpgradeResolutionModal } from '../components/UpgradeResolutionModal';
import * as api from '../lib/api';
import { EDITOR_OPTIONAL_TIMEOUT_MS, loadEditorCore, withEditorDeadline } from '../lib/editorLoad';
import { deleteSegment, editFingerprint, moveSegment, setSegmentBounds, splitSource, trimSource, type TimelineChange } from '../lib/editState';
import { activeCaption, canonicalCaptionCues, readSavedCaptionCues, seedCaptionCues, validateCaptionCues } from '../lib/manualCaptions';
import { pickLocalFile, shareOrSaveVideoBlob } from '../lib/files';
import {
  CAPTION_PRESET_META,
  clipHookTitle,
  computeScoreBreakdown,
  formatDuration,
  formatTimecode,
  isHexColor,
  isResolutionLocked,
  RESOLUTION_OPTIONS,
  shortId,
} from '../lib/format';
import {
  DEFAULT_AUDIO,
  DEFAULT_BRAND,
  DEFAULT_REFRAME,
  type Account,
  type AudioOptions,
  type Brand,
  type BrandKit,
  type BrollAsset,
  type BrollSuggestion,
  type Capabilities,
  type Clip,
  type ClipComment,
  type CaptionSegmentItem,
  type DubItem,
  type EnhanceSpeechResult,
  type ExportResolution,
  type ProjectSummary,
  type Reframe,
  type Revision,
  type Segment,
  type TextOverlay,
  type ThumbnailItem,
  type Tracking,
} from '../lib/types';

type Tool = 'properties' | 'style' | 'framing' | 'notes';
type LeftTab = 'media' | 'transcript' | 'captions' | 'broll' | 'audio' | 'brand' | 'ai';

const LEFT_TABS: Array<{ id: LeftTab; label: string; short: string; icon: typeof Sparkles }> = [
  { id: 'media', label: 'Project media and export speed', short: 'Media', icon: Film },
  { id: 'transcript', label: 'Edit captions and transcript', short: 'Captions', icon: FileText },
  { id: 'captions', label: 'Caption styles and templates', short: 'Styles', icon: Captions },
  { id: 'broll', label: 'B-Roll', short: 'B-Roll', icon: Clapperboard },
  { id: 'audio', label: 'Audio', short: 'Audio', icon: AudioLines },
  { id: 'brand', label: 'Brand & Text', short: 'Brand', icon: Palette },
  { id: 'ai', label: 'Thumbnails & Dub', short: 'AI/Dub', icon: Sparkles },
];

const INSPECTOR_TABS: Array<{ id: Tool; label: string; short: string; icon: typeof Sparkles }> = [
  { id: 'properties', label: 'Selected clip and track properties', short: 'Clip', icon: Layers },
  { id: 'style', label: 'Caption style', short: 'Style', icon: SlidersHorizontal },
  { id: 'framing', label: 'Framing & reframe', short: 'Framing', icon: Crop },
  { id: 'notes', label: 'Notes & AI insights', short: 'Notes', icon: StickyNote },
];

const COLOR_SWATCHES = ['#ff5e1a', '#A855F7', '#F59E0B', '#38BDF8', '#F43F5E', '#FFFFFF'];
const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'your', 'have', 'are', 'was']);
const RATIOS = ['9:16', '1:1', '4:5', '16:9'] as const;
const sourcePreviewForeground=()=>sourcePreviewCanRun(document.visibilityState==='visible',Boolean(window.clipper),document.hasFocus());

interface HistorySnapshot {
  brand: Brand;
  reframe: Reframe;
  segments: Segment[];
  wordEdits: string[] | null;
  captionCues: CaptionSegmentItem[] | null;
  captionMode: CaptionMode;
  ratio: string;
  layout: 'Fill' | 'Split' | 'Fit';
  trackOn: boolean;
  audio: AudioOptions;
  transition: 'cut' | 'fade' | 'zoom';
  useIntro: boolean;
  useOutro: boolean;
  brollOn: boolean;
  brollStart: number;
  brollEnd: number;
  selectedBroll: string;
  selectedSegment: number;
  selectedAudioRegion: number;
  selectedTrack: TrackKind;
  mediaDraft: MediaDraft|null;
  mediaPlayhead: number;
  resolution: ExportResolution;
}

export function Editor({
  projectId,
  initialClipIndex = 1,
  restoreRevision,
  caps,
  account = null,
  onBack,
  onNotify,
  onRefreshPlans,
  onOpenSocials,
}: {
  projectId: string;
  initialClipIndex?: number;
  restoreRevision?: string;
  caps: Capabilities | null;
  account?: Account | null;
  onBack: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onRefreshPlans?: () => Promise<void>;
  onOpenSocials?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const playSegmentRef = useRef<number | null>(null);
  const desiredSourceSeek = useRef<number | null>(null);
  const rawSourceAttempted=useRef(false);
  const dragLogo = useRef<{ ox: number; oy: number; sx: number; sy: number; mode: 'move' | 'resize' } | null>(null);

  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [bootAttempt, setBootAttempt] = useState(0);
  const [clips, setClips] = useState<Clip[]>([]);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [clipIndex, setClipIndex] = useState(initialClipIndex);
  const [ratio, setRatio] = useState<string>('9:16');
  const [layout, setLayout] = useState<'Fill' | 'Split' | 'Fit'>('Fill');
  const [trackOn, setTrackOn] = useState(true);
  const [safeZoneOn, setSafeZoneOn] = useState(false);
  const [liveCaptionPreview, setLiveCaptionPreview] = useState(false);
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);
  const [reframe, setReframe] = useState<Reframe>(DEFAULT_REFRAME);
  const [audio, setAudio] = useState<AudioOptions>(DEFAULT_AUDIO);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [mediaDraft,setMediaDraft] = useState<MediaDraft|null>(null);
  const [editorAssets,setEditorAssets] = useState<EditorAsset[]>([]);
  const [mediaLoading,setMediaLoading] = useState(false);
  const [mediaAssetsReady,setMediaAssetsReady] = useState(false);
  const [mediaBusy,setMediaBusy] = useState<EditorAssetKind|null>(null);
  const [mediaError,setMediaError] = useState('');
  const [mediaPlayhead,setMediaPlayhead] = useState(0);
  const [mediaPreviewOpen,setMediaPreviewOpen] = useState(false);
  const [mediaReload,setMediaReload] = useState(0);
  const [wordEdits, setWordEdits] = useState<string[] | null>(null);
  const [captionCues, setCaptionCues] = useState<CaptionSegmentItem[] | null>(null);
  const [captionMode, setCaptionMode] = useState<CaptionMode>('auto');
  const [cleanCaptionUrl, setCleanCaptionUrl] = useState('');
  const [captionPreviewBusy, setCaptionPreviewBusy] = useState(false);
  const captionPreviewAbort = useRef<AbortController | null>(null);
  const captionDraftTouched = useRef(false);
  const interactionBaseline=useRef<string|null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [preview, setPreview] = useState('');
  const [status, setStatus] = useState('Loading studio…');
  const [rendering, setRendering] = useState(false);

  const [tool, setTool] = useState<Tool>('properties');
  const [mobilePanel,setMobilePanel] = useState<'none'|'tools'|'inspector'>('none');
  const toolPaneRef=useRef<HTMLElement|null>(null);
  const inspectorPaneRef=useRef<HTMLElement|null>(null);
  const timelinePaneRef=useRef<HTMLElement|null>(null);
  function openMobilePanel(panel:'none'|'tools'|'inspector') {
    setMobilePanel(panel);
    if(window.innerWidth<1024)requestAnimationFrame(()=>{
      (panel==='tools'?toolPaneRef.current:panel==='inspector'?inspectorPaneRef.current:timelinePaneRef.current)?.scrollIntoView({block:'nearest',behavior:'auto'});
    });
  }
  function openLeftTool(tab:LeftTab){setLeftTab(tab);openMobilePanel('tools');}
  const [leftTab, setLeftTab] = useState<LeftTab>('transcript');
  const [notesView, setNotesView] = useState<'comments' | 'insights'>('comments');
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishMode, setPublishMode] = useState<'immediate' | 'scheduled'>('immediate');

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [peakData,setPeaks]=useState<{key:string;items:number[]}>({key:'',items:[]});
  const [frameData,setFrames]=useState<{key:string;items:string[]}>({key:'',items:[]});

  const [transcriptFilter, setTranscriptFilter] = useState('');
  const [editWord, setEditWord] = useState<{ index: number; text: string } | null>(null);
  const [transition, setTransition] = useState<'cut' | 'fade' | 'zoom'>('cut');
  const [useIntro, setUseIntro] = useState(false);
  const [useOutro, setUseOutro] = useState(false);
  const [resolution, setResolution] = useState<ExportResolution>(
    account?.entitlements?.max_resolution === '720p' ? '720p' : '1080p',
  );
  const [lastRendered, setLastRendered] = useState<{ fingerprint: string; url: string; revision: string } | null>(null);
  const [selectedSegment, setSelectedSegment] = useState(0);
  const [selectedAudioRegion, setSelectedAudioRegion] = useState(0);
  const [selectedTrack, setSelectedTrack] = useState<TrackKind>('video');
  const [assetEpoch, setAssetEpoch] = useState(0);
  const activeEdit = useRef('');
  const renderLock = useRef(false);
  const pendingSourceSeek = useRef<number | null>(null);
  const userPickedResRef = useRef(false);
  const kitDefaultsAllowed = useRef(true);
  const [upgradePrompt, setUpgradePrompt] = useState<{
    resolution: ExportResolution;
    requiredPlan: 'starter' | 'pro';
    upgradeUrl?: string;
  } | null>(null);

  // B-Roll
  const [brollOn, setBrollOn] = useState(false);
  const [brollStart, setBrollStart] = useState(0);
  const [brollEnd, setBrollEnd] = useState(2);
  const [brollAssets, setBrollAssets] = useState<BrollAsset[]>([]);
  const [selectedBroll, setSelectedBroll] = useState('');
  const [brollSugs, setBrollSugs] = useState<BrollSuggestion[]>([]);

  // Social / Insights
  const [social, setSocial] = useState<{ caption: string; hashtags: string[] } | null>(null);
  const [copiedSocial, setCopiedSocial] = useState(false);

  // Comments
  const [comments, setComments] = useState<ClipComment[]>([]);
  const [commentText, setCommentText] = useState('');

  // Standalone Audio Enhance
  const [speechRes, setSpeechRes] = useState<EnhanceSpeechResult | null>(null);
  const [enhancing, setEnhancing] = useState(false);

  // AI Tools (Thumbnails & Dubbing)
  const [thumbs, setThumbs] = useState<ThumbnailItem[]>([]);
  const [thumbHeadline, setThumbHeadline] = useState('');
  const [thumbRatio, setThumbRatio] = useState<'16:9' | '9:16' | '1:1'>('9:16');
  const [dubLang, setDubLang] = useState('es');
  const [dubText, setDubText] = useState('');
  const [dubs, setDubs] = useState<DubItem[]>([]);
  const [aiBusy, setAiBusy] = useState(false);

  // Undo / Redo History
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);

  const clip = clips[clipIndex - 1];
  const sourceUrl = `/projects/${projectId}/clips/${clipIndex}/download`;
  const cleanCaptionPreview = cleanCaptionUrl === `/projects/${projectId}/clips/${clipIndex}/caption-preview` && preview === cleanCaptionUrl;
  const sourcePreview = preview === sourceUrl || cleanCaptionPreview;
  const manualCaptionsSupported = caps?.features?.manual_caption_cues === true;
  const captionPolicySupported = caps?.features?.source_caption_policy === true;
  const mediaSupported = caps?.features?.timeline_media === true;
  const mediaBlocked = transition!=='cut'||useIntro||useOutro||brollOn||audio.music||audio.remove_silence||audio.remove_fillers
    ? 'For an imported-media sequence, choose Cut transition and turn off intro/outro, B-roll, legacy Brand Kit music and automatic pause/filler cuts. Your current settings have not been changed.'
    : null;
  const mediaRenderError=mediaDraft&&clip?(!mediaSupported?'Update the local engine to render this media sequence.':mediaBlocked||validateMediaDraft(mediaDraft,editorAssets,clip)):null;
  const captionSourceEvidence = clip?.source_has_captions ?? revisions.find((item) =>
    Number(item.spec?.index) === clipIndex && typeof item.spec?.source_has_captions === 'boolean'
  )?.spec?.source_has_captions as boolean | undefined;
  const addsCaptions = addCaptionLayer(captionMode, captionSourceEvidence);
  const captionError = captionCues !== null && clip
    ? !manualCaptionsSupported ? 'Update the video engine to render manual captions, or return to auto captions.' : validateCaptionCues(captionCues, clip)
    : '';
  const savedCaptionCues = useMemo(() => {
    if (!clip || !manualCaptionsSupported) return null;
    const latest = revisions.find((item) => Number(item.spec?.index) === clipIndex);
    return readSavedCaptionCues(latest?.spec?.caption_cues, clip);
  }, [clip, clipIndex, revisions, manualCaptionsSupported]);
  const sourceClockReady = sourcePreview && !!clip && Number.isFinite(duration) && Math.abs(duration - (clip.end - clip.start)) <= 0.3;
  const showCaptionLayer = canPreviewCaptionLayer(cleanCaptionPreview && sourceClockReady, liveCaptionPreview, captionMode, captionSourceEvidence);
  const editKey = `${projectId}:${clipIndex}`;
  // Retain genuine source media while viewing a rendered revision, but never
  // surface another clip/project's samples during asynchronous navigation.
  const frames=frameData.key===editKey?frameData.items:[];
  const peaks=peakData.key===editKey?peakData.items:[];
  activeEdit.current = editKey;
  useEffect(()=>{
    const controller=new AbortController();setEditorAssets([]);setMediaAssetsReady(false);setMediaError('');setMediaBusy(null);
    if(!mediaSupported){setMediaLoading(false);return;}
    setMediaLoading(true);
    void api.listEditorAssets(projectId,controller.signal).then(assets=>{
      if(!controller.signal.aborted){setEditorAssets(assets);setMediaAssetsReady(true);}
    }).catch(error=>{
      if(!controller.signal.aborted)setMediaError(error instanceof Error?error.message:'Project assets could not be loaded.');
    }).finally(()=>{if(!controller.signal.aborted)setMediaLoading(false)});
    return()=>controller.abort();
  },[projectId,mediaSupported,mediaReload]);

  // Audio edits are source-window settings, never offsets into a previous revision.
  useEffect(() => {
    setAudio((prev) => ({
      ...prev,
      source_regions: null,
      source_start: null,
      source_end: null,
      source_gain_db: 0,
      source_fade_in_s: 0,
      source_fade_out_s: 0,
    }));
  }, [projectId, clipIndex]);
  const sourceAudioDuration = clip ? clip.end - clip.start : 0;
  const audioRegionsSupported = caps?.features?.source_audio_regions === true;
  const manualAudioEdits = hasSourceAudioEdits(audio);
  const audioRegionsEditable = audioRegionsSupported && !audio.remove_silence && !audio.remove_fillers && !rendering;
  const audioRegions = useMemo(() => clip ? sourceAudioRegions(audio,clip.start,clip.end) : [], [audio,clip]);
  const selectedAudio = audioRegions[selectedAudioRegion];
  const sourceAudioIn = Math.max(0, (selectedAudio?.start ?? clip?.start ?? 0) - (clip?.start ?? 0));
  const sourceAudioOut = Math.max(sourceAudioIn, (selectedAudio?.end ?? clip?.start ?? 0) - (clip?.start ?? 0));
  const sourceAudioLength = audioRegions.length ? Math.min(...audioRegions.map(r=>r.end-r.start)) : 0;
  const maxSourceFade = (other: number) => Math.min(30, Math.max(0, Math.floor((sourceAudioLength - other) * 100) / 100));
  const words = useMemo(() => {
    if (!clip) return [];
    return clip.words.map((word, index) => ({ ...word, text: wordEdits?.[index] ?? word.text }));
  }, [clip, wordEdits]);

  const timelineCaptionItems=useMemo(()=>clip&&addsCaptions?(captionCues??seedCaptionCues(words,clip)??[]):[],[clip,addsCaptions,captionCues,words]);
  const breakdown = useMemo(() => (clip ? computeScoreBreakdown(clip) : null), [clip]);

  const captureHistory = useCallback((): HistorySnapshot => ({
    brand, reframe, segments, wordEdits, captionCues, captionMode, ratio, layout, trackOn, audio, transition, useIntro, useOutro,
    brollOn, brollStart, brollEnd, selectedBroll, selectedSegment, selectedAudioRegion, selectedTrack, mediaDraft, mediaPlayhead, resolution,
  }), [brand, reframe, segments, wordEdits, captionCues, captionMode, ratio, layout, trackOn, audio, transition, useIntro, useOutro,
    brollOn, brollStart, brollEnd, selectedBroll, selectedSegment, selectedAudioRegion, selectedTrack, mediaDraft, mediaPlayhead, resolution]);

  const restoreHistory = useCallback((snapshot: HistorySnapshot) => {
    setBrand(snapshot.brand); setReframe(snapshot.reframe); setSegments(snapshot.segments);
    setWordEdits(snapshot.wordEdits); setCaptionCues(snapshot.captionCues); setCaptionMode(snapshot.captionMode); setRatio(snapshot.ratio); setLayout(snapshot.layout);
    setTrackOn(snapshot.trackOn); setAudio(snapshot.audio); setTransition(snapshot.transition);
    setUseIntro(snapshot.useIntro); setUseOutro(snapshot.useOutro); setBrollOn(snapshot.brollOn);
    setBrollStart(snapshot.brollStart); setBrollEnd(snapshot.brollEnd); setSelectedBroll(snapshot.selectedBroll);
    setSelectedSegment(Math.max(0, Math.min(snapshot.selectedSegment, snapshot.segments.length - 1)));
    setSelectedAudioRegion(snapshot.selectedAudioRegion); setSelectedTrack(snapshot.selectedTrack);
    setMediaDraft(snapshot.mediaDraft);setMediaPlayhead(snapshot.mediaPlayhead);setMediaPreviewOpen(false);
    videoRef.current?.pause();playSegmentRef.current=null;
    setResolution(snapshot.resolution);
  }, []);

  const pushHistory = useCallback(() => {
    const snapshot = captureHistory();
    setPast((prev) => [...prev.slice(-19), snapshot]);
    setFuture([]);
  }, [captureHistory]);

  const undo = useCallback(() => {
    const last = past[past.length - 1];
    if (!last) return;
    setFuture((prev) => [captureHistory(), ...prev.slice(0, 19)]);
    setPast(past.slice(0, -1));
    restoreHistory(last);
  }, [past, captureHistory, restoreHistory]);

  const redo = useCallback(() => {
    const next = future[0];
    if (!next) return;
    setPast((prev) => [...prev.slice(-19), captureHistory()]);
    setFuture(future.slice(1));
    restoreHistory(next);
  }, [future, captureHistory, restoreHistory]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    kitDefaultsAllowed.current = true;
    setBootLoading(true);
    setBootError('');
    setStatus('Loading studio…');
    setProject(null);
    setClips([]);
    setRevisions([]);
    setKit(null);
    setBrollAssets([]);
    setPreview('');

    void loadEditorCore(api, projectId, initialClipIndex, signal).then(({ project: info, clips: nextClips, clipIndex: safeIdx }) => {
      if (signal.aborted) return;
      setProject(info);
      setClips(nextClips);
      setClipIndex(safeIdx);
      setBootLoading(false);
      if (info.status !== 'complete') {
        setStatus(info.error || `Project is ${info.status}`);
        return;
      }
      const chosen = nextClips[safeIdx - 1];
      if (!chosen) { setBootError('The selected clip is not ready. Retry.'); return; }
      setSegments([{ start: chosen.start, end: chosen.end }]);
      setPreview(`/projects/${projectId}/clips/${safeIdx}/download`);
      setStatus(`Editing clip #${safeIdx}`);

      // Preferences, B-roll and revision history must not block opening the clip.
      void withEditorDeadline(api.getBrandKit, signal, EDITOR_OPTIONAL_TIMEOUT_MS).then((value) => {
        if (!signal.aborted) setKit(value);
      }).catch(() => undefined);
      void withEditorDeadline(api.listBrollAssets, signal, EDITOR_OPTIONAL_TIMEOUT_MS).then((value) => {
        if (!signal.aborted) setBrollAssets(value);
      }).catch(() => undefined);
      void withEditorDeadline((requestSignal) => api.getRevisions(projectId, requestSignal), signal, EDITOR_OPTIONAL_TIMEOUT_MS).then((value) => {
        if (!signal.aborted) setRevisions(value);
      }).catch(() => undefined);
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      setBootLoading(false);
      setBootError(error instanceof Error ? error.message : 'Could not load project');
    });
    return () => controller.abort();
  }, [projectId, initialClipIndex, bootAttempt]);

  useEffect(() => {
    if (!userPickedResRef.current && account?.entitlements?.max_resolution === '720p' && account?.entitlements?.enforced !== false) {
      setResolution('720p');
    }
  }, [account?.entitlements?.max_resolution, account?.entitlements?.enforced]);

  useEffect(() => {
    if (!kit || !kitDefaultsAllowed.current) return;
    setBrand((prev) => ({
      ...prev,
      style: kit.caption_style,
      accent: kit.accent,
      highlight: kit.highlight,
      font_size: kit.font_size,
      weight: kit.weight,
      position: kit.position,
      watermark: kit.watermark,
      watermark_logo: kit.watermark_logo,
      custom_logo: kit.custom_logo && Boolean(kit.assets.logo),
      logo_x: kit.logo_x,
      logo_y: kit.logo_y,
      logo_scale: kit.logo_scale,
    }));
    setAudio((prev) => ({ ...prev, music_volume: kit.music_volume, music_duck: kit.music_duck }));
    if (kit.assets.broll && !selectedBroll) setSelectedBroll(kit.assets.broll);
  }, [kit]);

  useEffect(() => {
    if (!clip) return;
    if (clip.scoring_mode === 'manual_import') {
      // Preserve source orientation and fit instead of forcing a speech-oriented portrait crop.
      setRatio(clip.recommended_ratio || '16:9');
      setLayout('Fit');
      setTrackOn(false);
    }
    setSegments([{ start: clip.start, end: clip.end }]);
    setMediaDraft(null);setMediaPlayhead(0);setMediaPreviewOpen(false);
    setSelectedSegment(0);setSelectedAudioRegion(0);setSelectedTrack('video');playSegmentRef.current=null;desiredSourceSeek.current=null;rawSourceAttempted.current=false;
    setLastRendered(null);
    pendingSourceSeek.current = null;
    setBrollStart(0);
    setBrollEnd(Math.min(2, clip.end - clip.start));
    setWordEdits(null);
    setCaptionCues(null);
    setCaptionMode(readCaptionMode(clip.caption_mode));
    captionDraftTouched.current = false;
    interactionBaseline.current=null;
    setEditWord(null);
    setCleanCaptionUrl('');
    captionPreviewAbort.current?.abort();
    captionPreviewAbort.current = null;
    setCaptionPreviewBusy(false);
    setLiveCaptionPreview(false);
    setPast([]);
    setFuture([]);
    setPreview(`/projects/${projectId}/clips/${clipIndex}/download`);
    // A suggested clip title is metadata, not a banner the user chose to add.
    setBrand((prev) => ({ ...prev, hook_text: '', text_overlays: [] }));
    setThumbHeadline(clipHookTitle(clip).slice(0, 48));
    setCurrent(0);
    void api.socialCopy(projectId, clipIndex).then(setSocial).catch(() => setSocial(null));
    void api.listClipComments(projectId, clipIndex).then(setComments).catch(() => setComments([]));
  }, [clip, clipIndex, projectId]);

  useEffect(() => {
    if (!clip) return;
    setTracking(null);
    if (clip.scoring_mode === 'manual_import') return;
    let cancelled = false;
    void api.getTracking(projectId, clipIndex, ratio).then((value) => {
      if (!cancelled) setTracking(value);
    }).catch(() => { if (!cancelled) setTracking(null); });
    return () => { cancelled = true; };
  }, [clip, clipIndex, projectId, ratio]);

  useEffect(() => {
    if (leftTab !== 'ai') return;
    void api.listThumbnails(projectId, clipIndex).then(setThumbs).catch(() => undefined);
    void api.listClipDubs(projectId, clipIndex).then(setDubs).catch(() => undefined);
  }, [leftTab, projectId, clipIndex]);

  useEffect(() => {
    const mode = layout === 'Split' ? 'split' : layout === 'Fit' ? 'fit' : trackOn ? 'auto' : 'manual';
    setReframe((prev) => ({ ...prev, mode }));
  }, [layout, trackOn]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate, preview]);

  useEffect(() => () => captionPreviewAbort.current?.abort(), []);

  // Decode waveform peaks
  useEffect(() => {
    if (!preview || !sourceClockReady) return;
    setPeaks({key:editKey,items:[]});
    let cancelled = false;
    const controller = new AbortController();
    let ctx: AudioContext | undefined;
    (async () => {
      try {
        const response = await fetch(preview, { credentials: 'include', signal: controller.signal });
        if (!response.ok) throw new Error('Clip audio unavailable');
        const buffer = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buffer.slice(0));
        const channels = Array.from({length:decoded.numberOfChannels},(_,index)=>decoded.getChannelData(index));
        const data = channels[0];
        if (!data) return;
        const buckets = 160;
        const size = Math.max(1, Math.floor(data.length / buckets));
        const next: number[] = [];
        for (let i = 0; i < buckets; i += 1) {
          let peak = 0;
          for (let j = 0; j < size; j += 1) for(const channel of channels)peak=Math.max(peak,Math.abs(channel[i*size+j]||0));
          next.push(peak);
        }
        if (!cancelled) setPeaks({key:editKey,items:next});
      } catch {
        if (!cancelled) setPeaks({key:editKey,items:[]});
      } finally {
        if (ctx) await ctx.close().catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [preview,sourceClockReady,editKey]);

  // Decode real source thumbnails without moving the audible player. A first
  // seek at t=0 may never fire seeked, so sample at bucket centers and bound waits.
  useEffect(()=>{
    if(!preview||!sourceClockReady)return;
    setFrames({key:editKey,items:[]});
    const controller=new AbortController();
    const probe=document.createElement('video');
    probe.muted=true;
    probe.playsInline=true;
    probe.preload='auto';
    probe.crossOrigin='anonymous';
    let started=false;
    const waitForSeek=(time:number)=>new Promise<boolean>(resolve=>{
      let timer:ReturnType<typeof setTimeout>;
      const finish=(ok:boolean)=>{clearTimeout(timer);probe.removeEventListener('seeked',done);probe.removeEventListener('error',fail);controller.signal.removeEventListener('abort',fail);resolve(ok);};
      const done=()=>finish(true),fail=()=>finish(false);
      if(controller.signal.aborted){resolve(false);return;}
      if(Math.abs(probe.currentTime-time)<0.002&&probe.readyState>=2){resolve(true);return;}
      probe.addEventListener('seeked',done,{once:true});probe.addEventListener('error',fail,{once:true});
      controller.signal.addEventListener('abort',fail,{once:true});
      timer=setTimeout(fail,2500);
      try{probe.currentTime=time;}catch{fail();}
    });
    const capture=async()=>{
      if(started||controller.signal.aborted)return;
      started=true;
      const duration=probe.duration, width=probe.videoWidth,height=probe.videoHeight;
      if(!Number.isFinite(duration)||duration<=0||width<=0||height<=0)return;
      const canvas=document.createElement('canvas'),scale=144/Math.max(width,height);
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      const ctx=canvas.getContext('2d');if(!ctx)return;
      const shots:string[]=[];
      for(const time of frameSampleTimes(duration,12)){
        if(!(await waitForSeek(time))||controller.signal.aborted)return;
        try{ctx.drawImage(probe,0,0,canvas.width,canvas.height);shots.push(canvas.toDataURL('image/jpeg',.72));}catch{return;}
      }
      if(!controller.signal.aborted)setFrames({key:editKey,items:shots});
    };
    probe.addEventListener('loadeddata',capture,{once:true});
    probe.src=preview;
    return()=>{controller.abort();probe.removeEventListener('loadeddata',capture);probe.removeAttribute('src');probe.load();};
  },[preview,sourceClockReady,editKey]);

  const syncPreviewAudio=useCallback((video:HTMLVideoElement)=>{
    // Never unmute raw footage while hidden or traversing a source seek.
    if(sourcePreview&&(!sourcePreviewForeground()||video.seeking)){video.muted=true;return;}
    const gain=sourceClockReady&&clip?sourceAudioPreviewGain(audioRegions,clip.start+video.currentTime,audio):sourcePreview&&audio.mute?0:1;
    video.muted=gain<=0;try{video.volume=Math.max(0,Math.min(1,gain));}catch{/* Some mobile browsers limit programmatic volume; mute still auditions removed regions. */}
  },[sourceClockReady,clip,audioRegions,audio,sourcePreview]);
  useEffect(()=>{const video=videoRef.current;if(video)syncPreviewAudio(video);},[syncPreviewAudio,preview]);

  const pauseSourcePreview=useCallback((video:HTMLVideoElement)=>{
    if(videoRef.current!==video||!sourcePreview)return;
    const wasPlaying=!video.paused||playSegmentRef.current!==null;
    video.muted=true;
    video.pause();
    playSegmentRef.current=null;
    setPlaying(false);
    setCurrent(video.currentTime);
    if(wasPlaying)setStatus('Source preview paused in the background. Press Play to resume.');
  },[sourcePreview]);
  useEffect(()=>{
    // Rendering a draft uses a source-clock scheduler. An occluded/minimized
    // renderer can throttle it, so do not let source media run in that state.
    if(!sourcePreview)return;
    const pause=()=>{const v=videoRef.current;if(v)pauseSourcePreview(v);};
    const visibility=()=>{if(!sourcePreviewForeground())pause();else{const v=videoRef.current;if(v)syncPreviewAudio(v);}};
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('blur',pause);
    window.addEventListener('focus',visibility);
    window.addEventListener('pagehide',pause);
    if(!sourcePreviewForeground())pause();
    return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('blur',pause);window.removeEventListener('focus',visibility);window.removeEventListener('pagehide',pause);};
  },[sourcePreview,pauseSourcePreview,syncPreviewAudio,preview]);

  const togglePreviewPlayback=useCallback(()=>{
    const video=videoRef.current;
    if(!video)return;
    if(!video.paused){video.pause();return;}
    if(sourcePreview&&!sourcePreviewForeground()){pauseSourcePreview(video);return;}
    void video.play().catch(()=>setPlaying(false));
  },[sourcePreview,pauseSourcePreview]);

  function startDraftPlayback(video:HTMLVideoElement){
    if(videoRef.current!==video)return;
    if(sourcePreview&&!sourcePreviewForeground()){pauseSourcePreview(video);return;}
    if(sourceClockReady&&clip&&segments.length){const abs=clip.start+video.currentTime;const i=playbackPart(segments,abs,playSegmentRef.current??selectedSegment);const part=segments[i]!;playSegmentRef.current=i;if(abs<part.start||abs>=part.end-.001){video.muted=true;video.currentTime=part.start-clip.start;}}
    else playSegmentRef.current=null;
    syncPreviewAudio(video);setPlaying(true);
  }
  function finishDraftPlayback(video:HTMLVideoElement){
    if(videoRef.current!==video)return;
    if(sourcePreview&&!sourcePreviewForeground()){pauseSourcePreview(video);return;}
    if(sourceClockReady&&clip&&playSegmentRef.current!==null){const next=nextPlaybackPart(segments,playSegmentRef.current,clip.start+video.currentTime+.02);if(next&&!next.stop){playSegmentRef.current=next.index;video.muted=true;video.currentTime=next.sourceTime-clip.start;syncPreviewAudio(video);void video.play().catch(()=>setPlaying(false));return;}}
    playSegmentRef.current=null;setPlaying(false);
  }

  // One shared guard for fast visible rAF ticks and native media events.
  // Updating the segment ref before seeking means an overlapping event cannot
  // advance the same segment twice. While seeking, hold audio muted.
  const advanceDraftPreview=useCallback((video:HTMLVideoElement)=>{
    if(videoRef.current!==video)return;
    const action=planDraftPreviewTick(segments,playSegmentRef.current,(clip?.start??0)+video.currentTime,{
      sourcePreview,sourceClockReady,visible:sourcePreviewForeground(),paused:video.paused,seeking:video.seeking,
    });
    if(action.kind==='pause'){pauseSourcePreview(video);return;}
    if(action.kind==='wait-seek'){video.muted=true;return;}
    if(clip&&action.kind==='stop'){
      playSegmentRef.current=null;video.muted=true;video.pause();video.currentTime=Math.max(0,action.sourceTime-clip.start);
    }else if(clip&&action.kind==='advance'){
      playSegmentRef.current=action.index;
      const target=action.sourceTime-clip.start;
      if(Math.abs(video.currentTime-target)>.025){video.muted=true;video.currentTime=target;}
    }
    syncPreviewAudio(video);setCurrent(video.currentTime);
  },[segments,clip,sourcePreview,sourceClockReady,pauseSourcePreview,syncPreviewAudio]);
  useEffect(()=>{
    if(!playing)return;let raf=0;
    const tick=()=>{const video=videoRef.current;if(video)advanceDraftPreview(video);raf=window.requestAnimationFrame(tick);};
    raf=window.requestAnimationFrame(tick);return()=>window.cancelAnimationFrame(raf);
  },[playing,advanceDraftPreview]);
  const seekSource = useCallback((sourceTime: number) => {
    if (!clip) return;
    const next = Math.max(0, Math.min(clip.end-clip.start,sourceTime - clip.start));
    desiredSourceSeek.current=next;playSegmentRef.current=null;
    if (sourcePreview && videoRef.current && videoRef.current.readyState >= 1) {
      videoRef.current.pause();
      videoRef.current.currentTime = Math.min(videoRef.current.duration || next, next);
      setCurrent(videoRef.current.currentTime);
    } else {
      videoRef.current?.pause();
      pendingSourceSeek.current = next;
      setDuration(0);
      setPreview(cleanCaptionUrl || sourceUrl);
    }
  }, [clip, sourcePreview, sourceUrl, cleanCaptionUrl]);

  async function showCleanCaptionPreview(sourceTime?: number) {
    if (!clip || !manualCaptionsSupported || renderLock.current || captionPreviewAbort.current) return;
    if (cleanCaptionPreview) {
      setLiveCaptionPreview(addsCaptions);
      return;
    }
    const key = editKey;
    const controller = new AbortController();
    captionPreviewAbort.current = controller;
    setCaptionPreviewBusy(true);
    const sourcePosition = sourceTime!==undefined?Math.max(0,Math.min(clip.end-clip.start,sourceTime-clip.start)):sourceClockReady ? current : Math.max(0, (captionCues?.[0]?.start ?? clip.start) - clip.start);
    desiredSourceSeek.current=sourcePosition;
    try {
      const expected = `/projects/${projectId}/clips/${clipIndex}/caption-preview`;
      const result = cleanCaptionUrl ? { download: cleanCaptionUrl } : await api.prepareCaptionPreview(projectId, clipIndex, controller.signal);
      if (controller.signal.aborted || activeEdit.current !== key || renderLock.current) return;
      if (result.download !== expected) throw new Error('Unexpected preview response');
      videoRef.current?.pause();
      pendingSourceSeek.current = desiredSourceSeek.current ?? sourcePosition;
      setDuration(0);
      setCleanCaptionUrl(expected);
      setPreview(expected);
      setLiveCaptionPreview(addsCaptions);
      setStatus('Showing source footage without previous CLIPEX overlays. Save & Render for the final video.');
    } catch {
      if (!controller.signal.aborted && activeEdit.current === key) {
        setStatus('Clean preview unavailable. You can still edit captions and Save & Render.');
        onNotify?.('Clean preview unavailable. Caption edits are still in your draft.', 'info');
      }
    } finally {
      if (captionPreviewAbort.current === controller) {
        captionPreviewAbort.current = null;
        setCaptionPreviewBusy(false);
      }
    }
  }

  const returnToSource=(sourceTime:number)=>{
    if(cleanCaptionPreview&&sourceClockReady){seekSource(sourceTime);return;}
    if(manualCaptionsSupported){void showCleanCaptionPreview(sourceTime);return;}
    seekSource(sourceTime);
  };
  useEffect(()=>{
    if(!clip||rendering||!sourcePreview||cleanCaptionPreview||sourceClockReady||duration<=0||!manualCaptionsSupported||rawSourceAttempted.current)return;
    rawSourceAttempted.current=true;void showCleanCaptionPreview(clip.start+(desiredSourceSeek.current??0));
  },[clip,rendering,sourcePreview,cleanCaptionPreview,sourceClockReady,duration,manualCaptionsSupported]);

  function cancelCaptionPreview() {
    captionPreviewAbort.current?.abort();
    captionPreviewAbort.current = null;
    setCaptionPreviewBusy(false);
    setStatus('Caption preview request cancelled. Your draft is unchanged.');
  }

  function applyCaptionStyle(patch: Partial<Brand>) {
    if (!addsCaptions || rendering) return;
    pushHistory();
    captionDraftTouched.current = true;
    setBrand((previous) => ({ ...previous, ...patch }));
    setStatus('Caption style selected. Save & Render to update the video.');
    // Auto-preview only confirmed clean source footage, never a finished MP4 or embedded source text.
    if (captionSourceEvidence === false && manualCaptionsSupported) void showCleanCaptionPreview();
  }

  function changeCaptionCues(next: CaptionSegmentItem[] | null) {
    captionDraftTouched.current = true;
    setCaptionCues(next);
    setEditWord(null);
    if (next === null) {
      captionPreviewAbort.current?.abort();
      captionPreviewAbort.current = null;
      setCaptionPreviewBusy(false);
    }
    setStatus(!addsCaptions ? 'Transcript changed. Save & Render to update the subtitle files; original video text stays unchanged.' : next === null ? 'Auto captions restored. Save & Render to apply.' : 'Manual subtitles changed. Save & Render to apply.');
  }

  const selectSegment = (index: number) => {if(rendering||!segments[index])return;setSelectedTrack('video');setSelectedSegment(index);seekSource(segments[index]!.start);};
  const selectTimelinePart=(track:TrackKind,index:number,time:number)=>{if(rendering)return;setSelectedTrack(track);if(track==='video')setSelectedSegment(index);else setSelectedAudioRegion(index);seekSource(time);};
  const applyTimelineChange = useCallback((next: TimelineChange, message: string, seek = false) => {
    if(mediaDraft){setStatus('Trim, split or reorder picture in the output media sequence.');return;}
    videoRef.current?.pause();playSegmentRef.current=null;pushHistory();setSegments(next.segments);setSelectedTrack('video');setSelectedSegment(next.selected);setStatus(message+' · Save & Render for final video.');if(seek)seekSource(next.segments[next.selected]!.start);
  }, [pushHistory,seekSource,mediaDraft]);
  const applyAudioChange=useCallback((regions:Segment[],selected:number,message:string)=>{if(!clip||!audioRegionsEditable||renderLock.current)return;videoRef.current?.pause();playSegmentRef.current=null;pushHistory();setSelectedTrack('audio');setSelectedAudioRegion(selected);setAudio(a=>withAudioRegions(a,regions,clip.start,clip.end));setStatus(message+' · Save & Render for final video.');},[clip,audioRegionsEditable,pushHistory]);
  const previewDraftAt=(time:number)=>{if(sourceClockReady){const v=videoRef.current;if(v&&clip){v.pause();v.currentTime=Math.max(0,Math.min(v.duration,time-clip.start));setCurrent(v.currentTime);syncPreviewAudio(v);}}};
  const commitTrackTrim=(track:TrackKind,index:number,edge:TrimEdge,time:number)=>{
    if(!clip||rendering||renderLock.current)return;
    if(track==='video'){if(mediaDraft){setStatus('Trim picture in the output sequence.');return;}const next=trimVideoEdge(segments,index,edge,time,clip.start,clip.end);if(!next)return;applyTimelineChange(next,'Trimmed video '+edge);seekSource(next.segments[index]![edge]);if(!cleanCaptionPreview&&manualCaptionsSupported)void showCleanCaptionPreview(next.segments[index]![edge]);}
    else if(audioRegionsEditable){const next=trimAudioEdge(audioRegions,index,edge,time,clip.start,clip.end);if(!next)return;applyAudioChange(next,index,'Trimmed original voice '+edge);seekSource(next[index]![edge]);if(!cleanCaptionPreview&&manualCaptionsSupported)void showCleanCaptionPreview(next[index]![edge]);}
  };
  const splitAtPlayhead = useCallback(() => {
    if(renderLock.current||!clip||!sourceClockReady||!videoRef.current||!Number.isFinite(videoRef.current.duration)||Math.abs(videoRef.current.duration-(clip.end-clip.start))>.3){setStatus('Return to the original source to split at the playhead.');return;}
    const playhead=clip.start+(videoRef.current?.currentTime??current);
    if(selectedTrack==='audio'){if(!audioRegionsEditable){setStatus('Disable automatic pause/filler cuts or update the engine to split original voice.');return;}const next=splitAudioRegion(audioRegions,playhead,selectedAudioRegion);if(!next){setStatus('Move the playhead at least 0.1s inside a voice region to split.');return;}applyAudioChange(next.regions,next.selected,'Split voice region');return;}
    const next=splitSource(segments,playhead,selectedSegment);if(!next){setStatus('Move the source playhead at least 0.50s inside a video segment to split.');onNotify?.('A video split needs at least 0.5s on both sides.','info');return;}applyTimelineChange(next,`Split into ${next.segments.length} video segments`);
  },[clip,current,segments,selectedSegment,sourceClockReady,applyTimelineChange,onNotify,selectedTrack,audioRegionsEditable,audioRegions,selectedAudioRegion,applyAudioChange]);
  const trimAtPlayhead=(edge:TrimEdge)=>{
    if(!clip||!sourceClockReady||rendering||!videoRef.current)return;const time=clip.start+videoRef.current.currentTime;
    if(selectedTrack==='audio'){if(!selectedAudio||time<=selectedAudio.start||time>=selectedAudio.end){setStatus('Choose a playhead inside the selected voice region.');return;}commitTrackTrim('audio',selectedAudioRegion,edge,time);}
    else{const next=trimSource(segments,selectedSegment,edge,time);if(!next){setStatus('Choose a playhead inside the selected video segment, keeping at least 0.5s.');return;}applyTimelineChange(next,`Trimmed video segment ${selectedSegment+1} ${edge}`);}
  };
  const changeSegmentBound = (edge:TrimEdge,value:string) => {
    if(!clip||rendering||mediaDraft||!value.trim()||!segments[selectedSegment])return false;const existing=segments[selectedSegment]!;const part={...existing,[edge]:clip.start+Number(value)};if(existing[edge]===part[edge])return true;
    const next=setSegmentBounds(segments,selectedSegment,part,clip.start,clip.end);if(!next){setStatus('Choose valid times within the original clip, at least 0.5s apart (120s sequence maximum).');return false;}applyTimelineChange(next,`Updated video segment ${selectedSegment+1} ${edge}`);return true;
  };
  const setTextLayers = (layers: TextOverlay[]) => {
    if (renderLock.current) return;
    pushHistory();
    setBrand((prev) => ({ ...prev, text_overlays: layers }));
  };
  const addTextLayer = () => {
    if (!clip || (brand.text_overlays?.length ?? 0) >= 12) return;
    const start = sourceClockReady ? Math.min(clip.end - 0.5, clip.start + current) : clip.start;
    setTextLayers([...(brand.text_overlays ?? []), { start: Math.max(clip.start, start), end: Math.min(clip.end, start + 3), text: 'New text', position: 'middle', color: '#ffffff', font_size: 52 }]);
  };
  const patchTextLayer = (index: number, patch: Partial<TextOverlay>, history = true) => {
    if (renderLock.current) return;
    const layers = brand.text_overlays ?? [];
    const next = layers.map((layer, i) => i === index ? { ...layer, ...patch } : layer);
    if (history) setTextLayers(next);
    else setBrand((prev) => ({ ...prev, text_overlays: next }));
  };
  const moveSelected = (offset: -1 | 1) => {
    if (rendering) return;
    const next = moveSegment(segments, selectedSegment, offset);
    if (next) applyTimelineChange(next, 'Reordered segment in output sequence', true);
  };
  const deleteSelected = () => {
    if(rendering)return;
    if(selectedTrack==='audio'){const next=deleteAudioRegion(audioRegions,selectedAudioRegion);if(next)applyAudioChange(next.regions,next.selected,'Removed selected voice region');return;}
    const next=deleteSegment(segments,selectedSegment);if(next)applyTimelineChange(next,'Deleted selected video segment',true);
  };
  const resetSourceAudio=()=>{if(rendering||!clip)return;pushHistory();setAudio(a=>({...a,source_regions:null,source_start:null,source_end:null,source_gain_db:0,source_fade_in_s:0,source_fade_out_s:0}));setSelectedAudioRegion(0);setStatus('Original voice track restored.');};

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();if(event.shiftKey)redo();else undo();return;}
      if (event.code === 'Space') {
        event.preventDefault();
        togglePreviewPlayback();
      } else if (event.key === 's' || event.key === 'S') {
        if (!event.metaKey && !event.ctrlKey) {
          event.preventDefault();
          splitAtPlayhead();
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 2);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (videoRef.current) videoRef.current.currentTime = Math.min(duration || 9999, videoRef.current.currentTime + 2);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [duration, splitAtPlayhead,undo,redo,togglePreviewPlayback]);

  const activeWordIdx = useMemo(() => {
    if (!sourcePreview) return -1;
    const abs = (clip?.start ?? 0) + current;
    return words.findIndex((w) => abs >= w.start && abs <= w.end);
  }, [words, clip, current, sourcePreview]);

  const activeWord = activeWordIdx >= 0 ? words[activeWordIdx] : undefined;

  const captionWindow = useMemo(() => {
    if (captionCues !== null || !words.length || !sourcePreview) return { slice: [] as string[], activePos: 0 };
    const abs = (clip?.start ?? 0) + current;
    let center = activeWordIdx;
    if (center < 0) {
      let lastIdx = -1;
      for (let i = 0; i < words.length; i += 1) {
        const w = words[i];
        if (w && w.start <= abs) lastIdx = i;
        else break;
      }
      const lastWord = lastIdx >= 0 ? words[lastIdx] : undefined;
      if (!lastWord || abs - lastWord.end > 1.5) {
        return { slice: [] as string[], activePos: 0 };
      }
      center = lastIdx;
    }
    const start = Math.max(0, center - 1);
    const slice = words.slice(start, start + 4).map((w) => w.text);
    return { slice, activePos: Math.max(0, center - start) };
  }, [words, activeWordIdx, clip, current, sourcePreview, captionCues]);
  const manualActiveCue = captionCues !== null && cleanCaptionPreview && sourceClockReady && clip
    ? activeCaption(captionCues, clip.start + current) : undefined;

  const buildEditRequest = (targetRes: ExportResolution) => {
    if (!clip || captionError || mediaRenderError) return null;
    const {source_regions,...legacyAudio}=audio;
    const body: Record<string, unknown> = {
      ratio,
      resolution: targetRes,
      brand,
      reframe,
      audio:audioRegionsSupported?{...legacyAudio,source_regions:source_regions??null}:legacyAudio,
      transition,
      use_intro: useIntro,
      use_outro: useOutro,
      broll_asset: brollOn && !(selectedBroll && brollAssets.some((a) => a.id === selectedBroll)) ? (kit?.assets.broll || 'broll') : '',
      broll_start: brollStart,
      broll_end: brollEnd,
      broll_ranges: brollOn && selectedBroll && brollAssets.some((a) => a.id === selectedBroll) ? [{ asset_id: selectedBroll, start: brollStart, end: brollEnd }] : [],
      ...(captionPolicySupported ? { caption_mode: captionMode } : {}),
      ...(wordEdits ? { words: wordEdits } : {}),
      ...(captionCues !== null ? { caption_cues: canonicalCaptionCues(captionCues) } : {}),
    };
    const timeline = !!mediaDraft || segments.length > 1;
    if (mediaDraft) {body.segments=mediaDraft.segments;body.audio_tracks=mediaDraft.audio_tracks;}
    else if (timeline) body.segments = segments;
    else {
      body.start = segments[0]?.start ?? clip.start;
      body.end = segments[0]?.end ?? clip.end;
    }
    return { body, timeline, fingerprint: editFingerprint(projectId, clipIndex, { body, assetEpoch }) };
  };
  const draftRequest = buildEditRequest(resolution);
  const renderedCurrent = !!lastRendered && lastRendered.fingerprint === draftRequest?.fingerprint;
  const timelineDraftActive=!!clip&&(!!mediaDraft||segments.length!==1||segments[0]?.start!==clip.start||segments[0]?.end!==clip.end||manualAudioEdits||audio.mute||audio.remove_silence||audio.remove_fillers||audio.denoise||audio.loudnorm||audio.music);
  // Compare the pre-interaction draft and last render, so picture/brand/audio
  // property edits cannot silently publish the old rendition.
  const propertiesChanged=interactionBaseline.current!==null&&interactionBaseline.current!==draftRequest?.fingerprint;
  const pendingEditRender=!renderedCurrent&&(timelineDraftActive||captionCues!==null||captionDraftTouched.current||wordEdits!==null||propertiesChanged||!!lastRendered);
  function captureFirstInteraction(){kitDefaultsAllowed.current=false;if(interactionBaseline.current===null&&draftRequest)interactionBaseline.current=draftRequest.fingerprint;}

  async function saveRevision(
    overrideRes?: ExportResolution,
  ): Promise<{ download: string; revision: string; resolution: ExportResolution } | null> {
    if (!clip) return null;
    if (captionError || mediaRenderError) {
      const message=captionError||mediaRenderError||'Draft is invalid.';setStatus(message);
      onNotify?.(message, 'error');return null;
    }
    const targetRes = overrideRes ?? resolution;
    const gate = isResolutionLocked(targetRes, account ?? null);
    if (gate.locked && gate.requiredPlan) {
      if (isFreeMode(account)) { setStatus('This export resolution is unavailable on the current engine.'); return null; }
      setUpgradePrompt({ resolution: targetRes, requiredPlan: gate.requiredPlan });
      return null;
    }
    if (!isHexColor(brand.accent) || !isHexColor(brand.highlight)) {
      setStatus('Colors must be 6-digit hex values');
      onNotify?.('Colors must be valid 6-digit hex values.', 'error');
      return null;
    }
    const request = buildEditRequest(targetRes);
    if (!request || renderLock.current) return null;
    const { body, timeline, fingerprint } = request;
    const capturedKey = editKey;
    captionPreviewAbort.current?.abort();
    captionPreviewAbort.current = null;
    setCaptionPreviewBusy(false);
    renderLock.current = true;
    setRendering(true);
    setStatus(targetRes === '1440p' || targetRes === '4k' ? `Rendering ${targetRes === '4k' ? '4K UHD' : '1440p (2K)'}…` : 'Rendering revision…');
    try {
      const result = await api.saveEdit(projectId, clipIndex, body, timeline);
      if (activeEdit.current !== capturedKey) return null;
      pendingSourceSeek.current = null;
      setLastRendered({ fingerprint, url: result.download, revision: result.revision });
      setPreview(result.download);
      setLiveCaptionPreview(false);
      setResolution(targetRes);
      const refreshed = await api.getRevisions(projectId).catch(() => null);
      if (activeEdit.current !== capturedKey) return null;
      if (refreshed?.some((item) => item.revision === result.revision)) setRevisions(refreshed);
      else setRevisions((previous) => [{ revision: result.revision, download: result.download, spec: { ...body, index: clipIndex, ...(typeof result.source_has_captions === 'boolean' ? { source_has_captions: result.source_has_captions } : {}) } }, ...previous.filter((r) => r.revision !== result.revision)]);
      setStatus(`Saved revision ${shortId(result.revision)} (${targetRes === '4k' ? '4K' : targetRes})`);
      onNotify?.(`Revision ${shortId(result.revision)} rendered in ${targetRes === '4k' ? '4K UHD' : targetRes}.`, 'success');
      return { download: result.download, revision: result.revision, resolution: targetRes };
    } catch (error) {
      if (error instanceof api.ApiError && error.code === 'upgrade_required' && !isFreeMode(account)) {
        const reqPlan = error.requiredPlan === 'starter' ? 'starter' : 'pro';
        setUpgradePrompt({ resolution: targetRes, requiredPlan: reqPlan, upgradeUrl: error.upgradeUrl });
        setStatus(`Upgrade to ${reqPlan === 'pro' ? 'Pro' : 'Starter'} for ${targetRes === '4k' ? '4K' : targetRes} export`);
        return null;
      }
      const msg = error instanceof Error ? error.message : 'Render failed';
      setStatus(msg);
      onNotify?.(msg, 'error');
      return null;
    } finally {
      renderLock.current = false;
      setRendering(false);
    }
  }

  async function handleExportMp4(targetRes: ExportResolution) {
    setExportOpen(false);
    const gate = isResolutionLocked(targetRes, account ?? null);
    if (gate.locked && gate.requiredPlan) {
      if (isFreeMode(account)) { setStatus('This export resolution is unavailable on the current engine.'); return; }
      setUpgradePrompt({ resolution: targetRes, requiredPlan: gate.requiredPlan });
      return;
    }
    const request = buildEditRequest(targetRes);
    if (!request) { if (captionError||mediaRenderError) onNotify?.(captionError||mediaRenderError||'Draft is invalid.', 'error'); return; }
    let dlUrl = lastRendered?.fingerprint === request.fingerprint ? lastRendered.url : '';
    if (!dlUrl) {
      const rendered = await saveRevision(targetRes);
      if (!rendered) return;
      dlUrl = rendered.download;
    }
    try {
      const blob = await api.downloadUrlAsBlob(dlUrl);
      const outcome = await shareOrSaveVideoBlob(
        blob,
        `clipper-${shortId(projectId)}-clip-${clipIndex}-${targetRes}.mp4`,
        `CLIPEX Clip #${clipIndex}`,
      );
      if (outcome !== 'cancelled') {
        onNotify?.(
          outcome === 'shared'
            ? `Ready to save Clip #${clipIndex} (${targetRes === '4k' ? '4K UHD' : targetRes}).`
            : `Exported Clip #${clipIndex} (${targetRes === '4k' ? '4K UHD' : targetRes}).`,
          'success',
        );
      }
    } catch (err) {
      if (err instanceof api.ApiError && err.code === 'upgrade_required' && !isFreeMode(account)) {
        setUpgradePrompt({
          resolution: targetRes,
          requiredPlan: err.requiredPlan === 'starter' ? 'starter' : 'pro',
          upgradeUrl: err.upgradeUrl,
        });
      } else {
        onNotify?.(err instanceof Error ? err.message : 'Export download failed.', 'error');
      }
    }
  }

  function setMediaSequence(next:MediaDraft,message:string) {
    if(!clip||!mediaSupported||renderLock.current)return;
    const err=validateMediaDraft(next,editorAssets,clip);if(err){setStatus(err);return;}
    videoRef.current?.pause();playSegmentRef.current=null;pushHistory();
    setMediaDraft(next);setMediaPlayhead(t=>Math.min(t,mediaTotal(next.segments)));setStatus(message+' · Save & Render for final video.');
  }
  function enableMediaSequence(){
    if(!mediaSupported||!clip||rendering||renderLock.current)return;
    if(mediaBlocked){setStatus(mediaBlocked);return;}
    if(!mediaDraft)setMediaSequence(initialMediaDraft(segments),'Output media sequence enabled');
    openMobilePanel('none');
  }
  function addEditorAsset(asset:EditorAsset){
    if(!mediaSupported||!clip||mediaBlocked||rendering||renderLock.current||!editorAssets.some(a=>a.id===asset.id))return;
    const next=addAssetToDraft(mediaDraft??initialMediaDraft(segments),asset,mediaPlayhead);
    if(!next){setMediaError(asset.kind==='video'?'No space for another video within the 120 second output or 20-clip limit.':'Move the output playhead earlier or free an audio track.');return}
    const err=validateMediaDraft(next,editorAssets,clip);if(err){setMediaError(err);return}
    setMediaError('');setMediaSequence(next,asset.kind==='video'?'Added video to output':'Added audio to output');openMobilePanel('none');
  }
  async function importEditorAsset(kind:EditorAssetKind){
    if(!mediaSupported||mediaBusy||rendering||renderLock.current)return;
    const scope=projectId;const file=await pickLocalFile(kind);
    if(!file||!activeEdit.current.startsWith(scope+':'))return;
    const limit=kind==='video'?200*1024*1024:60*1024*1024;
    if(file.size<1||file.size>limit){setMediaError('Choose a nonempty '+kind+' file within the upload limit.');return;}
    setMediaBusy(kind);setMediaError('');
    try{
      const asset=await api.uploadEditorAsset(scope,kind,file);
      if(!activeEdit.current.startsWith(scope+':'))return;
      setEditorAssets(prev=>[...prev.filter(a=>a.id!==asset.id),asset]);setMediaAssetsReady(true);
      setStatus('Media imported into this project. Add it to the output sequence.');onNotify?.('Media imported to the project bin.','success');
    }catch(error){if(activeEdit.current.startsWith(scope+':'))setMediaError(error instanceof Error?error.message:'Media import failed.');}
    finally{if(activeEdit.current.startsWith(scope+':'))setMediaBusy(null)}
  }
  async function openMediaPreview(){
    if(!mediaDraft||!clip||mediaRenderError||rendering)return;
    videoRef.current?.pause();playSegmentRef.current=null;
    const key=editKey;if(mediaDraft.segments.some(seg=>!seg.asset_id)&&!cleanCaptionUrl){await showCleanCaptionPreview(clip.start);}
    if(activeEdit.current===key&&!renderLock.current)setMediaPreviewOpen(true);
  }

  async function uploadAsset(kind: 'logo' | 'intro' | 'outro' | 'music' | 'broll') {
    const file = await pickLocalFile(kind === 'logo' ? 'logo' : kind === 'music' ? 'audio' : 'media');
    if (!file) return;
    try {
      const updated = await api.uploadBrandAsset(kind, file);
      setKit(updated);
      setAssetEpoch((v) => v + 1);
      if (kind === 'broll') {
        setSelectedBroll(updated.assets.broll || '');
        if (updated.assets.broll) setBrollOn(true);
        setBrollAssets(await api.listBrollAssets().catch(() => []));
      }
      onNotify?.(`Uploaded ${kind} asset.`, 'success');
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : 'Upload failed', 'error');
    }
  }

  function applyWord(everywhere: boolean) {
    if (!clip || !editWord) return;
    pushHistory();
    const next = (wordEdits ?? clip.words.map((word) => word.text)).slice();
    const original = clip.words[editWord.index]?.text;
    if (everywhere && original) {
      for (let i = 0; i < next.length; i += 1) {
        if (clip.words[i]?.text === original) next[i] = editWord.text;
      }
    } else {
      next[editWord.index] = editWord.text;
    }
    captionDraftTouched.current = true;
    setWordEdits(next);
    setEditWord(null);
  }

  async function exportCaptionFile(format: 'srt' | 'vtt') {
    setExportOpen(false);
    if (!manualCaptionsSupported) return;
    const revision = renderedCurrent ? lastRendered?.revision : (await saveRevision())?.revision;
    if (!revision) return;
    try {
      const blob = await api.downloadUrlAsBlob(api.revisionCaptionsUrl(projectId, revision, format));
      api.downloadBlob(blob, `clipper-${shortId(projectId)}-clip-${clipIndex}.${format}`);
    } catch {
      onNotify?.('Caption file could not be downloaded. Try Save & Render again.', 'error');
    }
  }

  async function exportAllClips() {
    setExportOpen(false);
    if (captionError) { onNotify?.(captionError, 'error'); return; }
    // The bundle uses latest saved revisions, so never export a stale caption draft.
    if (pendingEditRender && !(await saveRevision())) return;
    try {
      const blob = await api.exportZip(projectId, clips.map((_, i) => i + 1));
      api.downloadBlob(blob, `clipper-${shortId(projectId)}.zip`);
    } catch {
      onNotify?.('Clip bundle could not be downloaded.', 'error');
    }
  }

  async function runEnhanceSpeech() {
    setEnhancing(true);
    try {
      const res = await api.enhanceClipSpeech(projectId, clipIndex);
      setSpeechRes(res);
      onNotify?.('Standalone Enhance Speech complete.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Enhance speech failed', 'error');
    } finally {
      setEnhancing(false);
    }
  }

  if (bootLoading || bootError || !project || project.status !== 'complete' || !clip) {
    const message = bootLoading ? 'Opening your clip…' : bootError || status || 'The selected clip is not ready.';
    return (
      <section className="mx-auto mt-8 max-w-2xl rounded-2xl border border-white/10 bg-layer-1 p-6 space-y-4"
               aria-busy={bootLoading} aria-live="polite">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to clips
        </button>
        <div className="flex items-center gap-2 text-sm text-white">
          {bootLoading ? <Loader2 className="h-4 w-4 animate-spin text-violet-400" /> : null}
          <span>{message}</span>
        </div>
        {!bootLoading ? (
          <button type="button" onClick={() => setBootAttempt((value) => value + 1)}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500">
            Retry opening studio
          </button>
        ) : null}
      </section>
    );
  }

  const clipRevs = revisions.filter((r) => Number(r.spec?.index) === clipIndex);
  // The website can open a specific historical edit from its project media bin.
  // Never substitute the newest draft if that particular revision is unavailable.
  const requestedRevision = clipIndex === initialClipIndex ? restoreRevision : undefined;
  const savedRevision = requestedRevision
    ? clipRevs.find((rev) => rev.revision === requestedRevision)
    : clipRevs[0];
  const restoreSavedEdit=()=>{
    if(!clip||!savedRevision||rendering)return;
    const enhanced=hasEnhancedMedia(savedRevision.spec.editor_draft??savedRevision.spec);
    if(enhanced&&(!mediaSupported||!mediaAssetsReady)){setStatus('Load the project media bin on a compatible engine before restoring this sequence.');return;}
    const d=readSavedEditorDraft(savedRevision,clip,editorAssets);
    if(!d){setStatus('Saved edit could not be restored safely. The current draft is unchanged.');return;}
    if(d.audio.source_regions!=null&&!audioRegionsSupported){setStatus('Update the engine to restore saved voice regions.');return;}
    videoRef.current?.pause();pushHistory();kitDefaultsAllowed.current=false;captionDraftTouched.current=true;
    setSegments(d.segments);setMediaDraft(d.mediaDraft);setMediaPlayhead(0);setMediaPreviewOpen(false);setSelectedSegment(0);setSelectedAudioRegion(0);setSelectedTrack('video');setAudio(d.audio);setBrand(d.brand);setReframe(d.reframe);setRatio(d.ratio);setLayout(d.reframe.mode==='split'?'Split':d.reframe.mode==='fit'?'Fit':'Fill');setTrackOn(d.reframe.mode==='auto');setTransition(d.transition);setCaptionMode(d.captionMode);setCaptionCues(d.captionCues);setWordEdits(d.wordEdits);setUseIntro(d.useIntro);setUseOutro(d.useOutro);setBrollOn(d.brollOn);setBrollStart(d.brollStart);setBrollEnd(d.brollEnd);setSelectedBroll(d.selectedBroll);setResolution(d.resolution);setLastRendered(null);seekSource(d.segments[0]!.start);
    setStatus(d.legacy?'Restored available source bounds and settings from the older revision. Undo returns to your previous draft.':'Saved edit restored. Undo returns to your previous draft.');
  };
  const styleNote = addsCaptions
    ? <p className="text-[11px] leading-relaxed text-zinc-400">Choose a style, then Save &amp; Render to update the video.</p>
    : <div className="rounded-lg border border-white/10 p-2 text-[11px] leading-relaxed text-zinc-300">Styles apply only to new CLIPEX subtitles, not text in the original footage.
        <button type="button" onClick={() => openLeftTool('transcript')} className="ml-1 text-sky-300 underline">Choose subtitle layer</button>
      </div>;
  const aspectCss = ratio.replace(':', ' / ');

  return (
    <div className="pro-editor" data-mobile-panel={mobilePanel} data-media-mode={!!mediaDraft}
         onPointerDownCapture={captureFirstInteraction}
         onKeyDownCapture={captureFirstInteraction}>
      {/* TOP STUDIO BAR */}
      <header className="pro-editor-header flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 min-h-[48px] border border-white/[0.07] bg-layer-1 p-2">
        <div className="flex shrink-0 min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clips</span>
          </button>

          <select
            value={clipIndex}
            disabled={rendering}
            onChange={(e) => setClipIndex(Number(e.target.value))}
            className="max-w-[155px] xl:max-w-[210px] truncate rounded-xl border border-white/10 bg-black/70 px-2 py-1.5 text-xs font-medium text-white outline-none focus:border-violet-500/60"
          >
            {clips.map((item, idx) => (
              <option key={idx + 1} value={idx + 1}>
                #{idx + 1} · Score {item.score ?? '—'} — {clipHookTitle(item).slice(0, 32)}
              </option>
            ))}
          </select>

          <select
            value={preview}
            disabled={rendering}
            onChange={(e) => {
              const nextUrl = e.target.value;
              captionPreviewAbort.current?.abort();
              captionPreviewAbort.current = null;
              setCaptionPreviewBusy(false);
              pendingSourceSeek.current = null;
              setDuration(0);
              setPreview(nextUrl);
              setStatus(nextUrl === sourceUrl ? 'Original source preview' : 'Viewing revision only; Export uses the current edit draft.');
            }}
            className="hidden xl:block rounded-xl border border-white/10 bg-black/70 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 outline-none"
            title="Revision history"
          >
            <option value={`/projects/${projectId}/clips/${clipIndex}/download`}>Original</option>
            {!!cleanCaptionUrl && <option value={cleanCaptionUrl}>Source footage</option>}
            {clipRevs.map((rev) => (
              <option key={rev.revision} value={rev.download}>
                Rev {shortId(rev.revision)}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 pl-1">
            <button
              type="button"
              disabled={!past.length}
              onClick={undo}
              title="Undo"
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!future.length}
              onClick={redo}
              title="Redo"
              className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center: clip title */}
        <div className="hidden lg:flex min-w-0 flex-1 items-center justify-center gap-2 px-3 text-[11px]">
          <span className="truncate font-medium text-zinc-200">{clip ? clipHookTitle(clip) : 'Untitled clip'}</span>
          {clip?.scoring_mode !== 'creative_photo_video' && clip?.score != null ? <span className="shrink-0 rounded-full bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] text-orange-200">Score {clip.score}</span> : null}
        </div>

        {/* Right Export & Save */}
        <div className="flex items-center gap-1.5">
          <select
            value={resolution}
            onChange={(e) => {
              userPickedResRef.current = true;
              setResolution(e.target.value as ExportResolution);
            }}
            className="hidden sm:block rounded-xl border border-white/10 bg-black/60 px-2 py-1.5 font-mono text-[11px] text-zinc-200 outline-none"
            aria-label="Export resolution"
          >
            <option value="720p">720p</option>
            <option value="1080p">{isResolutionLocked('1080p', account ?? null).locked ? (isFreeMode(account) ? '1080p · unavailable' : '1080p · Starter') : '1080p'}</option>
            <option value="1440p">{isResolutionLocked('1440p', account ?? null).locked ? (isFreeMode(account) ? '1440p · unavailable' : '1440p · Pro') : '1440p (2K)'}</option>
            <option value="4k">{isResolutionLocked('4k', account ?? null).locked ? (isFreeMode(account) ? '4K · unavailable' : '4K · Pro') : '4K UHD'}</option>
          </select>

          <button
            type="button"
              onClick={() => {
                if (pendingEditRender) { setStatus('Save & Render current video, voice and caption edits before publishing.');onNotify?.('Save & Render your edits before publishing.', 'info'); return; }
                setPublishMode('immediate');
                setPublishOpen(true);
              }}
            className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200"
          >
            <Send className="h-3.5 w-3.5" /> Publish
          </button>

          <button
            type="button"
              onClick={() => {
                if (pendingEditRender) { setStatus('Save & Render current video, voice and caption edits before scheduling.');onNotify?.('Save & Render your edits before scheduling.', 'info'); return; }
                if (renderedCurrent) {
                  setPublishMode('scheduled');
                  setPublishOpen(true);
                  return;
                }
                setScheduleOpen(true);
              }}
            className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-white/12 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Schedule
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-100 hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5" /> Export <ChevronDown className="h-3 w-3" />
            </button>
            {exportOpen ? (
              <div
                className="studio-menu absolute right-0 top-10 z-40 w-52 origin-[calc(100%-45px)_0] rounded-[20px] border border-white/12 bg-layer-2 p-2 shadow-2xl text-xs"
                onMouseLeave={() => setExportOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => void handleExportMp4(resolution)}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>Download MP4</span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {RESOLUTION_OPTIONS.find((o) => o.id === resolution)?.shortLabel || resolution}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportMp4('1440p')}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>Download 1440p (2K)</span>
                  {isResolutionLocked('1440p', account ?? null).locked ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-orange-400/35 bg-orange-400/10 px-1.5 py-0.5 font-mono text-[9px] text-orange-300">
                      <Lock className="h-2.5 w-2.5" /> {isFreeMode(account) ? 'Unavailable' : 'Pro'}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-orange-300">QHD</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportMp4('4k')}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>Download 4K Ultra HD</span>
                  {isResolutionLocked('4k', account ?? null).locked ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-orange-400/35 bg-orange-400/10 px-1.5 py-0.5 font-mono text-[9px] text-orange-300">
                      <Lock className="h-2.5 w-2.5" /> {isFreeMode(account) ? 'Unavailable' : 'Pro'}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-orange-300">UHD</span>
                  )}
                </button>
                <div className="my-1 border-t border-white/[0.07]" />
                <button
                  type="button"
                  disabled={!!mediaDraft||rendering}
                  title={mediaDraft?'XML export does not support the mixed-media sequence; render MP4 instead.':undefined}
                  onClick={() => {
                    if(mediaDraft)return;setExportOpen(false);
                    void api
                      .exportXml(projectId, clipIndex, { segments, ratio, fps: 30 })
                      .then((blob) => api.downloadBlob(blob, `clipper-${shortId(projectId)}-clip-${clipIndex}.xml`));
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>{mediaDraft?'XML unavailable for mixed media':'Premiere / Resolve XML'}</span>
                  <span className="font-mono text-[10px] text-zinc-500">FCPXML</span>
                </button>
                {manualCaptionsSupported ? (['srt', 'vtt'] as const).map((format) => (
                  <button key={format} type="button" disabled={rendering || !!captionError} onClick={() => void exportCaptionFile(format)} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07] disabled:opacity-40">
                    <span>Edited captions ({format.toUpperCase()})</span><span className="font-mono text-[10px] text-zinc-500">.{format}</span>
                  </button>
                )) : <>
                <a
                  href={api.captionsSrtUrl(projectId, clipIndex)}
                  download
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>Original captions (SRT)</span>
                  <span className="font-mono text-[10px] text-zinc-500">.srt</span>
                </a>
                <a
                  href={api.captionsVttUrl(projectId, clipIndex)}
                  download
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>Original captions (VTT)</span>
                  <span className="font-mono text-[10px] text-zinc-500">.vtt</span>
                </a></>}
                <div className="my-1 border-t border-white/[0.07]" />
                <button
                  type="button"
                  disabled={rendering || !!captionError}
                  onClick={() => void exportAllClips()}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-zinc-100 hover:bg-white/[0.07]"
                >
                  <span>All Clips Bundle</span>
                  <span className="font-mono text-[10px] text-orange-300">.zip</span>
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            disabled={rendering}
            onClick={() => void saveRevision()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md hover:opacity-95 disabled:opacity-60"
          >
            {rendering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>{rendering ? 'Rendering…' : 'Save & Render'}</span>
          </button>
        </div>
      </header>

      {/* MAIN 3-PANE WORKSPACE (CapCut-style) */}
      <div className="pro-editor-workspace">
        {/* LEFT PANE: Media & Content (CapCut top-left panel) */}
        <aside ref={toolPaneRef} className="pro-pane pro-tools flex min-h-0 flex-col overflow-hidden border border-white/[0.07] bg-layer-1" aria-label="Editing tools">
          <div className="pro-panel-heading"><span>EDITING TOOLS</span><small>Media &amp; text</small></div>
          <div className="flex gap-0.5 border-b border-white/[0.07] p-1">
            {LEFT_TABS.filter(item=>item.id!=='media'||mediaSupported||!!mediaDraft).map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => openLeftTool(item.id)} aria-pressed={leftTab===item.id}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors ${
                  leftTab === item.id ? 'bg-white/[0.08] text-white shadow-[inset_0_-2px_0_var(--color-orange-400)]' : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                <item.icon className={`h-4 w-4 ${leftTab === item.id ? 'text-sky-300' : ''}`} />
                <span className="truncate">{item.short}</span>
              </button>
            ))}
          </div>
          {leftTab === 'media' && (mediaSupported||mediaDraft) ? <div className="flex-1 min-h-0 overflow-y-auto p-3"><EditorMediaBin assets={editorAssets} loading={mediaLoading} busy={mediaBusy} error={mediaError} blocked={!mediaSupported?'Update the engine to edit imported media.':mediaBlocked} active={!!mediaDraft} onUpload={kind=>void importEditorAsset(kind)} onAdd={addEditorAsset} onEnable={enableMediaSequence} onReload={()=>setMediaReload(n=>n+1)}/></div> : null}
          {leftTab === 'transcript' ? (
            <div className="flex flex-1 min-h-0 flex-col p-3 gap-2">
              {clip && captionPolicySupported && <CaptionLayerControl mode={captionMode} sourceHasCaptions={captionSourceEvidence} disabled={rendering}
                onChange={(next) => {
                  pushHistory();
                  captionDraftTouched.current = true;
                  setCaptionMode(next);
                  setLiveCaptionPreview(false);
                  setStatus('Subtitle layer changed. Save & Render to update the video.');
                }} />}
              {clip && <ManualCaptionEditor keepSourceText={!addsCaptions} key={editKey} supported={manualCaptionsSupported} clip={clip} words={words} cues={captionCues} savedCues={savedCaptionCues} validation={captionError} busy={rendering} sourceTime={sourceClockReady ? clip.start + current : null} cleanPreview={cleanCaptionPreview && sourceClockReady} previewBusy={captionPreviewBusy} onChange={changeCaptionCues} onHistory={pushHistory} onSeek={seekSource} onCleanPreview={() => void showCleanCaptionPreview()} onCancelPreview={cancelCaptionPreview} onTranslate={caps?.features?.caption_translation === true ? (language, segs) => api.translateClipCaptions(projectId, clipIndex, language, segs).then((result) => result.segments) : undefined} />}
              {captionCues === null && <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  value={transcriptFilter}
                  onChange={(e) => setTranscriptFilter(e.target.value)}
                  placeholder="Find word in script…"
                  className="w-full rounded-xl border border-white/10 bg-black/55 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                />
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  disabled={manualAudioEdits&&!audio.remove_silence} onClick={() => { pushHistory(); setAudio((a) => ({ ...a, remove_silence: !a.remove_silence })); }}
                  className={`rounded-lg border px-2 py-1 ${
                    audio.remove_silence
                      ? 'border-orange-400/45 bg-orange-400/15 text-orange-200'
                      : 'border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Cut pauses
                </button>
                <button
                  type="button"
                  disabled={manualAudioEdits&&!audio.remove_fillers} onClick={() => { pushHistory(); setAudio((a) => ({ ...a, remove_fillers: !a.remove_fillers })); }}
                  className={`rounded-lg border px-2 py-1 ${
                    audio.remove_fillers
                      ? 'border-orange-400/45 bg-orange-400/15 text-orange-200'
                      : 'border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  Cut fillers
                </button>
                {wordEdits ? (
                  <button
                    type="button"
                    onClick={() => {
                      pushHistory();
                      captionDraftTouched.current = true;
                      setWordEdits(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-zinc-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset
                  </button>
                ) : null}
              </div>

              <div className="flex-1 overflow-y-auto rounded-xl border border-white/[0.05] bg-black/35 p-3">
                <div className="flex flex-wrap gap-1">
                  {words.map((word, index) => {
                    const match =
                      transcriptFilter.trim() &&
                      word.text.toLowerCase().includes(transcriptFilter.trim().toLowerCase());
                    const keyword = word.text.replace(/[^A-Za-z]/g, '').length >= 5 && !STOP.has(word.text.toLowerCase());
                    const active = activeWord?.start === word.start && index === activeWordIdx;
                    const showSpeaker = index === 0 ? word.speaker : word.speaker && word.speaker !== words[index - 1]?.speaker;
                    return (
                      <span key={`${word.start}-${index}`} className="inline-flex items-center gap-1">
                        {showSpeaker ? (
                          <span className="mr-1 rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[9px] uppercase text-violet-200">
                            {word.speaker}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => {
                            if (videoRef.current && clip) {
                              videoRef.current.currentTime = Math.max(0, word.start - clip.start);
                            }
                          }}
                          onDoubleClick={() => setEditWord({ index, text: word.text })}
                          className={`rounded-md px-1.5 py-0.5 text-[13px] transition-colors ${
                            active
                              ? 'bg-orange-400 text-black font-semibold'
                              : match
                                ? 'bg-violet-500/40 text-white'
                                : keyword
                                  ? 'text-orange-200 hover:bg-white/10'
                                  : 'text-zinc-200 hover:bg-white/10'
                          }`}
                        >
                          {word.text}
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>

              {editWord ? (
                <div className="rounded-xl border border-violet-500/35 bg-[#181622] p-3 space-y-2">
                  <input
                    className="w-full rounded-lg border border-white/10 bg-black px-2.5 py-1.5 text-xs text-white outline-none"
                    value={editWord.text}
                    onChange={(e) => setEditWord({ ...editWord, text: e.target.value })}
                    autoFocus
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="rounded-lg bg-violet-500 px-2.5 py-1 text-[11px] font-semibold text-white"
                      onClick={() => applyWord(false)}
                    >
                      Correct
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200"
                      onClick={() => applyWord(true)}
                    >
                      Everywhere
                    </button>
                    <button
                      type="button"
                      className="ml-auto text-[11px] text-zinc-400 hover:text-white"
                      onClick={() => setEditWord(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500">Click to seek · Double-click a word to fix captions.</p>
              )}
              </>}
            </div>
          ) : null}
          {leftTab === 'captions' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
                            {styleNote}
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-semibold text-white">Templates</p>
                                {kit ? (
                                  <button disabled={!addsCaptions || rendering}
                                    type="button"
                                    onClick={() => {
                                      applyCaptionStyle({
                                        style: kit.caption_style,
                                        accent: kit.accent,
                                        highlight: kit.highlight,
                                        font_size: kit.font_size,
                                        weight: kit.weight,
                                        position: kit.position,
                                      });
                                      onNotify?.(`Brand Kit "${kit.name}" selected. Save & Render to apply.`, 'success');
                                    }}
                                    className="rounded-lg bg-violet-500/20 px-2 py-1 text-[10px] font-medium text-violet-200 hover:bg-violet-500/30"
                                  >
                                    Apply Brand Kit
                                  </button>
                                ) : null}
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                {CAPTION_PRESET_META.map((preset) => (
                                  <button
                                    key={preset.id}
                                    type="button" disabled={!addsCaptions || rendering} aria-pressed={brand.style === preset.id}
                                    onClick={() => {
                                      applyCaptionStyle({
                                        style: preset.id,
                                        accent: preset.defaultAccent,
                                        highlight: preset.defaultAccent,
                                      });
                                    }}
                                    className={`rounded-xl border p-2 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                                      brand.style === preset.id
                                        ? 'border-violet-400/70 bg-violet-500/15'
                                        : 'border-white/[0.08] bg-black/45 hover:border-white/20'
                                    }`}
                                  >
                                    <div data-true-color className="grid h-12 place-items-center overflow-hidden rounded-lg bg-black/80 px-1">
                                      <CaptionStylePreview
                                        style={preset.id}
                                        accent={preset.defaultAccent}
                                        words={preset.sampleWords.slice(0, 2)}
                                        activeIndex={1}
                                        fontSize={10}
                                        compact
                                      />
                                    </div>
                                    <p className="mt-1.5 text-[11px] font-semibold text-white">{preset.name}</p>
                                    <p className="truncate text-[10px] text-zinc-500">{preset.tagline}</p>
                                  </button>
                                ))}
                              </div>
                            </div>
              <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-semibold text-white">Animated Captions</p>
                                <span className="flex gap-2 font-mono text-[10px]">
                                  {manualCaptionsSupported ? (['srt', 'vtt'] as const).map((format) => <button key={format} type="button" disabled={rendering || !!captionError} onClick={() => void exportCaptionFile(format)} className="text-orange-300 hover:underline disabled:opacity-40">{format.toUpperCase()}</button>) : <>
                                  <a href={api.captionsSrtUrl(projectId, clipIndex)} download className="text-orange-300 hover:underline">
                                    Original SRT
                                  </a>
                                  <a href={api.captionsVttUrl(projectId, clipIndex)} download className="text-orange-300 hover:underline">
                                    Original VTT
                                  </a></>}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                {CAPTION_PRESET_META.map((preset) => (
                                  <button
                                    key={preset.id}
                                    type="button" disabled={!addsCaptions || rendering} aria-pressed={brand.style === preset.id}
                                    onClick={() => {
                                      applyCaptionStyle({ style: preset.id });
                                    }}
                                    className={`rounded-xl border p-1.5 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                      brand.style === preset.id
                                        ? 'border-violet-400/70 bg-violet-500/15'
                                        : 'border-white/[0.08] bg-black/50 hover:border-white/20'
                                    }`}
                                  >
                                    <div data-true-color className="grid h-9 place-items-center overflow-hidden rounded-lg bg-black/80 px-1">
                                      <CaptionStylePreview
                                        style={preset.id}
                                        accent={brand.highlight}
                                        words={preset.sampleWords.slice(0, 2)}
                                        activeIndex={1}
                                        fontSize={10}
                                        compact
                                      />
                                    </div>
                                    <span className="mt-1 block text-[10px] font-medium text-zinc-200">{preset.name}</span>
                                  </button>
                                ))}
                              </div>
              </div>
            </div>
          ) : null}
          {leftTab === 'broll' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
              <div className="space-y-3">
                <p className="text-sm font-semibold text-white">B-Roll Cutaways</p>
                <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/45 px-3 py-2">
                  <span className="text-zinc-200">Insert B-Roll overlay</span>
                  <input
                    type="checkbox"
                    checked={brollOn}
                    onChange={(e) => setBrollOn(e.target.checked)}
                    disabled={!kit?.assets.broll && !brollAssets.length}
                  />
                </label>
                {brollAssets.length > 0 ? (
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">Library asset</span>
                    <select
                      value={selectedBroll}
                      onChange={(e) => setSelectedBroll(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-1.5 text-white"
                    >
                      {kit?.assets.broll ? <option value={kit.assets.broll}>Brand Kit: {kit.assets.broll}</option> : null}
                      {brollAssets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.filename}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : !kit?.assets.broll ? (
                  <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                    No B-Roll clips uploaded yet. Upload a cutaway clip below.
                  </p>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">Start {brollStart.toFixed(1)}s</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={brollStart}
                      onChange={(e) => setBrollStart(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-zinc-400">End {brollEnd.toFixed(1)}s</span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={brollEnd}
                      onChange={(e) => setBrollEnd(Number(e.target.value))}
                      className="w-full"
                    />
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void uploadAsset('broll')}
                    className="flex-1 rounded-xl border border-white/12 py-2 text-[11px] text-white hover:bg-white/[0.06]"
                  >
                    Upload B-Roll
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        setBrollSugs(await api.getBrollSuggestions(projectId, clipIndex));
                        onNotify?.('Fetched B-Roll cue suggestions.', 'info');
                      } catch (err) {
                        onNotify?.(err instanceof Error ? err.message : 'Suggestions failed', 'error');
                      }
                    }}
                    className="rounded-xl bg-violet-500/20 border border-violet-500/35 px-3 py-2 text-[11px] text-violet-200 hover:bg-violet-500/30"
                  >
                    Suggest
                  </button>
                </div>

                {brollSugs.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10px] uppercase text-zinc-500">AI Suggestions</p>
                    {brollSugs.map((s, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setBrollOn(true);
                          setBrollStart(s.start);
                          setBrollEnd(s.end);
                        }}
                        className="w-full rounded-xl border border-white/[0.08] bg-black/45 p-2 text-left hover:border-violet-400/50"
                      >
                        <p className="font-mono text-[10px] text-orange-300">
                          {s.start.toFixed(1)}s – {s.end.toFixed(1)}s
                        </p>
                        {s.reason ? <p className="mt-0.5 text-[11px] text-zinc-300">{s.reason}</p> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
          {leftTab === 'audio' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
              <div className="space-y-4">
                <p className="text-sm font-semibold text-white">Enhance Speech &amp; Audio</p>
                <button
                  type="button"
                  disabled={enhancing}
                  onClick={() => void runEnhanceSpeech()}
                  className="studio-cta inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {enhancing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                  {enhancing ? 'Enhancing speech…' : 'One-Click Enhance Speech'}
                </button>
                {speechRes ? (
                  <div className="rounded-xl border border-orange-400/25 bg-orange-400/[0.06] p-3 space-y-1.5 text-[11px]">
                    <div className="flex justify-between font-mono text-zinc-300">
                      <span>Before: {speechRes.before?.integrated_lufs ?? speechRes.before?.lufs ?? '—'} LUFS</span>
                      <span className="text-orange-300">After: {speechRes.after?.integrated_lufs ?? speechRes.after?.lufs ?? '—'} LUFS</span>
                    </div>
                    <a
                      href={api.enhancedSpeechDownloadUrl(projectId, clipIndex)}
                      download
                      className="inline-flex items-center gap-1 text-orange-300 hover:underline"
                    >
                      <Download className="h-3 w-3" /> Download enhanced file
                    </a>
                  </div>
                ) : null}

                <div className="space-y-1.5 border-t border-white/[0.07] pt-3">
                  <p className="font-mono text-[10px] uppercase text-zinc-500">Render filters</p>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.denoise}
                      onChange={(e) => setAudio({ ...audio, denoise: e.target.checked })}
                      disabled={!caps?.ffmpeg.afftdn}
                    />
                    Speech denoise
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.loudnorm}
                      onChange={(e) => setAudio({ ...audio, loudnorm: e.target.checked })}
                      disabled={!caps?.ffmpeg.loudnorm}
                    />
                    Normalize -14 LUFS
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.remove_silence}
                      disabled={manualAudioEdits&&!audio.remove_silence}
                      onChange={(e) => setAudio({ ...audio, remove_silence: e.target.checked })}
                    />
                    Remove silent pauses
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.remove_fillers}
                      disabled={manualAudioEdits&&!audio.remove_fillers}
                      onChange={(e) => setAudio({ ...audio, remove_fillers: e.target.checked })}
                    />
                    Remove filler words
                  </label>
                </div>

                {clip && sourceAudioDuration >= 0.5 ? (
                  <div className="space-y-3 border-t border-white/[0.07] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[10px] uppercase text-zinc-400">Original audio</p>
                      <button
                        type="button"
                        onClick={resetSourceAudio}
                        className="text-[11px] text-orange-300 hover:underline"
                      >Reset</button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-400">
                      Drag the orange voice handles below the video or split and delete voice regions. Video and captions keep their original timing. Preview auditions kept voice; positive gain, music and advanced audio effects are finalized when you render.
                    </p>
                    {audioRegionsSupported?<div className="space-y-2">
                      <p className="text-[11px] text-zinc-300">{audioRegions.length} retained voice region{audioRegions.length!==1?'s':''} · {audioRegions.reduce((n,r)=>n+r.end-r.start,0).toFixed(2)}s</p>
                      {!audioRegionsEditable&&<p className="text-[11px] text-amber-200">Disable automatic pause/filler cuts before trimming voice.</p>}
                      {selectedAudio&&<div className="grid grid-cols-2 gap-2">{(['start','end'] as const).map(edge=><label key={edge} className="text-[11px] text-zinc-300">{edge==='start'?'Audio in':'Audio out'}<input type="number" aria-label={`Audio ${edge} source seconds`} min={0} max={sourceAudioDuration} step={.05} key={`${selectedAudioRegion}-${edge}-${selectedAudio[edge]}`} defaultValue={Number((selectedAudio[edge]-clip.start).toFixed(3))} disabled={!audioRegionsEditable} onBlur={e=>{const n=Number(e.currentTarget.value);if(Number.isFinite(n))commitTrackTrim('audio',selectedAudioRegion,edge,clip.start+n);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} className="block w-full rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs"/></label>)}</div>}
                    </div>:<>
                    <label className="block space-y-1">
                      <span className="flex justify-between text-[11px] text-zinc-300"><span>Audio in</span><span className="font-mono">{sourceAudioIn.toFixed(2)}s</span></span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, sourceAudioOut - 0.1)}
                        step={0.01}
                        value={sourceAudioIn}
                        onPointerDown={pushHistory}
                        onKeyDown={(e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) pushHistory(); }}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setAudio((a) => ({ ...a, source_start: clip.start + next, source_end: clip.start + sourceAudioOut, source_fade_in_s: Math.min(a.source_fade_in_s, Math.max(0, sourceAudioOut - next)), source_fade_out_s: Math.min(a.source_fade_out_s, Math.max(0, sourceAudioOut - next - a.source_fade_in_s)) }));
                        }}
                        disabled={audio.remove_silence||audio.remove_fillers} className="w-full accent-orange-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="flex justify-between text-[11px] text-zinc-300"><span>Audio out</span><span className="font-mono">{sourceAudioOut.toFixed(2)}s</span></span>
                      <input
                        type="range"
                        min={Math.min(sourceAudioDuration, sourceAudioIn + 0.1)}
                        max={sourceAudioDuration}
                        step={0.01}
                        value={sourceAudioOut}
                        onPointerDown={pushHistory}
                        onKeyDown={(e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) pushHistory(); }}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setAudio((a) => ({ ...a, source_start: clip.start + sourceAudioIn, source_end: clip.start + next, source_fade_in_s: Math.min(a.source_fade_in_s, Math.max(0, next - sourceAudioIn)), source_fade_out_s: Math.min(a.source_fade_out_s, Math.max(0, next - sourceAudioIn - a.source_fade_in_s)) }));
                        }}
                        disabled={audio.remove_silence||audio.remove_fillers} className="w-full accent-orange-400"
                      />
                    </label>

                    </>}
                    <div className="rounded-lg border border-white/[0.08] bg-black/40 p-2.5 space-y-2.5">
                      {([
                        { key: 'source_gain_db', label: 'Gain', min: -24, max: 12, step: 0.5, suffix: 'dB' },
                        { key: 'source_fade_in_s', label: 'Fade in', min: 0, max: maxSourceFade(audio.source_fade_out_s), step: 0.01, suffix: 's' },
                        { key: 'source_fade_out_s', label: 'Fade out', min: 0, max: maxSourceFade(audio.source_fade_in_s), step: 0.01, suffix: 's' },
                      ] as const).map(({ key, label, min, max, step, suffix }) => (
                        <label key={key} className="block space-y-1">
                          <span className="flex justify-between text-[11px] text-zinc-300"><span>{label}</span><span className="font-mono">{audio[key].toFixed(key === 'source_gain_db' ? 1 : 2)} {suffix}</span></span>
                          <input
                            type="range"
                            min={min}
                            max={max}
                            step={step}
                            value={audio[key]}
                            disabled={audio.remove_silence||audio.remove_fillers}
                            onPointerDown={pushHistory}
                            onKeyDown={(e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) pushHistory(); }}
                            onChange={(e) => setAudio((a) => ({ ...a, [key]: Number(e.target.value) }))}
                            className="w-full accent-orange-400"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="space-y-2 border-t border-white/[0.07] pt-3">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-zinc-500">
                    <Music className="h-3 w-3" /> Background music
                  </p>
                  <button
                    type="button"
                    onClick={() => void uploadAsset('music')}
                    className="w-full rounded-xl border border-white/12 py-1.5 text-[11px] text-white hover:bg-white/[0.06]"
                  >
                    {kit?.assets.music ? `Replace (${kit.assets.music})` : 'Upload music track'}
                  </button>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.music}
                      onChange={(e) => setAudio({ ...audio, music: e.target.checked })}
                      disabled={!kit?.assets.music}
                    />
                    Mix into export
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-zinc-400">Volume {audio.music_volume.toFixed(2)}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={audio.music_volume}
                      onChange={(e) => setAudio({ ...audio, music_volume: Number(e.target.value) })}
                      className="w-full"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={audio.music_duck}
                      onChange={(e) => setAudio({ ...audio, music_duck: e.target.checked })}
                    />
                    Duck under speech
                  </label>
                </div>
              </div>
            </div>
          ) : null}
          {leftTab === 'brand' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
              <div className="space-y-3">
                <p className="text-sm font-semibold text-white">Brand &amp; Text Overlays</p>
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Hook banner</span>
                  <input
                    value={brand.hook_text}
                    maxLength={120}
                    onChange={(e) => setBrand({ ...brand, hook_text: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-2 text-white outline-none"
                  />
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['top', 'middle', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setBrand({ ...brand, hook_position: pos })}
                      className={`rounded-lg border py-1.5 capitalize ${
                        brand.hook_position === pos
                          ? 'border-violet-400/60 bg-violet-500/20 text-white'
                          : 'border-white/10 text-zinc-400'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
                <div className="space-y-2 border-t border-white/[0.07] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-200">Timed text overlays</span>
                    <button type="button" disabled={rendering || (brand.text_overlays?.length ?? 0) >= 12}
                      onClick={addTextLayer} className="rounded border border-white/10 px-2 py-1 text-[11px] text-white disabled:opacity-40">+ Add text</button>
                  </div>
                  <p className="text-[10px] text-zinc-400">Source-relative timing follows your clip cuts. Render to preview the final text.</p>
                  {(brand.text_overlays ?? []).map((layer, i) => (
                    <div className="space-y-2 rounded-lg border border-white/10 p-2" key={i}>
                      <div className="flex gap-1">
                        <input aria-label={`Text layer ${i+1}`} value={layer.text} maxLength={140} disabled={rendering}
                          onFocus={pushHistory} onChange={(e) => patchTextLayer(i, {text:e.target.value}, false)}
                          className="min-w-0 flex-1 rounded bg-black/50 px-2 py-1 text-[11px] text-white outline-none" />
                        <button aria-label={`Delete text layer ${i+1}`} type="button" disabled={rendering} onClick={() => setTextLayers((brand.text_overlays ?? []).filter((_, j) => i !== j))} className="px-1 text-rose-300">×</button>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-zinc-400">
                        {(['start','end'] as const).map(edge => {
                          const n = Number((layer[edge] - (clip?.start ?? 0)).toFixed(2));
                          return <label key={`${edge}-${n}`}>{edge === 'start' ? 'In' : 'Out'}
                            <input aria-label={`Text layer ${i+1} ${edge}`} type="number" step={0.05} min={0} max={clip ? clip.end-clip.start : 0} defaultValue={n} disabled={rendering}
                              onKeyDown={(e) => {if(e.key==='Enter')e.currentTarget.blur();}}
                              onBlur={(e) => {
                                const val = Number(e.currentTarget.value) + (clip?.start ?? 0);
                                if (!clip || !e.currentTarget.value.trim() || !Number.isFinite(val) || val < clip.start || val > clip.end || (edge==='start' ? val >= layer.end : val <= layer.start)) {e.currentTarget.value=String(n);return;}
                                if (Math.abs(val-layer[edge])>0.0001) patchTextLayer(i,{[edge]:val});
                              }} className="ml-1 w-16 rounded bg-black/50 px-1 py-1 text-[11px] text-zinc-100" />
                          </label>;
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-300">
                        <select aria-label={`Text layer ${i+1} position`} value={layer.position} disabled={rendering} onChange={(e) => patchTextLayer(i,{position:e.target.value as TextOverlay['position']})} className="rounded bg-black/50 px-1 py-1">
                          <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
                        </select>
                        <input aria-label={`Text layer ${i+1} color`} type="color" value={layer.color} disabled={rendering} onFocus={pushHistory} onChange={(e) => patchTextLayer(i,{color:e.target.value},false)} />
                        <label>Size <input aria-label={`Text layer ${i+1} size`} type="number" min={24} max={96} value={layer.font_size} disabled={rendering} onFocus={pushHistory} onChange={(e) => patchTextLayer(i,{font_size:Math.max(24,Math.min(96,Number(e.target.value)||24))},false)} className="w-12 rounded bg-black/50 px-1 py-1"/></label>
                      </div>
                    </div>
                  ))}
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Watermark text</span>
                  <input
                    value={brand.watermark}
                    maxLength={60}
                    onChange={(e) => setBrand({ ...brand, watermark: e.target.value })}
                    placeholder="@yourchannel"
                    className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-2 text-white outline-none"
                  />
                </label>
                <div className="space-y-2 border-t border-white/[0.07] pt-3">
                  <button
                    type="button"
                    onClick={() => void uploadAsset('logo')}
                    className="w-full rounded-xl border border-white/12 py-1.5 text-white hover:bg-white/[0.06]"
                  >
                    Upload brand logo PNG
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void uploadAsset('intro')}
                      className="rounded-xl border border-white/12 py-1.5 text-zinc-200 hover:bg-white/[0.06]"
                    >
                      Upload intro
                    </button>
                    <button
                      type="button"
                      onClick={() => void uploadAsset('outro')}
                      className="rounded-xl border border-white/12 py-1.5 text-zinc-200 hover:bg-white/[0.06]"
                    >
                      Upload outro
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={brand.custom_logo}
                      onChange={(e) => setBrand({ ...brand, custom_logo: e.target.checked })}
                      disabled={!kit?.assets.logo}
                    />
                    Show custom logo
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={brand.watermark_logo}
                      onChange={(e) => setBrand({ ...brand, watermark_logo: e.target.checked })}
                    />
                    CLIPEX mark badge
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={useIntro}
                      onChange={(e) => setUseIntro(e.target.checked)}
                      disabled={!kit?.assets.intro}
                    />
                    Attach intro
                  </label>
                  <label className="flex items-center gap-2 text-zinc-200">
                    <input
                      type="checkbox"
                      checked={useOutro}
                      onChange={(e) => setUseOutro(e.target.checked)}
                      disabled={!kit?.assets.outro}
                    />
                    Attach outro
                  </label>
                </div>
              </div>
            </div>
          ) : null}
          {leftTab === 'ai' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <ImageIcon className="h-4 w-4 text-amber-300" /> AI Thumbnails
                  </p>
                  <input
                    value={thumbHeadline}
                    onChange={(e) => setThumbHeadline(e.target.value)}
                    placeholder="Cover headline…"
                    className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-1.5 text-white outline-none"
                  />
                  <div className="flex gap-1.5">
                    <select
                      value={thumbRatio}
                      onChange={(e) => setThumbRatio(e.target.value as '16:9' | '9:16' | '1:1')}
                      className="rounded-xl border border-white/10 bg-black px-2 py-1.5 text-white"
                    >
                      <option value="9:16">9:16</option>
                      <option value="16:9">16:9</option>
                      <option value="1:1">1:1</option>
                    </select>
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={async () => {
                        setAiBusy(true);
                        try {
                          const list = await api.generateThumbnails(projectId, clipIndex, {
                            headline: thumbHeadline,
                            aspect_ratio: thumbRatio,
                            count: 3,
                            use_brand_kit: true,
                          });
                          setThumbs(list);
                          onNotify?.(`Generated ${list.length} cover thumbnails.`, 'success');
                        } catch (err) {
                          onNotify?.(err instanceof Error ? err.message : 'Thumbnails failed', 'error');
                        } finally {
                          setAiBusy(false);
                        }
                      }}
                      className="flex-1 rounded-xl bg-violet-500 py-1.5 font-semibold text-white disabled:opacity-50"
                    >
                      Generate
                    </button>
                  </div>
                  {thumbs.length > 0 ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      {thumbs.map((th) => {
                        const url = api.thumbnailUrl(projectId, th.id);
                        return (
                          <a
                            key={th.id}
                            href={url}
                            download={`thumb-${th.id}.png`}
                            className="overflow-hidden rounded-lg border border-white/10 bg-black hover:border-orange-400/50"
                          >
                            <img src={url} alt="" className="aspect-video w-full object-cover" />
                          </a>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2 border-t border-white/[0.08] pt-3">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Languages className="h-4 w-4 text-sky-300" /> AI Video Dubbing
                  </p>
                  <select
                    value={dubLang}
                    onChange={(e) => setDubLang(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-1.5 text-white"
                  >
                    <option value="es">Spanish (es)</option>
                    <option value="fr">French (fr)</option>
                    <option value="de">German (de)</option>
                    <option value="pt">Portuguese (pt)</option>
                    <option value="it">Italian (it)</option>
                  </select>
                  <textarea
                    rows={2}
                    value={dubText}
                    onChange={(e) => setDubText(e.target.value)}
                    placeholder="Optional translated script…"
                    className="w-full rounded-xl border border-white/10 bg-black px-2.5 py-1.5 text-white placeholder:text-zinc-500 outline-none"
                  />
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={async () => {
                      setAiBusy(true);
                      try {
                        await api.dubClip(projectId, clipIndex, {
                          target_language: dubLang,
                          translated_text: dubText.trim() || null,
                          burn_captions: addsCaptions,
                        });
                        setDubs(await api.listClipDubs(projectId, clipIndex));
                        onNotify?.(`Generated ${dubLang.toUpperCase()} dub.`, 'success');
                      } catch (err) {
                        onNotify?.(err instanceof Error ? err.message : 'Dubbing failed', 'error');
                      } finally {
                        setAiBusy(false);
                      }
                    }}
                    className="w-full rounded-xl border border-sky-400/35 bg-sky-500/15 py-1.5 font-semibold text-sky-100 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    Generate Dub MP4
                  </button>
                  {dubs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-black/45 px-2.5 py-1.5 font-mono text-[10px]">
                      <span className="text-sky-300 uppercase">{d.target_language}</span>
                      <a href={api.dubDownloadUrl(projectId, d.id)} download className="text-orange-300 hover:underline">
                        Download MP4
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </aside>

        {/* CENTER: Player monitor */}
        <section className="pro-pane pro-monitor flex min-h-0 flex-col overflow-hidden border border-white/[0.07] bg-layer-1" aria-label="Video preview">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.06] px-2.5 py-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400"><Monitor className="h-3.5 w-3.5 text-sky-300" /> Preview</span>
            <div className="flex flex-wrap items-center gap-1">
              <div className="flex rounded-lg border border-white/[0.08] bg-black/50 p-0.5 text-[10px]">
                {RATIOS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => { if (ratio !== r) { pushHistory(); setRatio(r); } }}
                    className={`rounded-md px-1.5 py-0.5 font-mono ${
                      ratio === r ? 'bg-violet-500 text-white' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as typeof layout)}
                className="rounded-lg border border-white/10 bg-black/60 px-1.5 py-1 text-[10px] text-white outline-none"
              >
                <option value="Fill">Fill</option>
                <option value="Split">Split</option>
                <option value="Fit">Fit</option>
              </select>
              <button
                type="button"
                onClick={() => setTrackOn((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                  trackOn
                    ? 'border-orange-400/45 bg-orange-400/15 text-orange-200'
                    : 'border-white/10 text-zinc-400'
                }`}
              >
                Track {trackOn ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                disabled={!addsCaptions || !manualCaptionsSupported || rendering || captionPreviewBusy}
                aria-pressed={showCaptionLayer}
                onClick={() => {
                  if (cleanCaptionPreview) setLiveCaptionPreview((v) => !v);
                  else void showCleanCaptionPreview();
                }}
                title={captionMode === 'auto' && captionSourceEvidence === undefined
                  ? 'Save & Render to let Auto check the original footage, or explicitly select Add CLIPEX subtitles.'
                  : addsCaptions ? 'Preview CLIPEX captions on source footage, never over a rendered clip.' : 'Original video text is preserved; no CLIPEX overlay.'}
                className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                  showCaptionLayer
                    ? 'border-sky-400/45 bg-sky-400/15 text-sky-200'
                    : 'border-white/10 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                CC {showCaptionLayer ? 'Preview' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setSafeZoneOn((v) => !v)}
                title="Toggle Reels/Shorts safe-zone guides"
                className={`rounded-lg border px-1.5 py-1 text-[10px] ${
                  safeZoneOn
                    ? 'border-violet-400/45 bg-violet-500/20 text-violet-100'
                    : 'border-white/10 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="pro-monitor-stage studio-stage-bg relative flex flex-1 min-h-0 items-center justify-center overflow-hidden bg-canvas p-3 sm:p-4">
            <div
              ref={stageRef}
              data-true-color
              className="pro-preview-frame relative overflow-hidden bg-black border border-white/10"
              style={{
                aspectRatio: aspectCss,
                height: '100%',
                maxHeight: '100%',
                width: 'auto',
                maxWidth: '100%',
              }}
              onMouseMove={(event) => {
                if (!dragLogo.current || !stageRef.current) return;
                const rect = stageRef.current.getBoundingClientRect();
                const dx = (event.clientX - dragLogo.current.sx) / rect.width;
                const dy = (event.clientY - dragLogo.current.sy) / rect.height;
                if (dragLogo.current.mode === 'move') {
                  setBrand((prev) => ({
                    ...prev,
                    custom_logo: true,
                    logo_x: Math.min(1, Math.max(0, dragLogo.current!.ox + dx)),
                    logo_y: Math.min(1, Math.max(0, dragLogo.current!.oy + dy)),
                  }));
                } else {
                  setBrand((prev) => ({
                    ...prev,
                    custom_logo: true,
                    logo_scale: Math.min(0.5, Math.max(0.05, dragLogo.current!.ox + dx)),
                  }));
                }
              }}
              onMouseUp={() => {
                dragLogo.current = null;
              }}
              onMouseLeave={() => {
                dragLogo.current = null;
              }}
            >
              {preview ? (
                <video
                  ref={videoRef}
                  key={preview}
                  src={preview}
                  muted={sourcePreview && audio.mute}
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration || 0;
                    setDuration(dur);
                    if (sourcePreview && pendingSourceSeek.current !== null) {
                      const next = Math.max(0, Math.min(dur, pendingSourceSeek.current));
                      pendingSourceSeek.current = null;
                      e.currentTarget.currentTime = next;
                      setCurrent(next);
                    }
                  }}
                  onError={() => {
                    if (!cleanCaptionPreview) return;
                    setCleanCaptionUrl('');
                    setDuration(0);
                    setPreview(sourceUrl);
                    setLiveCaptionPreview(false);
                    setStatus('Captionless preview could not play. Your caption draft is unchanged.');
                  }}
                  onTimeUpdate={(e) => advanceDraftPreview(e.currentTarget)}
                  onSeeking={(e) => advanceDraftPreview(e.currentTarget)}
                  onSeeked={(e) => advanceDraftPreview(e.currentTarget)}
                  onPlay={(e) => startDraftPlayback(e.currentTarget)}
                  onPlaying={(e) => advanceDraftPreview(e.currentTarget)}
                  onPause={() => setPlaying(false)}
                  onEnded={(e) => finishDraftPlayback(e.currentTarget)}
                  onClick={togglePreviewPlayback}
                  className="h-full w-full cursor-pointer bg-black object-contain"
                />
              ) : null}

              {/* Active speaker tracking indicator */}
              {trackOn ? (
                <div className="pointer-events-none absolute inset-3 rounded-xl border border-orange-400/35">
                  <span className="absolute -top-2 left-2 rounded bg-orange-400 px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-black">
                    Active Speaker
                  </span>
                </div>
              ) : null}

              {/* Platform Safe Zone Guides */}
              {safeZoneOn ? (
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute inset-x-0 bottom-0 h-[20%] border-t border-dashed border-amber-400/60 bg-amber-400/10">
                    <span className="absolute left-2 top-1 font-mono text-[8px] uppercase text-amber-200">
                      Caption UI Zone
                    </span>
                  </div>
                  <div className="absolute bottom-[20%] right-0 top-[30%] w-[16%] border-l border-dashed border-amber-400/60 bg-amber-400/10" />
                </div>
              ) : null}

              {/* Text layers appear only on the unrendered, duration-matched preview. */}
              {sourceClockReady && clip && (brand.text_overlays ?? []).filter(layer => clip.start + current >= layer.start && clip.start + current < layer.end).map((layer,i) => (
                <div key={i} className={`pointer-events-none absolute inset-x-3 z-10 text-center font-bold leading-tight drop-shadow-md ${layer.position === 'top' ? 'top-10' : layer.position==='bottom' ? 'bottom-12' : 'top-1/2 -translate-y-1/2'}`}
                  style={{color:layer.color,fontSize:Math.max(12,Math.min(30,layer.font_size/3.5))}}>{layer.text}</div>
              ))}
              {/* Hook Banner */}
              {sourcePreview && brand.hook_text ? (
                <div data-testid="user-hook-banner"
                  className={`pointer-events-none absolute inset-x-3 text-center text-sm font-black leading-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] ${
                    brand.hook_position === 'bottom'
                      ? 'bottom-24'
                      : brand.hook_position === 'middle'
                        ? 'top-1/3'
                        : 'top-6'
                  }`}
                >
                  <span className="inline-block rounded-lg bg-black/55 px-2.5 py-1 backdrop-blur-xs">
                    {brand.hook_text}
                  </span>
                </div>
              ) : null}

              {showCaptionLayer && manualActiveCue?.text.trim() && (
                <div data-true-color data-testid="manual-caption-preview" className={`pointer-events-none absolute inset-x-3 z-10 flex justify-center ${brand.position === 'top' ? 'top-16' : brand.position === 'middle' ? 'top-1/2 -translate-y-1/2' : 'bottom-9'}`}>
                  <span className="max-w-full whitespace-pre-wrap break-words rounded-lg bg-black/55 px-2.5 py-1 text-center leading-tight text-white drop-shadow-lg" style={{ fontSize: Math.max(13, Math.min(28, Math.round(brand.font_size / 3.4))), fontWeight: brand.weight === 'bold' ? 800 : 500 }}>{manualActiveCue.text}</span>
                </div>
              )}
              {/* Live Animated Caption Overlay (opt-in preview — rendered clip MP4 already has burned-in captions) */}
              {showCaptionLayer && captionWindow.slice.length > 0 ? (
                <div
                  className={`pointer-events-none absolute inset-x-3 flex justify-center ${
                    brand.position === 'top'
                      ? 'top-16'
                      : brand.position === 'middle'
                        ? 'top-1/2 -translate-y-1/2'
                        : 'bottom-9'
                  }`}
                >
                  <CaptionStylePreview
                    style={brand.style}
                    accent={brand.accent}
                    highlight={brand.highlight}
                    weight={brand.weight}
                    fontSize={Math.max(13, Math.min(28, Math.round(brand.font_size / 3.4)))}
                    words={captionWindow.slice}
                    activeIndex={captionWindow.activePos}
                  />
                </div>
              ) : null}

              {/* Brand Watermark Text */}
              {brand.watermark ? (
                <span className="pointer-events-none absolute left-3 bottom-3 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[9px] text-white/80">
                  {brand.watermark}
                </span>
              ) : null}

              {/* Custom Draggable Logo */}
              {(brand.custom_logo && kit?.assets.logo) || brand.watermark_logo ? (
                <img
                  src={brand.custom_logo && kit?.assets.logo ? '/api/brand-kit/assets/logo' : '/brand/clipper-lockup.png'}
                  alt=""
                  className="absolute cursor-move"
                  style={{ left: `${brand.logo_x * 100}%`, top: `${brand.logo_y * 100}%`, width: `${brand.logo_scale * 100}%` }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    dragLogo.current = { ox: brand.logo_x, oy: brand.logo_y, sx: event.clientX, sy: event.clientY, mode: 'move' };
                  }}
                />
              ) : null}
              {brand.custom_logo && kit?.assets.logo ? (
                <button
                  type="button"
                  aria-label="Resize logo"
                  className="absolute h-3 w-3 rounded-sm bg-white shadow"
                  style={{
                    left: `calc(${brand.logo_x * 100}% + ${brand.logo_scale * 100}% - 6px)`,
                    top: `calc(${brand.logo_y * 100}% + 8%)`,
                  }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    dragLogo.current = { ox: brand.logo_scale, oy: brand.logo_y, sx: event.clientX, sy: event.clientY, mode: 'resize' };
                  }}
                />
              ) : null}
            </div>
          </div>

          {/* Transport Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 border-t border-white/[0.06] bg-layer-1 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
                }}
                className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                title="Back 5s"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={togglePreviewPlayback}
                className="grid h-8 w-8 place-items-center rounded-full bg-white text-black shadow hover:bg-zinc-200"
                title="Play / Pause (Space)"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (videoRef.current) videoRef.current.currentTime = Math.min(duration || 9999, videoRef.current.currentTime + 5);
                }}
                className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                title="Forward 5s"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <span className="ml-1 font-mono text-[11px] text-zinc-300">
                {formatTimecode(current)} <span className="text-zinc-600">/</span> {formatTimecode(duration)}
              </span>
            </div>

            <p className="hidden xl:block min-w-0 max-w-[280px] truncate text-[11px] text-zinc-500">
              {status}
              {tracking ? ` · ${tracking.detector || 'track'} ${tracking.tracking_confidence ?? ''}` : ''}
            </p>

            <div className="flex items-center gap-1.5">
              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
                className="rounded-lg border border-white/10 bg-black/60 px-2 py-1 font-mono text-[11px] text-zinc-200 outline-none"
                title="Source preview speed only. Use Media & speed for export speed." aria-label="Source preview speed"
              >
                {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}x
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => { pushHistory(); setAudio((prev) => ({ ...prev, mute: !prev.mute })); }}
                className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-300 hover:bg-white/[0.06]"
                title={audio.mute ? 'Unmute' : 'Mute'}
              >
                {audio.mute ? <VolumeX className="h-3.5 w-3.5 text-rose-300" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Inspector (CapCut details panel) */}
        <aside ref={inspectorPaneRef} className="pro-pane pro-inspector flex min-h-0 flex-col overflow-hidden border border-white/[0.07] bg-layer-1" aria-label="Clip inspector">
          <div className="pro-panel-heading"><span>INSPECTOR</span><small>Selected track</small></div>
          <div className="flex gap-0.5 border-b border-white/[0.07] p-1">
            {INSPECTOR_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => setTool(item.id)} aria-pressed={tool===item.id}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-[10px] font-medium transition-colors ${
                  tool === item.id ? 'bg-white/[0.08] text-white shadow-[inset_0_-2px_0_var(--color-orange-400)]' : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                <item.icon className={`h-4 w-4 ${tool === item.id ? 'text-sky-300' : ''}`} />
                <span className="truncate">{item.id === 'notes' ? `Notes (${comments.length})` : item.short}</span>
              </button>
            ))}
          </div>
          {tool === 'properties' ? (
            <div className="pro-property-panel flex-1 overflow-y-auto p-3 text-xs space-y-3">
              <div className="pro-selected-card">
                <div className={'pro-selected-icon '+(selectedTrack==='video'?'video':'audio')}>{selectedTrack==='video'?<Film size={19}/>:<AudioLines size={19}/>}</div>
                <div><small>Selected track</small><strong>{selectedTrack==='video'?'Video '+(selectedSegment+1):'Voice '+(selectedAudioRegion+1)}</strong><span>{selectedTrack==='video'?(segments[selectedSegment]?'Source cut':'No selected segment'):(selectedAudio?'Original audio region':'No retained voice')}</span></div>
              </div>
              <div className="pro-inspector-section">
                <p className="pro-inspector-label">Source timing (seconds)</p>{mediaDraft&&selectedTrack==='video'&&<p className="text-[11px] text-sky-300">Picture timing is editable in the output media sequence below.</p>}
                {selectedTrack==='video'&&segments[selectedSegment]?<div className="grid grid-cols-2 gap-2">{(['start','end'] as const).map(edge=>{
                  const part=segments[selectedSegment]!,value=Number((part[edge]-clip.start).toFixed(2));
                  return <label key={selectedSegment+'-'+edge+'-'+value} className="pro-field">{edge==='start'?'In point':'Out point'}
                    <input type="number" step={.05} min={0} max={clip.end-clip.start} defaultValue={value} disabled={rendering||!!mediaDraft} aria-label={'Segment '+edge+' source seconds'}
                       onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={e=>{if(!changeSegmentBound(edge,e.currentTarget.value))e.currentTarget.value=String(value);}}/>
                  </label>;
                })}</div>:selectedTrack==='audio'&&selectedAudio?<div className="grid grid-cols-2 gap-2">{(['start','end'] as const).map(edge=><label key={selectedAudioRegion+'-'+edge+'-'+selectedAudio[edge]} className="pro-field">{edge==='start'?'In point':'Out point'}<input type="number" min={0} max={sourceAudioDuration} step={.05} defaultValue={Number((selectedAudio[edge]-clip.start).toFixed(3))} disabled={!audioRegionsEditable} aria-label={'Selected voice '+edge+' seconds'} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={e=>{const n=Number(e.currentTarget.value);if(Number.isFinite(n))commitTrackTrim('audio',selectedAudioRegion,edge,clip.start+n);}}/></label>)}</div>:<p className="text-zinc-400">Select a video cut or voice region on the timeline.</p>}
                <div className="pro-duration"><span>Retained duration</span><strong>{(selectedTrack==='video'?(segments[selectedSegment]?segments[selectedSegment].end-segments[selectedSegment].start:0):selectedAudio?selectedAudio.end-selectedAudio.start:0).toFixed(2)}s</strong></div>
                <div className="pro-two-actions">
                  <button type="button" disabled={rendering||!sourceClockReady||(selectedTrack==='video'?(!!mediaDraft||!segments[selectedSegment]):!audioRegionsEditable||!selectedAudio)} onClick={()=>trimAtPlayhead('start')} title="Trim start to playhead">Set in</button>
                  <button type="button" disabled={rendering||!sourceClockReady||(selectedTrack==='video'?(!!mediaDraft||!segments[selectedSegment]):!audioRegionsEditable||!selectedAudio)} onClick={()=>trimAtPlayhead('end')} title="Trim end to playhead">Set out</button>
                </div>
              </div>
              {selectedTrack==='audio'?<div className="pro-inspector-section space-y-2">
                <p className="pro-inspector-label">Voice mix</p>
                <label className="pro-range"><span>Gain <b>{audio.source_gain_db.toFixed(1)} dB</b></span><input type="range" min={-24} max={12} step={.5} value={audio.source_gain_db} disabled={!audioRegionsEditable} aria-label="Selected voice gain" onPointerDown={pushHistory} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))pushHistory();}} onChange={e=>setAudio(a=>({...a,source_gain_db:Number(e.target.value)}))}/></label>
                <div className="pro-two-actions"><button type="button" onClick={()=>{pushHistory();setAudio(a=>({...a,mute:!a.mute}));}}>{audio.mute?'Unmute voice':'Mute voice'}</button><button type="button" disabled={rendering||!manualAudioEdits} onClick={resetSourceAudio}>Reset voice</button></div>
                <button className="pro-link-button" type="button" onClick={()=>openLeftTool('audio')}>Audio filters &amp; fades <ChevronDown size={12}/></button>
              </div>:<div className="pro-inspector-section space-y-2">
                <p className="pro-inspector-label">Picture</p>
                <label className="pro-range"><span>Scale <b>{reframe.zoom.toFixed(2)}×</b></span><input type="range" min={1} max={2} step={.05} value={reframe.zoom} aria-label="Clip reframe scale" onPointerDown={pushHistory} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key))pushHistory();}} onChange={e=>setReframe(a=>({...a,zoom:Number(e.target.value)}))}/></label>
                <button className="pro-link-button" type="button" onClick={()=>setTool('framing')}>Position, layout &amp; transitions <ChevronDown size={12}/></button>
                <p className="text-[11px] leading-relaxed text-zinc-400">Picture adjustments and transitions are applied in Save &amp; Render.</p>
              </div>}
              <div className="pro-inspector-section">
                <p className="pro-inspector-label">Project layers</p>
                <button type="button" className={'pro-layer-item '+(selectedTrack==='video'?'active':'')} onClick={()=>selectTimelinePart('video',selectedSegment,segments[selectedSegment]?.start??clip.start)}><Film size={15}/><span>Video</span><small>{segments.length} cut{segments.length===1?'':'s'}</small></button>
                <button type="button" disabled={!audioRegions.length} className={'pro-layer-item '+(selectedTrack==='audio'?'active audio':'')} onClick={()=>selectTimelinePart('audio',Math.min(selectedAudioRegion,audioRegions.length-1),audioRegions[Math.min(selectedAudioRegion,audioRegions.length-1)]?.start??clip.start)}><AudioLines size={15}/><span>Original voice</span><small>{audio.mute?'Muted':audioRegions.length+' region'+(audioRegions.length===1?'':'s')}</small></button>
                <button type="button" className="pro-layer-item" onClick={()=>openLeftTool('transcript')}><Captions size={15}/><span>Captions</span><small>{addsCaptions?timelineCaptionItems.length+' cues':'Source text'}</small></button>
                <button type="button" className="pro-layer-item" onClick={()=>openLeftTool('brand')}><Type size={15}/><span>Brand / text</span><small>{(brand.text_overlays??[]).length} overlays</small></button>
                <button type="button" className="pro-layer-item" onClick={()=>openLeftTool('broll')}><Clapperboard size={15}/><span>B-roll</span><small>{brollOn?'Enabled':'Off'}</small></button>
              </div>
            </div>
          ):null}
          {tool === 'style' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
              {styleNote}
              <fieldset disabled={!addsCaptions || rendering} className="min-w-0 space-y-4 disabled:opacity-50">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Caption style</p>
                              <div className="space-y-1.5">
                                <span className="text-[11px] text-zinc-400">Highlight color</span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {COLOR_SWATCHES.map((hex) => (
                                    <button
                                      key={hex}
                                      type="button"
                                      onClick={() => applyCaptionStyle({ highlight: hex, accent: hex })}
                                      data-swatch
                                      style={{ backgroundColor: hex }}
                                      className={`h-6 w-6 rounded-full border-2 ${
                                        brand.highlight.toUpperCase() === hex ? 'border-white scale-110' : 'border-transparent'
                                      }`}
                                      title={hex}
                                    />
                                  ))}
                                  <input
                                    type="color"
                                    value={brand.highlight}
                                    onChange={(e) =>
                                      applyCaptionStyle({ highlight: e.target.value.toUpperCase(), accent: e.target.value.toUpperCase() })
                                    }
                                    className="h-6 w-8 cursor-pointer rounded border border-white/10 bg-transparent"
                                  />
                                </div>
                              </div>

                              <label className="block space-y-1">
                                <span className="flex justify-between text-[11px] text-zinc-400">
                                  <span>Font size</span>
                                  <span className="font-mono text-white">{brand.font_size}px</span>
                                </span>
                                <input
                                  type="range"
                                  min={24}
                                  max={120}
                                  value={brand.font_size}
                                  onChange={(e) => applyCaptionStyle({ font_size: Number(e.target.value) })}
                                  className="w-full"
                                />
                              </label>

                              <div className="space-y-1.5">
                                <span className="text-[11px] text-zinc-400">Position</span>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(['top', 'middle', 'bottom'] as const).map((pos) => (
                                    <button
                                      key={pos}
                                      type="button"
                                      onClick={() => applyCaptionStyle({ position: pos })}
                                      className={`rounded-lg border py-1.5 capitalize ${
                                        brand.position === pos
                                          ? 'border-violet-400/60 bg-violet-500/20 text-white'
                                          : 'border-white/10 text-zinc-400 hover:text-zinc-200'
                                      }`}
                                    >
                                      {pos}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                {(['bold', 'regular'] as const).map((w) => (
                                  <button
                                    key={w}
                                    type="button"
                                    onClick={() => applyCaptionStyle({ weight: w })}
                                    className={`rounded-lg border py-1.5 capitalize ${
                                      brand.weight === w
                                        ? 'border-violet-400/60 bg-violet-500/20 text-white'
                                        : 'border-white/10 text-zinc-400'
                                    }`}
                                  >
                                    {w}
                                  </button>
                                ))}
                              </div>
              </fieldset>
            </div>
          ) : null}
          {tool === 'framing' ? (
            <div className="flex-1 overflow-y-auto p-3 text-xs space-y-4">
                            <div className="space-y-4">
                              <p className="text-sm font-semibold text-white">AI Reframe &amp; Layout</p>
                              <div className="grid grid-cols-3 gap-1.5">
                                {(['Fill', 'Split', 'Fit'] as const).map((mode) => (
                                  <button
                                    key={mode}
                                    type="button"
                                    onClick={() => setLayout(mode)}
                                    className={`rounded-xl border py-2.5 text-[11px] font-medium ${
                                      layout === mode
                                        ? 'border-violet-400/60 bg-violet-500/20 text-white'
                                        : 'border-white/10 bg-black/45 text-zinc-400'
                                    }`}
                                  >
                                    {mode}
                                  </button>
                                ))}
                              </div>
                              <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-black/45 px-3 py-2">
                                <span className="text-zinc-200">Active speaker tracking</span>
                                <input type="checkbox" checked={trackOn} onChange={(e) => setTrackOn(e.target.checked)} />
                              </label>
                              <label className="block space-y-1">
                                <span className="flex justify-between text-[11px] text-zinc-400">
                                  <span>Zoom</span>
                                  <span className="font-mono text-white">{reframe.zoom.toFixed(2)}x</span>
                                </span>
                                <input
                                  type="range"
                                  min={1}
                                  max={2}
                                  step={0.05}
                                  value={reframe.zoom}
                                  onChange={(e) => setReframe({ ...reframe, zoom: Number(e.target.value) })}
                                  className="w-full"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="flex justify-between text-[11px] text-zinc-400">
                                  <span>Offset X</span>
                                  <span className="font-mono text-white">{reframe.offset_x.toFixed(2)}</span>
                                </span>
                                <input
                                  type="range"
                                  min={-1}
                                  max={1}
                                  step={0.05}
                                  value={reframe.offset_x}
                                  onChange={(e) => setReframe({ ...reframe, offset_x: Number(e.target.value) })}
                                  className="w-full"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="flex justify-between text-[11px] text-zinc-400">
                                  <span>Offset Y</span>
                                  <span className="font-mono text-white">{reframe.offset_y.toFixed(2)}</span>
                                </span>
                                <input
                                  type="range"
                                  min={-1}
                                  max={1}
                                  step={0.05}
                                  value={reframe.offset_y}
                                  onChange={(e) => setReframe({ ...reframe, offset_y: Number(e.target.value) })}
                                  className="w-full"
                                />
                              </label>
                              {tracking ? (
                                <div className="rounded-xl border border-orange-400/25 bg-orange-400/[0.06] p-3 font-mono text-[10px] text-orange-200">
                                  Detector: {tracking.detector || 'auto'} · Confidence {tracking.tracking_confidence ?? '—'}
                                </div>
                              ) : null}
                            </div>
              <div className="border-t border-white/[0.06] pt-3.5">
                            <div className="space-y-3">
                              <p className="text-sm font-semibold text-white">Segment Transitions</p>
                              <div className="space-y-2">
                                {([
                                  ['cut', 'Hard Cut', 'Instant snap between segments'],
                                  ['fade', 'Cross Fade', 'Smooth opacity dissolve'],
                                  ['zoom', 'Punch Zoom', 'Dynamic motion interrupt'],
                                ] as const).map(([id, label, desc]) => (
                                  <button
                                    key={id}
                                    type="button"
                                    onClick={() => setTransition(id)}
                                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                                      transition === id
                                        ? 'border-violet-400/60 bg-violet-500/20 text-white'
                                        : 'border-white/[0.08] bg-black/45 text-zinc-300 hover:border-white/20'
                                    }`}
                                  >
                                    <p className="font-semibold">{label}</p>
                                    <p className="mt-0.5 text-[11px] text-zinc-400">{desc}</p>
                                  </button>
                                ))}
                              </div>
                              {segments.length < 2 ? (
                                <p className="rounded-xl border border-white/[0.08] bg-black/40 p-3 text-[11px] text-zinc-400">
                                  Split the clip on the timeline (press <kbd className="rounded bg-white/10 px-1 font-mono">S</kbd>) to preview transitions between segments.
                                </p>
                              ) : null}
                            </div>
              </div>
            </div>
          ) : null}
          {tool === 'notes' ? (
            <div className="flex flex-1 min-h-0 flex-col overflow-y-auto">
              <div className="flex shrink-0 gap-1 border-b border-white/[0.06] p-1.5 text-[11px]">
                {([['comments', `Notes (${comments.length})`], ['insights', 'AI Insights']] as const).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setNotesView(id)} className={`flex-1 rounded-md py-1 ${notesView === id ? 'bg-violet-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}>
                    {label}
                  </button>
                ))}
              </div>
              {notesView === 'comments' ? (
            <div className="flex flex-1 min-h-0 flex-col p-3 gap-2">
              <div className="flex gap-1.5">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={`Note at ${current.toFixed(1)}s…`}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/55 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!commentText.trim()) return;
                    try {
                      await api.createClipComment(projectId, clipIndex, {
                        timestamp_sec: Number(current.toFixed(1)),
                        x: 0.5,
                        y: 0.5,
                        instruction: commentText.trim(),
                      });
                      setCommentText('');
                      setComments(await api.listClipComments(projectId, clipIndex));
                      onNotify?.('Pinned note to playhead.', 'success');
                    } catch (err) {
                      onNotify?.(err instanceof Error ? err.message : 'Could not pin note', 'error');
                    }
                  }}
                  className="rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Pin
                </button>
              </div>

              <button
                type="button"
                disabled={!comments.some((c) => c.status === 'open')}
                onClick={async () => {
                  try {
                    const openIds = comments.filter((c) => c.status === 'open').map((c) => c.id);
                    await api.applyClipComments(projectId, clipIndex, openIds);
                    setComments(await api.listClipComments(projectId, clipIndex));
                    setRevisions(await api.getRevisions(projectId));
                    onNotify?.('Applied open notes into a new revision.', 'success');
                  } catch (err) {
                    onNotify?.(err instanceof Error ? err.message : 'Apply notes failed', 'error');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-400/15 py-1.5 text-[11px] font-semibold text-orange-200 hover:bg-orange-400/20 disabled:opacity-40"
              >
                <Sparkles className="h-3 w-3" /> Apply open notes → revision
              </button>

              <div className="flex-1 overflow-y-auto space-y-2">
                {comments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-zinc-500">
                    <MessageSquare className="mx-auto mb-1.5 h-5 w-5 opacity-50" />
                    No pinned notes yet.
                  </div>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="rounded-xl border border-white/[0.07] bg-black/45 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (videoRef.current) videoRef.current.currentTime = Math.max(0, c.timestamp_sec);
                          }}
                          className="font-mono text-[10px] text-orange-300 hover:underline"
                        >
                          @{c.timestamp_sec.toFixed(1)}s
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.patchClipComment(projectId, clipIndex, c.id, {
                              status: c.status === 'open' ? 'resolved' : 'open',
                            });
                            setComments(await api.listClipComments(projectId, clipIndex));
                          }}
                          className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase ${
                            c.status === 'open'
                              ? 'bg-violet-500/20 text-violet-200'
                              : 'bg-white/[0.06] text-zinc-400'
                          }`}
                        >
                          {c.status}
                        </button>
                      </div>
                      <p className="text-zinc-200 leading-relaxed">{c.instruction}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
              ) : null}
              {notesView === 'insights' ? (
                breakdown ? (
            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 flex items-center justify-between">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-violet-200">AI Engagement Estimate</p>
                  <p className="mt-0.5 text-[11px] text-zinc-300">{clip?.scoring_mode || 'Estimate only — not a guarantee'}</p>
                </div>
                <span className="font-mono text-3xl font-extrabold text-orange-300">{breakdown.overall}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([
                  ['Hook', breakdown.hook],
                  ['Flow', breakdown.flow],
                  ['Engagement', breakdown.engagement],
                  ['Trend', breakdown.trend],
                ] as const).map(([label, val]) => (
                  <div key={label} className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">{label}</span>
                      <span className="font-mono text-white font-semibold">{val}</span>
                    </div>
                    <div className="mt-1.5 h-1 rounded-full bg-white/[0.08] overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-orange-400" style={{ width: `${val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {clip?.reasons?.length ? (
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Why this clip works</p>
                  <div className="space-y-1">
                    {clip.reasons.map((r, i) => (
                      <p key={i} className="rounded-lg border border-white/[0.06] bg-black/40 px-2.5 py-1.5 text-[11px] text-zinc-200">
                        {r}
                      </p>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Social Copy</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!social) return;
                      try {
                        await navigator.clipboard.writeText(`${social.caption}\n\n${social.hashtags.join(' ')}`);
                        setCopiedSocial(true);
                        window.setTimeout(() => setCopiedSocial(false), 1800);
                      } catch {
                        /* ignore */
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[10px] text-violet-300 hover:text-violet-200"
                  >
                    {copiedSocial ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSocial ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-200 leading-relaxed">{social?.caption || 'No generated copy yet.'}</p>
                {social?.hashtags?.length ? (
                  <p className="font-mono text-[10px] text-orange-300">{social.hashtags.join(' ')}</p>
                ) : null}
                <button
                  type="button"
                  onClick={() => clip && setBrand((b) => ({ ...b, hook_text: clipHookTitle(clip) }))}
                  className="w-full rounded-lg border border-white/12 py-1.5 text-[11px] text-zinc-200 hover:bg-white/[0.06]"
                >
                  Use hook as video banner
                </button>
              </div>
            </div>
                ) : (
                  <p className="p-3 text-[11px] text-zinc-500">No AI insights for this clip yet.</p>
                )
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>

      {/* Clip timeline and preview tracks */}
      <section ref={timelinePaneRef} className="pro-timeline shrink-0 overflow-hidden border border-white/[0.07] bg-layer-1" aria-label="Editing timeline">
        <div className="pro-timeline-bar flex flex-wrap items-center gap-1 border-b border-white/[0.06] px-2 py-1 text-xs">
          <span className="pro-timeline-title"><Layers size={15}/> Timeline</span>
          <button type="button" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)" className="grid h-7 w-7 place-items-center rounded-md text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" disabled={!future.length} onClick={redo} title="Redo" className="grid h-7 w-7 place-items-center rounded-md text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-white/10" />
          {mediaSupported&&<button type="button" disabled={rendering} onClick={()=>openLeftTool('media')} className="inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-400/10 px-2 py-1 text-[11px] font-semibold text-sky-200"><Film className="h-3.5 w-3.5"/>Media &amp; speed</button>}
          <button type="button" disabled={rendering || !sourceClockReady || (selectedTrack==='video'&&!!mediaDraft) || (selectedTrack==='audio'&&(!audioRegionsEditable||!selectedAudio))} onClick={splitAtPlayhead} title="Split selected track at playhead (S)" aria-label={selectedTrack==='video'?'Split video':'Split voice'} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-100 hover:bg-white/[0.07]">
            <Scissors className="h-3.5 w-3.5 text-sky-300" /> <span>{selectedTrack==='video'?'Split video':'Split voice'}</span>
          </button>
          <button
            type="button"
            disabled={rendering || (selectedTrack==='video'?(!!mediaDraft||segments.length<2||!segments[selectedSegment]):(!audioRegionsEditable||!selectedAudio))}
            title="Delete selected track region" aria-label={selectedTrack==='video'?'Delete video':'Delete voice'}
            onClick={deleteSelected}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/[0.07] disabled:opacity-30"
          >
            <Trash2 className="h-3.5 w-3.5" /> <span>{selectedTrack==='video'?'Delete video':'Delete voice'}</span>
          </button>
          <button
            type="button"
            disabled={manualAudioEdits&&!audio.remove_silence} onClick={() => { pushHistory(); setAudio((a) => ({ ...a, remove_silence: !a.remove_silence })); }}
            className={`pro-timeline-auto-cut inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px]  ${audio.remove_silence ? 'bg-orange-400/15 text-orange-200' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'}`}
          >
            Cut pauses
          </button>
          <button
            type="button"
            disabled={manualAudioEdits&&!audio.remove_fillers} onClick={() => { pushHistory(); setAudio((a) => ({ ...a, remove_fillers: !a.remove_fillers })); }}
            className={`pro-timeline-auto-cut inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px]  ${audio.remove_fillers ? 'bg-orange-400/15 text-orange-200' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'}`}
          >
            Cut fillers
          </button>
          <span className="hidden sm:inline rounded-full bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-500">
            {segments.length} seg{segments.length === 1 ? '' : 's'}
            {segments.length > 1 ? ` · ${transition}` : ''}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setTimelineOpen((v) => !v)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/[0.06] hover:text-white">
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{timelineOpen ? 'Hide' : 'Expand'}</span>
            </button>
            {timelineOpen ? (
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-white" title="Zoom out">
                  <Minus className="h-3 w-3" />
                </button>
                <input type="range" min={1} max={12} step={0.1} aria-label="Timeline zoom" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-16 sm:w-28" />
                <button type="button" onClick={() => setZoom((z) => Math.min(12, +(z + 0.5).toFixed(1)))} className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-white" title="Zoom in">
                  <Plus className="h-3 w-3" />
                </button>
                <span className="w-9 text-right font-mono text-[10px] text-zinc-500">{zoom.toFixed(1)}x</span>
              </div>
            ) : null}
          </div>
        </div>

        {timelineOpen&&clip?<div className="pro-sequence">
          {mediaDraft?<MediaSequenceTimeline draft={mediaDraft} assets={editorAssets} clip={clip} playhead={mediaPlayhead} onPlayhead={setMediaPlayhead} disabled={rendering} blocked={mediaRenderError} onCommit={setMediaSequence} onReset={()=>{if(!rendering){pushHistory();setMediaDraft(null);setMediaPlayhead(0);setStatus('Returned to source-only edit. Undo restores mixed media.');}}} onPreview={()=>void openMediaPreview()} previewReady={mediaSupported&&!captionPreviewBusy} onMediaBin={()=>openLeftTool('media')} zoom={zoom}/>:<OutputSequenceStrip parts={segments} lower={clip.start} upper={clip.end} frames={frames} selected={selectedTrack==='video'?selectedSegment:-1} disabled={rendering} onSelect={selectSegment} onMove={moveSelected}/>}
          <div className="pro-source-heading">
            <div><strong>{mediaDraft?'Original source reference':'Source trim'}</strong><span className={'pro-track-status '+(selectedTrack==='audio'?'voice':'video')}>{selectedTrack==='video'?'Video selected':'Voice selected'}</span><small>{sourcePreview?(sourceClockReady?'Original source clock':'Source timing unavailable'):renderedCurrent?'Rendered preview':'Older preview'}</small></div>
            <div>
              {!sourceClockReady&&<button type="button" disabled={rendering||captionPreviewBusy} onClick={()=>returnToSource(segments[selectedSegment]?.start??clip.start)}>Return to source</button>}
              {manualAudioEdits&&<button type="button" disabled={rendering} onClick={resetSourceAudio}>Reset voice</button>}
              {savedRevision&&<button type="button" disabled={rendering} onClick={restoreSavedEdit}>Restore saved edit{requestedRevision ? ' · '+shortId(requestedRevision) : ''}</button>}
              {requestedRevision&&!savedRevision&&<span role="status">Selected edit unavailable</span>}
            </div>
          </div>
          <TimelineTracks lower={clip.start} upper={clip.end} current={clip.start+current} sourceReady={sourceClockReady} videoParts={segments} audioParts={audioRegions} frames={frames} peaks={peaks} selectedTrack={selectedTrack} selectedVideo={selectedSegment} selectedAudio={selectedAudioRegion} audioEditable={audioRegionsEditable} videoEditable={!mediaDraft} audioMuted={audio.mute} disabled={rendering} zoom={zoom} captionStyle={brand.style} captionItems={timelineCaptionItems} captionMode={!addsCaptions?'preserved':timelineCaptionItems.length?'generated':'none'} onCaptionSelect={()=>openLeftTool('transcript')} broll={brollOn?{start:brollStart,end:brollEnd}:null} onSelect={selectTimelinePart} onSeek={seekSource} onDragStart={selectTimelinePart} onPreviewSeek={previewDraftAt} onTrim={commitTrackTrim}/>
          <div className="pro-timeline-footer">
            <span>{mediaDraft?'Original source clock: captions and voice edits here; picture cuts, speed and added audio above.':'Drag edge handles to trim · Split/Delete use selected track · Output order excludes final transitions'}</span>
            {!audioRegionsSupported?<span className="warn">Update engine for voice-region edits</span>:!audioRegionsEditable&&!rendering?<span className="warn">Disable pause/filler cuts to trim voice</span>:pendingEditRender?<span className="warn">Draft · Save &amp; Render</span>:<span>Source time · {sourceClockReady?'Draft playback':'Preview only'}</span>}
          </div>
        </div>:null}
      </section>

      <nav className="pro-mobile-dock" aria-label="Mobile editor panels">
        <button type="button" aria-pressed={mobilePanel==='none'} onClick={()=>openMobilePanel('none')}><Film size={19}/>Timeline</button>
        <button type="button" aria-pressed={mobilePanel==='tools'} onClick={()=>openMobilePanel('tools')}><Wand2 size={19}/>Tools</button>
        <button type="button" aria-pressed={mobilePanel==='inspector'} onClick={()=>openMobilePanel('inspector')}><SlidersHorizontal size={19}/>Inspector</button>
      </nav>

      {mediaPreviewOpen&&mediaDraft&&clip&&<MediaSequencePreview key={editKey+'-output'} draft={mediaDraft} assets={editorAssets} clip={clip} sourceUrl={cleanCaptionUrl||sourceUrl} sourceAudio={audio} sourceRegions={audioRegions} startTime={mediaPlayhead} onClose={()=>setMediaPreviewOpen(false)}/>}
      <QuickScheduleModal
        open={scheduleOpen}
        projectId={projectId}
        clipIndex={clipIndex}
        initialCaption={social ? `${social.caption}\n\n${social.hashtags.join(' ')}` : ''}
        onClose={() => setScheduleOpen(false)}
        onScheduled={onRefreshPlans}
        onNotify={onNotify}
      />

      <SocialPublishModal
        open={publishOpen}
        initialMode={publishMode}
        projectId={projectId}
        clipIndex={clipIndex}
        editRevision={renderedCurrent ? lastRendered?.revision : null}
        initialCaption={social ? `${social.caption}\n\n${social.hashtags.join(' ')}` : ''}
        onClose={() => setPublishOpen(false)}
        onDone={onRefreshPlans}
        onOpenSocials={onOpenSocials}
        onNotify={onNotify}
      />

      <UpgradeResolutionModal
        open={upgradePrompt !== null && !isFreeMode(account)}
        freeMode={isFreeMode(account)}
        resolution={upgradePrompt?.resolution ?? '4k'}
        currentPlan={account?.plan}
        requiredPlan={upgradePrompt?.requiredPlan ?? 'pro'}
        upgradeUrl={upgradePrompt?.upgradeUrl}
        onClose={() => setUpgradePrompt(null)}
      />
    </div>
  );
}

