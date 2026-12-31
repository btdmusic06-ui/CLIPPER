import { NextResponse } from 'next/server';
import { readBoundedBody } from '../../lib/boundedBody';
import { refuseTranslate, TRANSLATE_BODY_LIMIT } from '../../lib/translateGuard';

const SEP = '\n\n[[CLIPEX_SEP]]\n\n';
const SEP_SPLIT = /\s*\[\[\s*CLIPEX_SEP\s*\]\]\s*/i;
const LANG_RE = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;
const MAX_ITEMS = 50;
const MAX_ITEM_CHARS = 1000;
const MAX_TOTAL_CHARS = 8000;
const MAX_CACHE_ENTRIES = 6000;

const cache = new Map<string, string>();

function cacheGet(target: string, text: string): string | undefined {
  return cache.get(`${target}\0${text}`);
}

function cacheSet(target: string, text: string, value: string): void {
  const key = `${target}\0${text}`;
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

async function fetchGoogleApi(texts: string[], target: string, apiKey: string): Promise<string[]> {
  const resp = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: texts, source: 'en', target, format: 'text' }),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`google_api_${resp.status}`);
  const data = (await resp.json()) as { data?: { translations?: Array<{ translatedText?: string }> } };
  const items = data?.data?.translations;
  if (!Array.isArray(items) || items.length !== texts.length) throw new Error('google_api_shape');
  return items.map((item, idx) => (typeof item?.translatedText === 'string' && item.translatedText.trim() ? item.translatedText.trim() : texts[idx]!));
}

async function fetchLibreTranslate(text: string, target: string, endpoint: string): Promise<string> {
  const base = endpoint.replace(/\/+$/, '');
  const resp = await fetch(`${base}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, source: 'en', target: target.split('-')[0], format: 'text' }),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`libre_${resp.status}`);
  const data = (await resp.json()) as { translatedText?: string };
  if (typeof data?.translatedText !== 'string' || !data.translatedText.trim()) throw new Error('libre_empty');
  return data.translatedText.trim();
}

async function fetchGoogle(text: string, target: string): Promise<string> {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: 'en',
    tl: target,
    dt: 't',
    q: text,
  });
  const resp = await fetch(`https://translate.googleapis.com/translate_a/single?${params.toString()}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`google_${resp.status}`);
  const data = (await resp.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error('google_bad_shape');
  return data[0]
    .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
    .join('');
}

async function fetchMyMemory(text: string, target: string): Promise<string> {
  const params = new URLSearchParams({
    q: text,
    langpair: `en|${target}`,
  });
  const resp = await fetch(`https://api.mymemory.translated.net/get?${params.toString()}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) throw new Error(`mymemory_${resp.status}`);
  const data = (await resp.json()) as { responseData?: { translatedText?: string } };
  const out = data?.responseData?.translatedText;
  if (typeof out !== 'string' || !out.trim()) throw new Error('mymemory_empty');
  return out.trim();
}

async function translateSingle(text: string, target: string): Promise<string> {
  const libreUrl = process.env.LIBRETRANSLATE_URL?.trim();
  if (libreUrl) {
    try {
      return await fetchLibreTranslate(text, target, libreUrl);
    } catch {
      /* fall through */
    }
  }
  try {
    const out = (await fetchGoogle(text, target)).trim();
    if (out) return out;
  } catch {
    /* fall through */
  }
  try {
    const out = (await fetchMyMemory(text, target)).trim();
    if (out) return out;
  } catch {
    /* return original */
  }
  return text;
}

export async function POST(request: Request) {
  const refused = refuseTranslate(request);
  if (refused) {
    return NextResponse.json({ error: refused === 429 ? 'Too many translation requests' : 'Cross-origin request rejected' }, { status: refused });
  }
  const raw = await readBoundedBody(request, TRANSLATE_BODY_LIMIT);
  if (!raw) return NextResponse.json({ error: 'Translation batch too large' }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const target = (body as { target?: unknown })?.target;
  const rawTexts = (body as { texts?: unknown })?.texts;
  if (typeof target !== 'string' || !LANG_RE.test(target)) {
    return NextResponse.json({ error: 'Invalid target language' }, { status: 400 });
  }
  if (!Array.isArray(rawTexts) || rawTexts.length === 0 || rawTexts.length > MAX_ITEMS) {
    return NextResponse.json({ error: 'Invalid text batch' }, { status: 400 });
  }
  const texts: string[] = [];
  let total = 0;
  for (const item of rawTexts) {
    if (typeof item !== 'string' || item.length > MAX_ITEM_CHARS) {
      return NextResponse.json({ error: 'Invalid text item' }, { status: 400 });
    }
    total += item.length;
    if (total > MAX_TOTAL_CHARS) {
      return NextResponse.json({ error: 'Translation batch too large' }, { status: 413 });
    }
    texts.push(item);
  }

  if (target === 'en') {
    return NextResponse.json({ translations: texts });
  }

  const result = [...texts];
  const uncachedIndexes: number[] = [];
  const uncachedTexts: string[] = [];
  texts.forEach((text, idx) => {
    if (!text.trim()) return;
    const hit = cacheGet(target, text);
    if (hit !== undefined) {
      result[idx] = hit;
    } else {
      uncachedIndexes.push(idx);
      uncachedTexts.push(text);
    }
  });

  if (uncachedTexts.length > 0) {
    let translated: string[] | null = null;
    const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
    if (apiKey) {
      try {
        translated = await fetchGoogleApi(uncachedTexts, target, apiKey);
      } catch {
        translated = null;
      }
    }
    if (!translated && uncachedTexts.length === 1) {
      translated = [await translateSingle(uncachedTexts[0]!, target)];
    }
    if (!translated) {
      try {
        const joined = await fetchGoogle(uncachedTexts.join(SEP), target);
        const parts = joined.split(SEP_SPLIT).map((p) => p.trim());
        if (parts.length === uncachedTexts.length && parts.every((p) => p.length > 0)) {
          translated = parts;
        }
      } catch {
        translated = null;
      }
    }
    if (!translated) {
      translated = new Array<string>(uncachedTexts.length);
      let cursor = 0;
      const workers = Array.from({ length: Math.min(4, uncachedTexts.length) }, async () => {
        while (cursor < uncachedTexts.length) {
          const i = cursor++;
          translated![i] = await translateSingle(uncachedTexts[i]!, target);
        }
      });
      await Promise.all(workers);
    }
    uncachedIndexes.forEach((origIdx, i) => {
      const value = translated![i] || uncachedTexts[i]!;
      cacheSet(target, uncachedTexts[i]!, value);
      result[origIdx] = value;
    });
  }

  return NextResponse.json(
    { translations: result },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
