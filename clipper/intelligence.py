"""Engine 2 & 3 helpers — calibrated scoring, optional Ollama/Qwen reranking, and face-aware reframing."""
from __future__ import annotations

import json
import math
import os
import re
import urllib.request
from typing import Any

HOOK_RE = re.compile(
    r'\b(why|how|never|secret|mistake|because|imagine|stop|truth|actually|wait|most people|nobody|here\'s|biggest|fastest|warning|watch|listen)\b',
    re.I,
)
ARC_RE = re.compile(
    r'\b(but|however|so|therefore|then|because|which means|result|finally|instead|turned out|lesson|takeaway)\b',
    re.I,
)
FILLER_WORDS = {'um', 'uh', 'erm', 'hmm', 'uhh', 'umm', 'ah', 'like', 'basically', 'literally'}
EMOTION_RE = re.compile(
    r'\b(love|hate|crazy|insane|amazing|terrible|breakthrough|shocking|critical|essential|instant|massive|finally|proud|scared|game-changer)\b|[!?]',
    re.I,
)


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def score_candidate(
    words: list[dict[str, Any]],
    *,
    query: str = '',
    visual_confidence: float | None = None,
) -> dict[str, Any]:
    """Compute calibrated, explainable clip subscores aligned with CLIPPER's weighting spec.

    Weights: hook 25, story 20, pacing 15, clarity 15, visual 10, relevance 10, audio 5.
    Never produces random or fabricated numbers.
    """
    if not words:
        return {
            'score': 0.0,
            'subscores': {
                'hook': 0.0, 'story': 0.0, 'pacing': 0.0, 'clarity': 0.0,
                'visual': None, 'relevance': 0.0, 'audio': 0.0,
            },
            'reasons': ['Empty transcript segment'],
            'hook_window': {'start': 0.0, 'end': 0.0, 'score': 0.0, 'label': 'None'},
            'scoring_mode': 'heuristic',
        }

    start = float(words[0]['start'])
    end = float(words[-1]['end'])
    dur = max(0.5, end - start)
    full_text = ' '.join(w['text'].strip() for w in words).strip()
    tokens = _tokenize(full_text)
    word_count = max(1, len(words))

    # Opening 4 seconds (hook window)
    hook_end_abs = min(end, start + 4.0)
    opening_words = [w for w in words if float(w['start']) <= hook_end_abs]
    opening_text = ' '.join(w['text'].strip() for w in opening_words).strip()
    opening_gap = max(0.0, float(words[0]['start']) - start)

    reasons: list[str] = []

    # 1. Hook (0-100, weight 25%)
    hook_score = 45.0
    hook_match = HOOK_RE.search(opening_text[:140])
    if hook_match:
        hook_score += 28.0
        reasons.append(f"Strong opening hook ('{hook_match.group(0).lower()}')")
    if '?' in opening_text[:140]:
        hook_score += 14.0
        reasons.append('Opens with a direct question')
    if re.search(r'\b(you|your|we)\b', opening_text[:120], re.I):
        hook_score += 8.0
    if re.search(r'\b\d+(%|x|k|m)?\b', opening_text[:120], re.I):
        hook_score += 7.0
    if opening_gap > 1.2:
        hook_score -= min(18.0, opening_gap * 8.0)
    hook_score = round(max(0.0, min(100.0, hook_score)), 1)

    # 2. Story / Completeness (0-100, weight 20%)
    story_score = 42.0
    ends_cleanly = bool(re.search(r'[.!?]["\']?$', full_text))
    if ends_cleanly:
        story_score += 22.0
        reasons.append('Clean sentence boundary')
    arc_hits = len(ARC_RE.findall(full_text))
    if arc_hits >= 1:
        story_score += min(20.0, arc_hits * 10.0)
        reasons.append('Clear narrative progression')
    # Ideal short-form window 15-45s
    if 15.0 <= dur <= 45.0:
        story_score += 16.0
    elif 8.0 <= dur <= 60.0:
        story_score += 8.0
    story_score = round(max(0.0, min(100.0, story_score)), 1)

    # 3. Pacing / Engagement (0-100, weight 15%)
    wps = word_count / dur
    # Ideal conversational pace ~2.2 to 3.4 words/sec
    pace_delta = abs(wps - 2.75)
    pacing_score = max(20.0, 95.0 - pace_delta * 26.0)
    gaps = [max(0.0, float(words[i + 1]['start']) - float(words[i]['end'])) for i in range(len(words) - 1)]
    long_pauses = sum(1 for g in gaps if g >= 1.2)
    dead_air_s = sum(g for g in gaps if g >= 0.7)
    pacing_score -= min(25.0, long_pauses * 8.0)
    pacing_score = round(max(0.0, min(100.0, pacing_score)), 1)
    if 2.0 <= wps <= 3.6 and long_pauses == 0:
        reasons.append(f'Steady pacing ({wps:.1f} words/s)')

    # 4. Clarity & Emotion (0-100, weight 15%)
    filler_count = sum(1 for tok in tokens if tok in FILLER_WORDS)
    filler_ratio = filler_count / max(1, len(tokens))
    unique_ratio = len(set(tokens)) / max(1, len(tokens))
    emotion_hits = len(EMOTION_RE.findall(full_text))
    clarity_score = 72.0 - min(35.0, filler_ratio * 220.0) + min(15.0, unique_ratio * 20.0) + min(13.0, emotion_hits * 4.5)
    clarity_score = round(max(0.0, min(100.0, clarity_score)), 1)
    if filler_count > 0:
        reasons.append(f'{filler_count} filler word(s) detected (eligible for cleanup)')

    # 5. Visual (0-100, weight 10%) — real confidence when provided, neutral baseline when not yet analyzed
    visual_sub: float | None = None
    if visual_confidence is not None and math.isfinite(visual_confidence):
        visual_sub = round(max(0.0, min(100.0, 35.0 + 65.0 * float(visual_confidence))), 1)
        if visual_confidence >= 0.6:
            reasons.append(f'Active subject tracked ({int(round(visual_confidence * 100))}% of frames)')
    visual_eff = visual_sub if visual_sub is not None else 55.0

    # 6. Relevance (0-100, weight 10%)
    q_tokens = set(_tokenize(query))
    if q_tokens:
        t_set = set(tokens)
        overlap = len(q_tokens & t_set) / len(q_tokens)
        # Bonus for exact phrase match
        phrase_bonus = 0.15 if query.strip().lower() in full_text.lower() else 0.0
        rel_ratio = min(1.0, overlap + phrase_bonus)
        relevance_score = round(rel_ratio * 100.0, 1)
        if overlap > 0:
            reasons.append(f'Matches query ({int(round(overlap * 100))}% term overlap)')
    else:
        relevance_score = round(min(100.0, 55.0 + unique_ratio * 35.0), 1)

    # 7. Audio density (0-100, weight 5%)
    speech_time = sum(max(0.0, float(w['end']) - float(w['start'])) for w in words)
    speech_density = min(1.0, speech_time / dur)
    dead_ratio = min(1.0, dead_air_s / dur)
    audio_score = round(max(0.0, min(100.0, 45.0 + speech_density * 55.0 - dead_ratio * 45.0)), 1)
    if dead_air_s >= 1.0:
        reasons.append(f'{dead_air_s:.1f}s dead-air detected (removable)')

    total = round(
        0.25 * hook_score
        + 0.20 * story_score
        + 0.15 * pacing_score
        + 0.15 * clarity_score
        + 0.10 * visual_eff
        + 0.10 * relevance_score
        + 0.05 * audio_score,
        2,
    )

    hook_label = 'Strong hook' if hook_score >= 70 else ('Solid opener' if hook_score >= 55 else 'Opening')
    return {
        'score': total,
        'subscores': {
            'hook': hook_score,
            'story': story_score,
            'pacing': pacing_score,
            'clarity': clarity_score,
            'visual': visual_sub,
            'relevance': relevance_score,
            'audio': audio_score,
        },
        'reasons': reasons[:5] or ['Balanced transcript segment'],
        'hook_window': {
            'start': 0.0,
            'end': round(min(4.0, dur), 2),
            'score': hook_score,
            'label': hook_label,
        },
        'scoring_mode': 'heuristic',
    }


