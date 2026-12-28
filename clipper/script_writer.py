"""Storyline & script writer: turn an idea (or rough draft) into a coherent,
scene-by-scene faceless short video storyline with matched visual prompts.

Writer priority:
1. Local Ollama model (when running on this PC — picked dynamically, never hardcoded)
2. Free zero-key Pollinations OpenAI-compatible text endpoint — only when
   CLIPPER_ALLOW_REMOTE_AI=1 explicitly opts in to sending prompts to a third
   party (CLIPPER_NO_REMOTE_AI=1 always disables it, even then)
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
import urllib.request
import uuid
from typing import Any, Callable

from clipper import intelligence, trends

LENGTHS = (15, 30, 45, 60, 90)
WORDS_PER_SECOND = 2.6
JOB_TTL = 3600
MAX_ACTIVE_PER_OWNER = 2
MAX_RUNS_PER_HOUR = 30
AI_TIMEOUT = 180.0
POLLINATIONS_OPENAI_URL = 'https://text.pollinations.ai/openai'


def remote_ai_allowed() -> bool:
    """Remote text AI is opt-in: prompts leave this machine only when explicitly enabled."""
    if os.environ.get('CLIPPER_NO_REMOTE_AI', '').strip().lower() in ('1', 'true', 'yes', 'on'):
        return False
    return os.environ.get('CLIPPER_ALLOW_REMOTE_AI', '').strip().lower() in ('1', 'true', 'yes', 'on')

STORY_STYLES: dict[str, dict[str, str]] = {
    'story': {
        'label': 'Story Arc',
        'guide': 'Tell one grounded mini-story with a real situation, rising tension, a decisive turning point, and a satisfying payoff.',
    },
    'mystery': {
        'label': 'Mystery',
        'guide': 'Open with an unsettling anomaly or unexplained fact, lay out 2-3 real clues in order, raise the stakes, then reveal the best explanation or haunting open question.',
    },
    'explainer': {
        'label': 'How It Works',
        'guide': 'Start with a counterintuitive observation, explain the exact step-by-step cause-and-effect mechanism using simple everyday analogies, and land on one crisp takeaway.',
    },
    'listicle': {
        'label': 'Top Points',
        'guide': 'State why the list matters in the hook, deliver distinct specific points ordered from relatable to surprising (no padding or duplicates), and end with the single action to take first.',
    },
    'myth': {
        'label': 'Myth vs Fact',
        'guide': 'Challenge a common belief head-on, show why most people believe it, present the concrete evidence or logic that flips it, and give the practical rule to remember.',
    },
    'motivation': {
        'label': 'Mindset',
        'guide': 'Name a real daily friction people feel, expose the hidden trap behind it, walk through one concrete shift with a vivid mental picture, and end on a grounded, believable resolve (no cheesy slogans).',
    },
    'history': {
        'label': 'History',
        'guide': 'Drop straight into a pivotal moment with concrete stakes (place, time, decision), trace what triggered it, show the surprising consequence, and connect why it still matters now.',
    },
    'comedy': {
        'label': 'Relatable',
        'guide': 'Open with a painfully specific everyday moment, escalate it logically step by step with dry wit and sharp timing, and hit an unexpected punchline at the end.',
    },
}

TONES: dict[str, str] = {
    'gripping': 'gripping, vivid, and suspenseful without exaggerating',
    'conversational': 'natural, warm, and conversational like explaining to a sharp friend',
    'documentary': 'calm, authoritative, factual documentary narration',
    'urgent': 'crisp, punchy, high-stakes pacing with short rhythmic sentences',
    'calm': 'thoughtful, reflective, steady pacing with clean breathing room',
    'funny': 'dry, observant, witty, and grounded without forced jokes',
}

_BANNED_CLICHES = (
    "in today's fast-paced world",
    'in a world where',
    'have you ever wondered',
    "let's dive in",
    'buckle up',
    'picture this:',
    'in conclusion',
    'don’t forget to like and subscribe',
    "don't forget to like and subscribe",
)


class Busy(Exception):
    """Too many scripts being written for this account right now."""


class NoModel(Exception):
    """No AI writer is currently reachable."""


_lock = threading.Lock()
_jobs: dict[str, dict[str, Any]] = {}
_runs: dict[str, list[float]] = {}


def scene_count_for(seconds: int) -> int:
    if seconds <= 18:
        return 3
    if seconds <= 35:
        return 4
    if seconds <= 50:
        return 5
    if seconds <= 70:
        return 6
    return 8


def _roles_for(count: int) -> list[str]:
    if count <= 3:
        return ['Hook', 'Core Turn', 'Payoff']
    if count == 4:
        return ['Hook', 'Setup', 'Turning Point', 'Payoff']
    if count == 5:
        return ['Hook', 'Setup', 'Escalation', 'Turning Point', 'Payoff']
    if count == 6:
        return ['Hook', 'Setup', 'Evidence', 'Escalation', 'Twist', 'Payoff']
    roles = ['Hook', 'Setup']
    middle = max(1, count - 4)
    for i in range(middle):
        roles.append(f'Beat {i + 1}')
    roles.extend(['Turning Point', 'Payoff'])
    return roles[:count]


def normalize(description: str, seconds: int | None) -> tuple[str, int]:
    text = ' '.join(str(description or '').split())[:4000]
    if len(text) < 4:
        raise ValueError('Describe the video you want, for example "a 30-second video on three money habits".')
    if seconds is None:
        match = re.search(r'\b(\d{1,3})\s*(?:-\s*)?(s|sec|secs|second|seconds|min|minute|minutes)\b', text, re.I)
        seconds = 30
        if match:
            value = int(match.group(1))
            seconds = value * 60 if match.group(2).lower().startswith('m') else value
    seconds = min(LENGTHS, key=lambda n: abs(n - int(seconds)))
    return text, seconds


def normalize_options(
    *,
    style: str = 'story',
    tone: str = 'gripping',
    language: str = 'English',
    mode: str = 'generate',
) -> dict[str, str]:
    clean_style = str(style or 'story').strip().lower()
    if clean_style not in STORY_STYLES:
        clean_style = 'story'
    clean_tone = str(tone or 'gripping').strip().lower()
    if clean_tone not in TONES:
        clean_tone = 'gripping'
    clean_lang = ' '.join(str(language or 'English').split())[:40] or 'English'
    clean_mode = 'rewrite' if str(mode or '').strip().lower() == 'rewrite' else 'generate'
    return {
        'style': clean_style,
        'tone': clean_tone,
        'language': clean_lang,
        'mode': clean_mode,
    }


def prompt_for(
    description: str,
    seconds: int,
    *,
    style: str = 'story',
    tone: str = 'gripping',
    language: str = 'English',
    mode: str = 'generate',
    retry_feedback: str = '',
) -> str:
    words = int(seconds * WORDS_PER_SECOND)
    lo = max(16, int(words * 0.85))
    hi = int(words * 1.15) + 6
    n_scenes = scene_count_for(seconds)
    roles = _roles_for(n_scenes)
    style_info = STORY_STYLES.get(style, STORY_STYLES['story'])
    tone_desc = TONES.get(tone, TONES['gripping'])
    is_rewrite = mode == 'rewrite'

    task_line = (
        'Rewrite and elevate the creator’s rough draft into a tight, logical, compelling faceless short video storyline. Keep the core meaning and facts, cut fluff and repetition, fix awkward pacing, and strengthen the arc.\n'
        if is_rewrite
        else 'Write a tight, logical, compelling faceless short video storyline from the creator’s request.\n'
    )
    lang_rule = (
        f'Write title, hook, and every scene narration in {language}. '
        'ALWAYS write visual_anchor and every scene visual in clear English so the image generator understands them.\n'
    )
    role_plan = ', '.join(f'Scene {i + 1} ({role})' for i, role in enumerate(roles))
    retry_block = f'\nCRITICAL FIX FROM PREVIOUS DRAFT: {retry_feedback}\n' if retry_feedback else ''

    return (
        f'{task_line}'
        f'Request: {json.dumps(description, ensure_ascii=False)}\n'
        f'Format: {style_info["label"]} — {style_info["guide"]}\n'
        f'Tone: {tone_desc}.\n'
        f'Target length: {seconds} seconds, so hook + narration together MUST be about {words} words (strict range {lo}–{hi} words).\n'
        f'Exact structure ({n_scenes} scenes): {role_plan}.\n'
        f'{lang_rule}'
        'Quality rules:\n'
        '- Make every sentence follow logically from the previous one using real cause-and-effect transitions (because, but, so, then, yet).\n'
        '- Be concrete, specific, and believable. Never invent fake statistics, fake quotes, or unverified claims as absolute fact.\n'
        '- If a topic is speculative or debated, frame it honestly ("researchers suggest", "one theory says").\n'
        '- Avoid generic AI clichés: never say "in today\'s fast-paced world", "have you ever wondered", "let\'s dive in", "in conclusion", "buckle up", or "like and subscribe".\n'
        '- Plain spoken sentences only inside narration: NO headings, NO bullet labels, NO emojis, NO hashtags, NO stage directions.\n'
        '- Scene 1 narration IS the hook (one short, scroll-stopping concrete line).\n'
        '- visual_anchor: 1 short English phrase (8–18 words) defining the consistent setting, era, subject, and lighting across ALL scenes.\n'
        '- Each scene visual: 1 concrete English camera shot (12–22 words: visible objects, action, framing, lighting). NO text, letters, logos, or captions in the image.\n'
        f'{retry_block}'
        'Return STRICT JSON ONLY with this exact shape:\n'
        '{"title":"short title","visual_anchor":"shared setting/subject/lighting in English","scenes":[{"role":"Hook","narration":"exact spoken words","visual":"concrete English shot description"}]}'
    )


def _clean_line(value: Any, limit: int) -> str:
    s = re.sub(r'[*_#`]+', '', ' '.join(str(value or '').split()))
    s = re.sub(r'\[[^\]]{1,60}\]', '', s)
    return re.sub(r'\s+', ' ', s).strip()[:limit]


def _extract_json_dict(raw: str) -> dict[str, Any] | None:
    text = str(raw or '').strip()
    if text.startswith('```'):
        text = re.sub(r'^```[a-zA-Z]*\s*', '', text)
        text = re.sub(r'\s*```$', '', text)
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except (TypeError, json.JSONDecodeError):
        pass
    start = text.find('{')
    end = text.rfind('}')
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(text[start:end + 1])
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def parse(
    raw: str,
    seconds: int,
    *,
    style: str = 'story',
    tone: str = 'gripping',
    language: str = 'English',
) -> dict[str, Any] | None:
    data = _extract_json_dict(raw)
    if not data:
        return None

    visual_anchor = _clean_line(data.get('visual_anchor'), 220)
    raw_scenes = data.get('scenes')
    scenes: list[dict[str, str]] = []
    if isinstance(raw_scenes, list) and raw_scenes:
        roles = _roles_for(len(raw_scenes))
        for idx, item in enumerate(raw_scenes[:10]):
            if not isinstance(item, dict):
                continue
            narration = _clean_line(item.get('narration') or item.get('text') or item.get('line'), 700)
            visual = _clean_line(item.get('visual') or item.get('image_prompt') or item.get('scene'), 320)
            role = _clean_line(item.get('role'), 32) or roles[idx]
            if narration:
                scenes.append({'role': role, 'narration': narration, 'visual': visual})

    if scenes:
        hook = _clean_line(data.get('hook'), 200) or scenes[0]['narration'][:200]
        if len(scenes) >= 2:
            # Keep hook separated as scene 1 and body as remaining scenes when hook matches scene 1.
            first_norm = re.sub(r'[^a-z0-9]+', '', scenes[0]['narration'].lower())[:28]
            hook_norm = re.sub(r'[^a-z0-9]+', '', hook.lower())[:28]
            body_scenes = scenes[1:] if (first_norm and hook_norm and (first_norm in hook_norm or hook_norm in first_norm)) else scenes
            script = ' '.join(s['narration'] for s in body_scenes).strip()
        else:
            script = scenes[0]['narration']
            hook = _clean_line(data.get('hook'), 200)
    else:
        hook = _clean_line(data.get('hook'), 200)
        script = _clean_line(data.get('script'), 4000)

    if not script or len(script.split()) < 8:
        return None

    combined = f'{hook} {script}'.strip() if (hook and not script.lower().startswith(hook.lower()[:24])) else script
    words = len(combined.split())
    return {
        'title': _clean_line(data.get('title'), 120),
        'hook': hook,
        'script': script,
        'visual_anchor': visual_anchor,
        'scenes': scenes,
        'story_style': style,
        'tone': tone,
        'language': language,
        'seconds': seconds,
        'words': words,
        'estimated_seconds': max(2, round(words / WORDS_PER_SECOND)),
    }


def _quality_feedback(result: dict[str, Any], seconds: int) -> str:
    target_words = int(seconds * WORDS_PER_SECOND)
    min_words = max(14, int(target_words * 0.62))
    issues: list[str] = []
    if result['words'] < min_words:
        issues.append(
            f'The previous draft was too short ({result["words"]} words). Expand it with concrete cause-and-effect details to reach about {target_words} words.'
        )
    lower = f'{result["hook"]} {result["script"]}'.lower()
    found_cliches = [c for c in _BANNED_CLICHES if c in lower]
    if found_cliches:
        issues.append(f'Remove clichés: {", ".join(found_cliches)}. Start directly with concrete tension.')
    want_scenes = scene_count_for(seconds)
    scenes = result.get('scenes') or []
    if len(scenes) < max(2, want_scenes - 1):
        issues.append(f'Provide {want_scenes} distinct scenes with specific English visual descriptions.')
    elif any(not (s.get('visual') or '').strip() for s in scenes):
        issues.append('Every scene MUST include a vivid English "visual" description (12–22 words, no text in image).')
    return ' '.join(issues)


def _ask_ollama(prompt: str, *, timeout: float) -> tuple[str, str] | None:
    model = trends.pick_model(intelligence.ollama_available_models(timeout=2.0))
    if not model:
        return None
    base = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    payload = {
        'model': model,
        'prompt': prompt,
        'stream': False,
        'think': False,
        'format': 'json',
        'options': {'temperature': 0.68, 'num_predict': 1400},
    }
    req = urllib.request.Request(
        f'{base}/api/generate',
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = str(json.load(resp).get('response') or '')
    return raw, f'ollama:{model}'


def _ask_pollinations(prompt: str, *, timeout: float) -> tuple[str, str] | None:
    if not remote_ai_allowed():
        return None
    model = (os.environ.get('CLIPPER_SCRIPT_MODEL') or 'openai').strip()
    payload = {
        'model': model,
        'messages': [
            {
                'role': 'system',
                'content': 'You are a sharp short-form documentary and story writer. Return ONLY valid JSON matching the user schema.',
            },
            {'role': 'user', 'content': prompt},
        ],
        'temperature': 0.72,
    }
    req = urllib.request.Request(
        POLLINATIONS_OPENAI_URL,
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json', 'User-Agent': 'CLIPEX/1.0'},
    )
    with urllib.request.urlopen(req, timeout=min(timeout, 90.0)) as resp:
        doc = json.load(resp)
    choices = doc.get('choices') or []
    content = ''
    if choices and isinstance(choices[0], dict):
        content = str((choices[0].get('message') or {}).get('content') or '')
    if not content.strip():
        return None
    actual_model = str(doc.get('model') or model).strip()
    return content, f'pollinations:{actual_model}'


def ask_model(
    description: str,
    seconds: int,
    *,
    style: str = 'story',
    tone: str = 'gripping',
    language: str = 'English',
    mode: str = 'generate',
    timeout: float = AI_TIMEOUT,
) -> tuple[dict[str, Any] | None, str]:
    opts = normalize_options(style=style, tone=tone, language=language, mode=mode)
    last_model = ''
    best_result: dict[str, Any] | None = None
    best_model = ''
    providers = (_ask_ollama, _ask_pollinations)

    for provider in providers:
        retry_feedback = ''
        for attempt in range(2):
            prompt = prompt_for(
                description,
                seconds,
                style=opts['style'],
                tone=opts['tone'],
                language=opts['language'],
                mode=opts['mode'],
                retry_feedback=retry_feedback,
            )
            try:
                answer = provider(prompt, timeout=timeout)
            except Exception:
                break
            if answer is None:
                break
            raw, model_label = answer
            last_model = model_label
            parsed = parse(raw, seconds, style=opts['style'], tone=opts['tone'], language=opts['language'])
            if parsed is None:
                retry_feedback = 'Return valid JSON with title, visual_anchor, and scenes array (each with role, narration, visual).'
                continue
            if best_result is None or parsed['words'] > best_result['words']:
                best_result = parsed
                best_model = model_label
            issues = _quality_feedback(parsed, seconds)
            if not issues or attempt == 1:
                return parsed, model_label
            retry_feedback = issues
        if best_result is not None:
            return best_result, best_model

    if not last_model:
        raise NoModel(
            'Could not reach an AI writer (local Ollama is off and the free online writer could not be reached). '
            'Check your internet or start Ollama, then try again.'
        )
    return best_result, best_model or last_model


def _view(job: dict[str, Any]) -> dict[str, Any]:
    return {
        k: job.get(k)
        for k in (
            'id', 'description', 'seconds', 'story_style', 'tone', 'language', 'mode',
            'status', 'error', 'result', 'model', 'created_at', 'finished_at',
        )
    }


def _prune(now: float) -> None:
    for job_id, job in list(_jobs.items()):
        if now - job['created_at'] > JOB_TTL:
            _jobs.pop(job_id, None)
    for owner, runs in list(_runs.items()):
        _runs[owner] = [t for t in runs if now - t < 3600]


def start(
    owner: str,
    description: str,
    seconds: int | None = None,
    *,
    style: str = 'story',
    tone: str = 'gripping',
    language: str = 'English',
    mode: str = 'generate',
    runner: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    text, length = normalize(description, seconds)
    opts = normalize_options(style=style, tone=tone, language=language, mode=mode)
    now = time.time()
    with _lock:
        _prune(now)
        if len([j for j in _jobs.values() if j['owner'] == owner and j['status'] == 'working']) >= MAX_ACTIVE_PER_OWNER:
            raise Busy('Wait for the script that is being written to finish.')
        if len(_runs.get(owner, [])) >= MAX_RUNS_PER_HOUR:
            raise Busy(f'You can have {MAX_RUNS_PER_HOUR} scripts written an hour. Try again later.')
        job_id = uuid.uuid4().hex
        job = {
            'id': job_id,
            'owner': owner,
            'description': text,
            'seconds': length,
            'story_style': opts['style'],
            'tone': opts['tone'],
            'language': opts['language'],
            'mode': opts['mode'],
            'status': 'working',
            'error': None,
            'result': None,
            'model': None,
            'created_at': now,
            'finished_at': None,
        }
        _jobs[job_id] = job
        _runs.setdefault(owner, []).append(now)
    if runner is not None:
        runner(job_id)
    else:
        threading.Thread(target=run_job, args=(job_id,), name=f'script-{job_id[:8]}', daemon=True).start()
    return _view(job)


def run_job(job_id: str, *, ask: Callable[..., tuple[dict[str, Any] | None, str]] = ask_model) -> None:
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            return
        description = job['description']
        seconds = job['seconds']
        style = job.get('story_style') or 'story'
        tone = job.get('tone') or 'gripping'
        language = job.get('language') or 'English'
        mode = job.get('mode') or 'generate'
    try:
        if ask is ask_model:
            result, model = ask_model(description, seconds, style=style, tone=tone, language=language, mode=mode)
        else:
            result, model = ask(description, seconds)
        if not result:
            raise ValueError('The AI writer did not return a usable storyline. Try adding a bit more detail.')
        fields = {'status': 'done', 'result': result, 'model': model}
    except (NoModel, ValueError) as exc:
        fields = {'status': 'error', 'error': str(exc)}
    except Exception:
        fields = {'status': 'error', 'error': 'The AI writer did not answer in time. Try again in a minute.'}
    with _lock:
        if job_id in _jobs:
            _jobs[job_id].update(fields, finished_at=time.time())


def get_job(owner: str, job_id: str) -> dict[str, Any]:
    with _lock:
        job = _jobs.get(job_id)
        if not job or job['owner'] != owner:
            raise KeyError(job_id)
        return _view(job)


def _reset_for_tests() -> None:
    with _lock:
        _jobs.clear()
        _runs.clear()