def semantic_scores(texts, query, embed):
    vectors = embed([query] + texts)
    if len(vectors) != len(texts) + 1:
        raise ValueError('Embedding count mismatch')

    def cosine(a, b):
        if len(a) != len(b) or not a:
            raise ValueError('Embedding dimension mismatch')
        den = math.sqrt(sum(x * x for x in a) * sum(x * x for x in b))
        return max(0, min(1, sum(x * y for x, y in zip(a, b)) / den)) if den else 0

    return [cosine(vectors[0], v) for v in vectors[1:]]


def ollama_available_models(timeout: float = 1.5) -> list[str]:
    base = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    try:
        with urllib.request.urlopen(f'{base}/api/tags', timeout=timeout) as resp:
            payload = json.load(resp)
        return [m.get('name', '') for m in payload.get('models', []) if m.get('name')]
    except Exception:
        return []


def ollama_embed(texts):
    base = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    model = os.environ.get('CLIPPER_EMBED_MODEL', 'nomic-embed-text')
    req = urllib.request.Request(
        f'{base}/api/embed',
        data=json.dumps({'model': model, 'input': texts}).encode(),
        headers={'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.load(response)['embeddings']


def ollama_rerank_clips(clips: list[dict[str, Any]], query: str = '', *, timeout: float | None = None) -> list[dict[str, Any]]:
    """Optional non-blocking local Ollama/Qwen reranking. Falls back silently on any error."""
    if not clips:
        return clips
    if timeout is None:
        try:
            timeout = float(os.environ.get('CLIPPER_OLLAMA_TIMEOUT', '20'))
        except ValueError:
            timeout = 20.0
    models = ollama_available_models(timeout=1.5)
    if not models:
        return clips
    preferred = os.environ.get('CLIPPER_OLLAMA_MODEL', '').strip()
    model = preferred if preferred and preferred in models else next(
        (m for m in models if 'qwen' in m.lower() and 'embed' not in m.lower()),
        next((m for m in models if 'embed' not in m.lower()), ''),
    )
    if not model:
        return clips

    top_n = clips[:6]
    snippets = []
    for idx, c in enumerate(top_n):
        text = ' '.join(w['text'].strip() for w in c.get('words', []))[:420]
        snippets.append({'id': idx, 'text': text})

    prompt = (
        'Score each video transcript clip from 0 to 100 for hook strength, clarity, and relevance'
        + (f' to query "{query}"' if query else '')
        + '. Return JSON ONLY as {"scores":[{"id":0,"score":75,"reason":"short reason"}]}.\n'
        + json.dumps(snippets)
    )
    base = os.environ.get('CLIPPER_OLLAMA_URL', 'http://127.0.0.1:11434').rstrip('/')
    payload = {
        'model': model,
        'prompt': prompt,
        'stream': False,
        'think': False,
        'format': 'json',
        'options': {'temperature': 0.1, 'num_predict': 256},
    }
    try:
        req = urllib.request.Request(
            f'{base}/api/generate',
            data=json.dumps(payload).encode(),
            headers={'Content-Type': 'application/json'},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = json.load(resp).get('response', '')
        parsed = json.loads(raw)
        items = parsed.get('scores') if isinstance(parsed, dict) else None
        if not isinstance(items, list):
            return clips
        by_id = {}
        for item in items:
            if isinstance(item, dict) and isinstance(item.get('id'), int) and isinstance(item.get('score'), (int, float)):
                s = max(0.0, min(100.0, float(item['score'])))
                by_id[item['id']] = (s, str(item.get('reason') or '').strip()[:140])
        for idx, c in enumerate(top_n):
            if idx in by_id:
                llm_score, reason = by_id[idx]
                c['ollama_score'] = round(llm_score, 1)
                c['ollama_model'] = model
                c['scoring_mode'] = f'heuristic+ollama:{model}'
                base_score = float(c.get('score', 50.0))
                c['score'] = round(0.65 * base_score + 0.35 * llm_score, 2)
                if reason:
                    c.setdefault('reasons', [])
                    if reason not in c['reasons']:
                        c['reasons'].append(f'Qwen: {reason}')
    except Exception:
        return clips

    return sorted(clips, key=lambda c: -float(c.get('rank', c.get('score', 0.0))))


def face_samples(video, start, end):
    import cv2
    cap = cv2.VideoCapture(str(video))
    width = cap.get(cv2.CAP_PROP_FRAME_WIDTH)
    height = cap.get(cv2.CAP_PROP_FRAME_HEIGHT)
    detector = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
    samples = []
    previous = width / 2
    try:
        t = start
        while t < end:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            ok, frame = cap.read()
            if not ok:
                break
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = detector.detectMultiScale(gray, 1.1, 5, minSize=(30, 30))
            if len(faces):
                x, y, w, h = max(faces, key=lambda f: f[2] * f[3] / (1 + abs(f[0] + f[2] / 2 - previous) / max(width, 1)))
                previous = float(x + w / 2)
            samples.append({'time': t - start, 'center_x': previous})
            t += 0.5
    finally:
        cap.release()
    return samples, width, height


def crop_expression(path, source_width, scaled_width, output_width=1080):
    if not path or source_width <= 0:
        return '(in_w-out_w)/2'
    points = [
        (float(p['time']), max(0, min(scaled_width - output_width, float(p['x']) * scaled_width / source_width)))
        for p in path
    ]
    expr = f'{points[-1][1]:.3f}'
    for (a, x), (b, y) in reversed(list(zip(points, points[1:]))):
        if b > a:
            expr = f'if(lt(t,{b:.3f}),{x:.3f}+({y - x:.3f})*clip((t-{a:.3f})/{b - a:.3f},0,1),{expr})'
    return expr
