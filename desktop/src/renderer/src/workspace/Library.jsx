import {RecipeLibrary,recipeCategories,recipeTabs} from './RecipeLibrary';
import React, { useEffect, useRef, useState } from 'react';
import {
  Button,
  Icon,
  Search,
  Select,
  Toggle,
  Wave,
  dragData,
  useSize,
  useStudio,
} from './ui';
import {
  effectCats,
  EFFECT_PRESETS,
  EFFECT_BY_ID,
  filterCats,
  FILTER_PRESETS,
  lookups,
  templates,
  templateCats,
  transitionCats,
  TRANSITION_PRESETS,
  TRANSITION_BY_ID,
  stock,
  textStyleCats,
  TEXT_STYLE_PRESETS,
  TEXT_STYLE_BY_ID,
  CAPTION_STYLE_PRESETS,
  CAPTION_STYLE_BY_ID,
  CAPTION_ANIMATIONS,
  captionStyleCats,
  STICKER_PRESETS,
  STICKER_BY_ID,
  stickerCats,
  stickerThumbUrl,
  languages,
  time,
  finish,
  ANIMATION_PRESETS,
  animationCats,
  OVERLAY_PRESETS,
  OVERLAY_BY_ID,
  overlayCats,
  overlayThumbUrl,
  MASK_PRESETS,
  MASK_BY_ID,
  maskCats,
  TEXT_TEMPLATE_PRESETS,
  TEXT_TEMPLATE_BY_ID,
  textTemplateCats,
  AUDIO_SFX_PRESETS,
  AUDIO_SFX_BY_ID,
  audioSfxCats,
  sfxObjectUrl,
  COLOR_GRADE_PRESETS,
  COLOR_GRADE_BY_ID,
  colorGradeCats,
} from './model';

export const tools = [
  ['Media', 'Clapperboard'],
  ['Audio', 'Music2'],
  ['Text', 'Type'],
  ['Stickers', 'Sticker'],
  ['Effects', 'Sparkles'],
  ['Transitions', 'BetweenVerticalStart'],
  ['Captions', 'Captions'],
  ['Filters', 'Blend'],
  ['Templates', 'LayoutTemplate'],
  ['Animations', 'Zap'],
  ['Overlays', 'Layers'],
  ['Masks', 'Scan'],
  ['Adjust', 'SlidersHorizontal'],
];

const PAGE = 54;
const overlayThumbCache = new Map();

function cachedOverlayThumb(id) {
  if (overlayThumbCache.has(id)) return overlayThumbCache.get(id);
  const url = overlayThumbUrl(id);
  overlayThumbCache.set(id, url);
  return url;
}

function Windowed({ items, render, className }) {
  const [count, setCount] = useState(PAGE);
  const more = useRef(null);
  const stamp = items.length + ':' + (items[0]?.id || items[0]?.name || items[0] || '') + ':' + (items.at(-1)?.id || items.at(-1)?.name || items.at(-1) || '');
  useEffect(() => {
    setCount(PAGE);
  }, [stamp]);
  useEffect(() => {
    const node = more.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setCount((n) => Math.min(items.length, n + PAGE));
    }, { rootMargin: '240px' });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [items.length, count]);
  const visible = items.slice(0, count);
  return (
    <>
      <div className={className}>{visible.map(render)}</div>
      {count < items.length && (
        <button type="button" className="load-more" ref={more} onClick={() => setCount((n) => Math.min(items.length, n + PAGE))}>
          Load more ({items.length - count})
        </button>
      )}
    </>
  );
}

function previewCssForText(preset) {
  if (!preset) return {};
  const style = {
    fontFamily: preset.font,
    fontWeight: preset.weight || 800,
    fontStyle: preset.italic ? 'italic' : 'normal',
    textTransform: preset.uppercase ? 'uppercase' : 'none',
    letterSpacing: preset.tracking ? preset.tracking + 'em' : undefined,
    color: preset.strokeOnly ? 'transparent' : preset.color || '#fff',
    transform: preset.skew ? 'skewX(' + Math.round(preset.skew * -55) + 'deg)' : undefined,
  };
  if (preset.gradient?.length >= 2) {
    style.backgroundImage = 'linear-gradient(180deg, ' + preset.gradient.join(', ') + ')';
    style.WebkitBackgroundClip = 'text';
    style.backgroundClip = 'text';
    style.color = 'transparent';
  }
  if (preset.strokeOnly && preset.stroke) {
    style.WebkitTextStroke = '1.25px ' + preset.stroke.color;
  } else if (preset.stroke && !preset.gradient) {
    style.WebkitTextStroke = '0.7px ' + preset.stroke.color;
  }
  if (preset.glow) {
    style.textShadow = '0 0 9px ' + preset.glow.color + ', 0 0 18px ' + preset.glow.color;
  } else if (preset.hardShadow) {
    style.textShadow = '2px 2px 0 ' + preset.hardShadow.color;
  } else if (preset.extrude) {
    style.textShadow = '1px 1px 0 ' + preset.extrude.color + ', 2px 2px 0 ' + preset.extrude.color + ', 3px 3px 0 ' + preset.extrude.color;
  } else if (preset.shadow) {
    style.textShadow = '0 2px 5px ' + preset.shadow.color;
  }
  return style;
}

function previewBoxCss(preset) {
  if (!preset?.bg) return {};
  const bg = preset.bg;
  if (bg.style === 'underline') {
    return { borderBottom: '3px solid ' + bg.color, padding: '2px 4px' };
  }
  return {
    background: bg.color,
    border: bg.border ? '1px solid ' + bg.border : undefined,
    borderLeft: bg.style === 'lower-third' && bg.accent ? '3px solid ' + bg.accent : undefined,
    borderRadius: bg.style === 'pill' ? '999px' : '4px',
    padding: '3px 7px',
  };
}

const StickerThumb = React.memo(function StickerThumb({ id }) {
  const ref = useRef(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    const node = ref.current;
    const paint = () => setUrl(stickerThumbUrl(id) || '');
    if (!node || typeof IntersectionObserver === 'undefined') {
      paint();
      return;
    }
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        paint();
        watcher.disconnect();
      }
    }, { rootMargin: '120px' });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [id]);
  return <span ref={ref} className="sticker-thumb-slot">{url ? <img src={url} alt="" draggable={false} className="sticker-thumb" /> : null}</span>;
});

const TextStyleCard = React.memo(function TextStyleCard({ preset, addTitle }) {
  return (
    <button
      type="button"
      title={preset.id}
      draggable
      onDragStart={(e) => dragData(e, 'text', preset.id)}
      onClick={() => addTitle(preset.id)}
    >
      <div className="text-style-preview">
        <span style={{ ...previewBoxCss(preset), ...previewCssForText(preset) }}>{preset.sample}</span>
      </div>
      <span>{preset.id}</span>
    </button>
  );
});

const CaptionStyleCard = React.memo(function CaptionStyleCard({ preset, active, applyCaptionStyle }) {
  return (
    <button
      type="button"
      className={'caption-preset-card ' + (active ? 'selected' : '')}
      onClick={() => applyCaptionStyle(preset.id, preset.defaultAnim)}
      title={preset.id + ' · ' + preset.defaultAnim}
    >
      <div className="caption-preset-stage">
        <span className="caption-preset-sample" style={{ ...previewBoxCss(preset), ...previewCssForText(preset) }}>
          {preset.sample}
        </span>
      </div>
      <small>{preset.id}</small>
    </button>
  );
});

const StickerCard = React.memo(function StickerCard({ sticker, addSticker }) {
  return (
    <button
      type="button"
      className="sticker-item"
      aria-label={sticker.name}
      title={sticker.name}
      draggable
      onDragStart={(e) => dragData(e, 'sticker', sticker.id)}
      onClick={() => addSticker(sticker.id)}
    >
      <StickerThumb id={sticker.id} />
      <span>{sticker.name}</span>
    </button>
  );
});

function ToolStrip() {
  const { tab, chooseTab } = useStudio(),
    ref = useRef(),
    box = useSize(ref),
    [more, expand] = useState(false);
  const hidden =
    box.w > 565
      ? []
      : box.w > 490
        ? ['Adjust']
        : box.w > 425
          ? ['Adjust', 'Stickers']
          : box.w > 372
            ? ['Adjust', 'Stickers', 'Filters', 'Masks']
            : ['Adjust', 'Stickers', 'Filters', 'Masks', 'Audio', 'Effects', 'Overlays', 'Animations'];
  const visible = tools.map(([name]) => name).filter((x) => !hidden.includes(x));
  if (hidden.includes(tab)) {
    const old = visible.splice(visible.length - 2, 1, tab);
    hidden.splice(hidden.indexOf(tab), 1, old[0]);
  }
  useEffect(() => {
    const close = (e) => {
      if (!e.composedPath().includes(ref.current)) expand(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, []);
  const item = ([name, icon]) => (
    <button
      type="button"
      className={'tool ' + (tab === name ? 'active' : '')}
      key={name}
      aria-label={name}
      aria-pressed={tab === name}
      onClick={() => {
        chooseTab(name);
        expand(false);
      }}
    >
      <Icon name={icon} size={19} />
      {name}
    </button>
  );
  return (
    <nav className="tool-strip" aria-label="Editing tools" ref={ref}>
      {tools.filter(([t]) => visible.includes(t)).map(item)}
      {hidden.length > 0 && (
        <>
          <Button
            icon="ChevronsRight"
            title="More tools"
            label="More tools"
            size={15}
            onClick={() => expand(!more)}
          />
          {more && <div className="popup tools-more">{tools.filter(([t]) => hidden.includes(t)).map(item)}</div>}
        </>
      )}
    </nav>
  );
}
function Categories({ options, value, set }) {
  const { mobile } = useStudio();
  return (
    <nav aria-label="Categories" className={'categories ' + (mobile ? 'categories-mobile' : '')}>
      {options.map((x) => (
        <button
          key={x}
          className={x === value ? 'selected' : ''}
          aria-pressed={value === x}
          onClick={() => set(x)}
        >
          {x === 'Favorites' && <Icon name="Star" size={13} />}
          {x}
        </button>
      ))}
    </nav>
  );
}
function Empty({ children, reset, label = 'Clear search' }) {
  return (
    <div className="empty small">
      <span>{children}</span>
      {reset && <Button onClick={reset}>{label}</Button>}
    </div>
  );
}
function MediaList({ category, query }) {
  const { assets, importFiles, askFiles, addMedia, showModal, project, picker, setPicker, mobile } = useStudio();
  const [sort, setSort] = useState('Recent'),
    [list, setList] = useState(false),
    [hover, over] = useState(false);
  const items = Object.values(assets)
    .filter(
      (a) =>
        !a.missing && a.name.toLowerCase().includes(query) &&
        (category === 'All' ||
          (category === 'Project' && a.remote) ||
          (category === 'Revisions' && a.revision) ||
          (category === 'Imported' && a.blob) ||
          (category === 'Images' && a.kind === 'image') ||
          (category === 'Videos' && a.kind === 'video') ||
          (category === 'Audio' && a.kind === 'audio')) &&
        (!(picker?.replace || picker?.overlay) || a.kind !== 'audio'),
    )
    .sort((a, b) => (sort === 'Name' ? a.name.localeCompare(b.name) : Number(!!b.custom) - Number(!!a.custom)));
  const used = new Set([...project.clips, ...project.layers].map((c) => c.asset));
  return (
    <div
      className={'media-grid-scroller ' + (hover ? 'dropping' : '')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          over(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) over(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        over(false);
        if (e.dataTransfer.files.length) importFiles(e.dataTransfer.files, picker);
      }}
    >
      {picker && (
        <div className="picker-note">
          <span>{picker.overlay ? 'Choose an overlay' : 'Choose replacement media'}</span>
          <Button icon="X" label="Cancel selection" onClick={() => setPicker(null)} />
        </div>
      )}
      <div className="media-actions">
        <Button icon="Plus" className="import" onClick={() => askFiles()} size={15}>
          Import
        </Button>
        <div className="grow" />
        <Button
          label={list ? 'Grid view' : 'List view'}
          icon={list ? 'Grid2X2' : 'List'}
          size={15}
          onClick={() => setList(!list)}
        />
        <Button
          icon="ArrowDownWideNarrow"
          label="Change sort order"
          size={15}
          onClick={() => setSort(sort === 'Recent' ? 'Name' : 'Recent')}
        >
          {sort}
        </Button>
      </div>
      {!items.length ? (
        <Empty reset={() => askFiles()} label="Import media">
          No media here yet
        </Empty>
      ) : (
        <div className={'tile-grid media-grid ' + (list ? 'listing' : '')}>
          {items.map((a) => (
            <div className="asset-tile" key={a.id} draggable onDragStart={(e) => dragData(e, 'media', a.id)}>
              <button
                type="button"
                className="asset-image"
                title={picker ? 'Use ' + a.name : 'Preview ' + a.name}
                onClick={() => (picker ? addMedia(a, undefined, picker) : showModal({ type: 'asset', id: a.id }))}
              >
                {a.thumb ? (
                  <img src={a.thumb} draggable={false} alt="" />
                ) : a.kind === 'video' ? (
                  <Icon name="Film" size={23} />
                ) : (
                  <Wave asset={a} />
                )}
                {a.kind !== 'image' && (
                  <small className="duration">{a.duration ? time(a.duration, false) : '…'}</small>
                )}
                {used.has(a.id) && <small className="added">Added</small>}
              </button>
              <div className="asset-label">
                <Icon
                  name={a.kind === 'audio' ? 'AudioLines' : a.kind === 'image' ? 'Image' : 'Video'}
                  size={13}
                />
                <span>{a.name}</span>
              </div>
              <Button
                className="tile-plus"
                icon="Plus"
                size={14}
                label={(picker ? 'Use ' : 'Add ') + a.name}
                onClick={() => addMedia(a, undefined, picker)}
              />
            </div>
          ))}
        </div>
      )}
      <p className="note">
        {mobile ? 'Tap a thumbnail to preview it.' : 'Drag a file onto the timeline or click + to add it.'} Imports
        stay on this device until you export a revision.
      </p>
    </div>
  );
}
function Templates({ category, query }) {
  const { putTemplate, showModal, favorites, setFavorites, dragging } = useStudio();
  const arr = templates.filter(
    (t) =>
      (query ||
        category === 'For You' ||
        (category === 'Favorites' ? favorites.includes(t.name) : t.cats.includes(category))) &&
      (t.name + ' ' + t.cats + ' ' + t.label + ' ' + (t.filter || '') + ' ' + (t.textStyle || ''))
        .toLowerCase()
        .includes(query),
  );
  return arr.length ? (
    <>
      <p className="note">Templates are silent. Add audio you own in Audio → Import.</p>
      <div className="tile-grid template-grid">
        {arr.map((t) => {
          const liked = favorites.includes(t.name);
          return (
            <div
              key={t.name}
              className="template-tile"
              draggable
              onDragStart={(e) => {
                dragData(e, 'template', t.name);
                dragging('template');
              }}
              onDragEnd={() => dragging(null)}
            >
              <button
                type="button"
                className="template-image"
                title={'Preview ' + t.name}
                onClick={() => showModal({ type: 'template', name: t.name })}
              >
                <img alt="" src={stock[t.cover].thumb} draggable={false} />
                <span className={'cover-type ' + t.style}>{t.label}</span>
                <small className="added">{t.ratio}</small>
                <small className="duration">{time(t.seconds, false)}</small>
              </button>
              <Button
                className={'tile-star ' + (liked ? 'liked' : '')}
                icon="Star"
                size={13}
                label={(liked ? 'Unfavorite ' : 'Favorite ') + t.name}
                filled={liked}
                onClick={() =>
                  setFavorites(liked ? favorites.filter((x) => x !== t.name) : [...favorites, t.name])
                }
              />
              <Button
                className="tile-plus"
                icon="Plus"
                size={14}
                label={'Apply ' + t.name + ' template'}
                onClick={() => putTemplate(t.name)}
              />
              <div className="tile-info">
                <span>{t.name}</span>
                <small>
                  <Icon name="Layers2" size={11} />
                  {t.items.length}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      <p className="note">Click + to apply a template look to your clips safely (preserves your footage & supports Undo).</p>
    </>
  ) : (
    <Empty>{category === 'Favorites' ? 'Star a template to save it here.' : 'No templates found.'}</Empty>
  );
}
function Looks({ category, query }) {
  const {
    tab,
    chosen,
    applyLook,
    applyTransition,
    preview,
    assets,
    dragging,
    seq,
    savedPresets,
    patch,
    openPanel,
  } = useStudio();
  const isT = tab === 'Transitions',
    isF = tab === 'Filters';
  const cats = isT ? transitionCats : isF ? filterCats : effectCats;
  const allNames = isT
    ? TRANSITION_PRESETS.map((x) => x.id)
    : isF
      ? FILTER_PRESETS.map((x) => x.id)
      : ['None', ...EFFECT_PRESETS.map((x) => x.id)];
  const baseList = query
    ? allNames
    : [...(isT ? [] : [isF ? 'Original' : 'None']), ...(cats[category] || [])];
  const items = [...new Set(baseList)].filter((n) => n.toLowerCase().includes(query));
  const current = chosen?.[isT ? 'transition' : isF ? 'filter' : 'effect'];
  const image = assets[chosen?.asset]?.thumb || stock.alley.thumb;
  if (category === 'My presets' && !query)
    return savedPresets.length ? (
      <div className="tile-grid looks-grid">
        {savedPresets.map((g, i) => (
          <button
            className="look"
            key={i}
            onClick={() => {
              if (chosen) {
                patch(chosen.id, g);
                openPanel('Adjust');
              }
            }}
          >
            <div>
              <img src={stock.alley.thumb} alt="" style={{ filter: lookups[g.filter] }} />
            </div>
            <span>Preset {i + 1}</span>
          </button>
        ))}
      </div>
    ) : (
      <Empty>Use Save as preset in Adjust to add a look here.</Empty>
    );
  if (!items.length) return <Empty>No matches found.</Empty>;
  return (
    <>
      <Windowed
        className="tile-grid looks-grid"
        items={items}
        render={(name) => {
          const src = isT ? stock.coast.thumb : image;
          const effectClass = isT
            ? TRANSITION_BY_ID[name]?.cls || name.toLowerCase().replaceAll(' ', '-')
            : name.toLowerCase().replaceAll(' ', '-');
          return (
            <button
              key={name}
              type="button"
              title={name}
              className={'look ' + (current === name ? 'selected ' : '') + (isT ? 'trans-look ' : '') + effectClass}
              draggable
              onDragStart={(e) => {
                dragData(e, tab, name);
                dragging(tab);
                preview(null);
              }}
              onDragEnd={() => dragging(null)}
              onClick={() => (isT ? applyTransition(name) : applyLook(name, tab))}
              onMouseEnter={() => {
                if (!isT && chosen) preview({ id: chosen.id, change: isF ? { filter: name } : { effect: name } });
              }}
              onMouseLeave={() => preview(null)}
            >
              <div>
                {name === 'None' ? (
                  <Icon name="CircleSlash" size={27} />
                ) : (
                  <>
                    <img
                      src={src}
                      style={{
                        filter: isF
                          ? lookups[name]
                          : isT
                            ? ''
                            : EFFECT_BY_ID[name]?.thumbCss || '',
                      }}
                      alt=""
                      draggable={false}
                    />
                    {isT && <img className="second" src={stock.train.thumb} alt="" draggable={false} />}
                  </>
                )}
              </div>
              <span>{name}</span>
            </button>
          );
        }}
      />
      {isT && (
        <p className="note">
          {seq.length > 1
            ? 'Drop between two clips or tap a preset to use it at the next cut.'
            : 'Add at least two clips to use transitions.'}
        </p>
      )}
    </>
  );
}
function CaptionSettings({ category, query }) {
  const {
      project,
      updateProject,
      captions,
      choose,
      timeNow,
      total,
      session,
      manualCaption,
      busyCaptions,
      applyCaptionStyle,
    } = useStudio(),
    v = project.captions;
  const put = (change) =>
    updateProject((p) => ({ ...p, captions: { ...p.captions, ...change } }), 'captionPreferences');
  const rows = project.layers.filter((a) => a.kind === 'caption');
  const activeStyle = v.style || rows[0]?.style || 'Karaoke Gold';
  const activeAnim = v.animation || rows[0]?.captionAnim || 'Word Pop';

  const presetIds = query
    ? CAPTION_STYLE_PRESETS.map((s) => s.id)
    : captionStyleCats[category] || captionStyleCats.Featured;
  const presets = presetIds
    .map((id) => CAPTION_STYLE_BY_ID[id])
    .filter((s) => s && (s.id + ' ' + s.cat + ' ' + s.sample).toLowerCase().includes(query));

  return (
    <div className="library-form">
      <h3>Auto captions</h3>
      <div className="pair">
        <span>Spoken language</span>
        <strong>Project transcript</strong>
      </div>
      {session.features.caption_translation && session.cues.length > 0 && (
        <Toggle label="Bilingual captions" value={v.bilingual} set={(bilingual) => put({ bilingual })} />
      )}
      {session.features.caption_translation && session.cues.length > 0 && v.bilingual && (
        <Select
          label="Translate to"
          options={languages.filter((x) => x !== v.spoken)}
          value={v.language}
          set={(language) => put({ language })}
        />
      )}
      {session.source.source_has_captions === true && (
        <><p className="note">This video has subtitles burned into its pixels. They cannot be removed or restyled as editable text.</p>
          <Toggle label="Add new captions over source subtitles" value={!!v.addOverBaked} set={(addOverBaked) => put({ addOverBaked })} /></>
      )}
      <hr />
      <Toggle label="Auto highlight keywords" value={v.keywords} set={(keywords) => put({ keywords })} />
      <Toggle label="Context icons" value={v.emoji} set={(emoji) => put({ emoji })} />
      <Toggle label="Identify filler words" value={v.fillers} set={(fillers) => put({ fillers })} />
      <Select
        label="Caption animation"
        value={activeAnim}
        options={CAPTION_ANIMATIONS.map((a) => [a.id, a.label])}
        set={(anim) => applyCaptionStyle(activeStyle, anim)}
      />
      <p className="note">
        {session.cues.length
          ? 'Uses timed words from your project. Generate again after changing cuts. Existing caption lines will be replaced.'
          : 'No timed transcript available for this clip. Add a caption at the playhead.'}
      </p>
      {!!session.cues.length && (
        <Button className="primary full" disabled={!total || busyCaptions || (session.source.source_has_captions === true && !v.addOverBaked)} icon="Captions" onClick={captions}>
          {busyCaptions ? 'Generating…' : rows.length ? 'Regenerate captions' : 'Generate captions'}
        </Button>
      )}
      <Button className="full subtle" icon="Plus" onClick={manualCaption} disabled={!total}>
        Add caption
      </Button>
      {!!rows.length && (
        <Button
          className="full subtle"
          onClick={() =>
            choose(
              (rows.find((a) => a.start <= timeNow && finish(a) >= timeNow) || rows[0]).id,
              'Captions',
              true,
              false,
            )
          }
        >
          Edit captions
        </Button>
      )}
      <hr />
      <h3 className="preset-subhead">Caption styles ({presets.length})</h3>
      {presets.length ? (
        <Windowed
          className="caption-preset-grid"
          items={presets}
          render={(preset) => (
            <CaptionStyleCard
              key={preset.id}
              preset={preset}
              active={activeStyle === preset.id}
              applyCaptionStyle={applyCaptionStyle}
            />
          )}
        />
      ) : (
        <Empty>No caption styles match.</Empty>
      )}
    </div>
  );
}
const TextTemplateCard = React.memo(function TextTemplateCard({ preset, addTextTemplate }) {
  return (
    <button type="button" className="text-template-card" title={preset.name} onClick={() => addTextTemplate(preset.id)}>
      <div className="text-style-preview">
        <span>{preset.elements[0]?.text || preset.name}</span>
        <small>{preset.elements[1]?.text || preset.cat}</small>
      </div>
      <span>{preset.name}</span>
    </button>
  );
});

function TextList({ category, query }) {
  const { addTitle, addTextTemplate } = useStudio();
  const showingTemplates = category === 'Lockups' || category === 'All lockups' || Object.keys(textTemplateCats).includes(category);
  if (showingTemplates && category !== 'Featured') {
    const ids = query || category === 'Lockups' || category === 'All lockups' ? TEXT_TEMPLATE_PRESETS.map((t) => t.id) : textTemplateCats[category] || [];
    const list = ids
      .map((id) => TEXT_TEMPLATE_BY_ID[id])
      .filter((t) => t && (t.name + ' ' + t.cat + ' ' + t.id).toLowerCase().includes(query));
    return (
      <>
        <Button className="subtle full add-text" icon="Plus" onClick={() => addTitle()}>
          Add text
        </Button>
        {list.length ? (
          <Windowed
            className="tile-grid style-grid"
            items={list}
            render={(preset) => <TextTemplateCard key={preset.id} preset={preset} addTextTemplate={addTextTemplate} />}
          />
        ) : (
          <Empty>No text templates found.</Empty>
        )}
      </>
    );
  }
  const ids = query
    ? TEXT_STYLE_PRESETS.map((s) => s.id)
    : textStyleCats[category] || textStyleCats.Featured;
  const list = ids
    .map((id) => TEXT_STYLE_BY_ID[id])
    .filter((s) => s && (s.id + ' ' + s.cat + ' ' + s.sample).toLowerCase().includes(query));
  const templates = query
    ? TEXT_TEMPLATE_PRESETS.filter((t) => (t.name + ' ' + t.cat).toLowerCase().includes(query))
    : [];
  return (
    <>
      <Button className="subtle full add-text" icon="Plus" onClick={() => addTitle()}>
        Add text
      </Button>
      {templates.length > 0 && (
        <>
          <h3 className="preset-subhead">Text templates ({templates.length})</h3>
          <Windowed
            className="tile-grid style-grid"
            items={templates}
            render={(preset) => <TextTemplateCard key={preset.id} preset={preset} addTextTemplate={addTextTemplate} />}
          />
        </>
      )}
      {list.length ? (
        <Windowed
          className="tile-grid style-grid"
          items={list}
          render={(preset) => <TextStyleCard key={preset.id} preset={preset} addTitle={addTitle} />}
        />
      ) : (
        <Empty>No text styles found.</Empty>
      )}
    </>
  );
}
function StickerList({ category, query }) {
  const { addSticker } = useStudio();
  const ids = query ? STICKER_PRESETS.map((s) => s.id) : stickerCats[category] || stickerCats.All;
  const list = ids
    .map((id) => STICKER_BY_ID[id])
    .filter((s) => s && (s.name + ' ' + s.cat + ' ' + s.id).toLowerCase().includes(query));
  return list.length ? (
    <Windowed
      className="sticker-list"
      items={list}
      render={(st) => <StickerCard key={st.id} sticker={st} addSticker={addSticker} />}
    />
  ) : (
    <Empty>No stickers found.</Empty>
  );
}

function AnimationList({ category, query }) {
  const { applyAnimation } = useStudio();
  const ids = query ? ANIMATION_PRESETS.map((a) => a.id) : animationCats[category] || animationCats.In;
  const list = ids
    .map((id) => ANIMATION_PRESETS.find((a) => a.id === id))
    .filter((a) => a && (a.id + ' ' + a.cat).toLowerCase().includes(query));
  return list.length ? (
    <Windowed
      className="tile-grid animation-grid"
      items={list}
      render={(item) => (
        <button type="button" key={item.id} className="motion-choice" title={item.id} onClick={() => applyAnimation(item.id, item.cat)}>
          <div>
            <b className={'anim-' + item.engine}>{item.cat === 'Combo' ? '↔' : item.cat === 'Out' ? '→' : '←'}</b>
          </div>
          <span>{item.id}</span>
        </button>
      )}
    />
  ) : (
    <Empty>No animations found.</Empty>
  );
}

function OverlayList({ category, query }) {
  const { addBackdrop } = useStudio();
  const ids = query ? OVERLAY_PRESETS.map((o) => o.id) : overlayCats[category] || overlayCats.All;
  const list = ids
    .map((id) => OVERLAY_BY_ID[id])
    .filter((o) => o && (o.name + ' ' + o.cat + ' ' + o.id).toLowerCase().includes(query));
  return list.length ? (
    <Windowed
      className="tile-grid looks-grid"
      items={list}
      render={(item) => (
        <button type="button" key={item.id} className="look" title={item.name} onClick={() => addBackdrop(item.id)}>
          <div>
            <img src={cachedOverlayThumb(item.id)} alt="" draggable={false} />
          </div>
          <span>{item.name}</span>
        </button>
      )}
    />
  ) : (
    <Empty>No overlays found.</Empty>
  );
}

function MaskList({ category, query }) {
  const { applyMask } = useStudio();
  const ids = query ? MASK_PRESETS.map((m) => m.id) : maskCats[category] || maskCats.All;
  const list = ids
    .map((id) => MASK_BY_ID[id])
    .filter((m) => m && (m.name + ' ' + m.cat).toLowerCase().includes(query));
  return list.length ? (
    <Windowed
      className="tile-grid looks-grid"
      items={list}
      render={(item) => (
        <button type="button" key={item.id} className="look" title={item.name} onClick={() => applyMask(item.id)}>
          <div>
            <b>{item.name.slice(0, 2)}</b>
          </div>
          <span>{item.name}</span>
        </button>
      )}
    />
  ) : (
    <Empty>No masks found.</Empty>
  );
}

function GradeList({ category, query }) {
  const { applyGradePreset } = useStudio();
  const ids = query ? COLOR_GRADE_PRESETS.map((g) => g.id) : colorGradeCats[category] || colorGradeCats.All;
  const list = ids
    .map((id) => COLOR_GRADE_BY_ID[id])
    .filter((g) => g && (g.name + ' ' + g.cat).toLowerCase().includes(query));
  return list.length ? (
    <>
      <p className="note">One-click grades apply to the selected clip. Fine-tune with the Adjust sliders.</p>
      <Windowed
        className="tile-grid looks-grid"
        items={list}
        render={(item) => (
          <button type="button" key={item.id} className="look" title={item.name} onClick={() => applyGradePreset(item.id)}>
            <div>
              <b>{item.cat.slice(0, 2)}</b>
            </div>
            <span>{item.name}</span>
          </button>
        )}
      />
    </>
  ) : (
    <Empty>No grading presets found.</Empty>
  );
}
function AudioList({ category, query }) {
  const { assets, addMedia, addSoundFx, askFiles, showModal, pause, playing: timelinePlaying, modal, host } = useStudio();
  const [playing, setPlaying] = useState(null),
    audio = useRef(null);
  function stop() {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hide);
      audio.current?.pause();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (timelinePlaying || modal) stop();
  }, [timelinePlaying, modal]);
  function toggle(a) {
    stop();
    if (playing === a.id || document.hidden) return;
    pause();
    const player = new Audio(a.src);
    audio.current = player;
    player.onended = () => {
      if (audio.current === player) stop();
    };
    player
      .play()
      .then(() => {
        if (audio.current === player) setPlaying(a.id);
      })
      .catch(player.onended);
  }
  const arr = Object.values(assets).filter(
    (a) =>
      !a.missing && Boolean(a.src) && a.kind === 'audio' &&
      a.name.toLowerCase().includes(query) &&
      (category === 'All' ||
        (category === 'Music' && a.custom && !a.effectSound) ||
        (category === 'Sound FX' && a.effectSound) ||
        (category === 'Imported' && a.custom)),
  );
  const sfxIds = query || category === 'All' || category === 'Sound FX'
    ? AUDIO_SFX_PRESETS.map((s) => s.id)
    : audioSfxCats[category] || [];
  const sfx = sfxIds
    .map((id) => AUDIO_SFX_BY_ID[id])
    .filter((s) => s && (s.name + ' ' + s.cat + ' ' + s.engine).toLowerCase().includes(query));
  function previewSfx(item) {
    stop();
    if (playing === item.id || document.hidden) return;
    pause();
    const url = sfxObjectUrl(item.id);
    const player = new Audio(url);
    audio.current = player;
    player.onended = () => {
      URL.revokeObjectURL(url);
      if (audio.current === player) stop();
    };
    player.play().then(() => {
      if (audio.current === player) setPlaying(item.id);
    }).catch(player.onended);
  }
  return (
    <div className="audio-list">
      <div className="row gap8">
        <Button className="subtle" icon="Plus" onClick={() => askFiles({ audio: true, bus: category === 'Music' ? 'music' : 'voice' })}>
          Import
        </Button>
        {!host?.localBrowser && <><Button icon="Mic" className="subtle" onClick={() => showModal('voice')}>
          Voiceover
        </Button>
        <Button className="subtle" onClick={() => showModal('dub')}>AI Dub</Button></>}
      </div>
      {arr.map((a) => (
        <div key={a.id} className="audio-line" draggable onDragStart={(e) => dragData(e, 'media', a.id)}>
          <Button
            label={(playing === a.id ? 'Pause ' : 'Preview ') + a.name}
            icon={playing === a.id ? 'Pause' : 'Play'}
            filled
            onClick={() => toggle(a)}
          />
          <div>
            <strong>{a.name}</strong>
            <Wave asset={a} />
            <small>
              {time(a.duration, false)} · {a.effectSound ? 'Original sound effect' : 'Imported'}
            </small>
          </div>
          <Button
            icon="Plus"
            label={'Add ' + a.name}
            onClick={() => {
              stop();
              addMedia(a, undefined, { audio: true, bus: category === 'Music' ? 'music' : a.effectSound ? 'sound' : 'voice' });
            }}
          />
        </div>
      ))}
      {sfx.length > 0 && category !== 'Music' && category !== 'Imported' && (
        <>
          <h3 className="preset-subhead">Sound effects & loops ({sfx.length})</h3>
          <Windowed
            className="audio-sfx-list"
            items={sfx}
            render={(item) => (
              <div key={item.id} className="audio-line">
                <Button
                  label={(playing === item.id ? 'Pause ' : 'Preview ') + item.name}
                  icon={playing === item.id ? 'Pause' : 'Play'}
                  filled
                  onClick={() => previewSfx(item)}
                />
                <div>
                  <strong>{item.name}</strong>
                  <small>
                    {item.params.duration.toFixed(2)}s · {item.loop ? 'Loop' : 'One-shot'} · {item.cat}
                  </small>
                </div>
                <Button
                  icon="Plus"
                  label={'Add ' + item.name}
                  onClick={() => {
                    stop();
                    addSoundFx(item.id);
                  }}
                />
              </div>
            )}
          />
        </>
      )}
      {!arr.length && !sfx.length && <Empty>{category === 'Sound FX' ? 'Choose an original sound effect or import audio you own.' : 'Import audio you own or have permission to use.'}</Empty>}
    </div>
  );
}
export function Library() {
  const { tab, mobile, sheet, picker } = useStudio();
  const [filter, category] = useState(''),
    [search, query] = useState(''),
    body = useRef();
  const categories = {
    Media: ['All', 'Project', 'Revisions', 'Imported', 'Videos', 'Images', 'Audio'],
    Audio: ['All', 'Music', 'Sound FX', 'Imported', ...Object.keys(audioSfxCats).filter((c) => c !== 'All')],
    Text: [...Object.keys(textStyleCats), 'Lockups', ...Object.keys(textTemplateCats).filter((c) => c !== 'All')],
    Stickers: Object.keys(stickerCats),
    Templates: [...templateCats, 'Favorites'],
    Transitions: Object.keys(transitionCats),
    Captions: Object.keys(captionStyleCats),
    Filters: [...Object.keys(filterCats), 'My presets'],
    Effects: Object.keys(effectCats),
    Animations: Object.keys(animationCats),
    Overlays: Object.keys(overlayCats),
    Masks: Object.keys(maskCats),
    Adjust: Object.keys(colorGradeCats),
  };
  const builtIn = categories[tab] || (tab === 'Text' ? ['Basic text'] : []);
  // Keep the user's ordinary audio import/voiceover and text entry one tap
  // away. Recipe sounds and animated titles are neighboring categories.
  const cats = recipeTabs[tab] ? (tab === 'Audio' || tab === 'Text' ? [...builtIn, ...recipeCategories] : [...recipeCategories, ...builtIn]) : builtIn;
  const value = cats.includes(filter) ? filter : cats[0];
  useEffect(() => {
    category('');
    query('');
    if (body.current) body.current.scrollTop = 0;
  }, [tab, picker]);
  const props = { category: value, query: search.trim().toLowerCase() };
  return (
    <section className="panel library" aria-label="Asset library">
      {!mobile ? (
        <ToolStrip />
      ) : (
        <div className="sheet-head">
          <h2>{tab}</h2>
          <Button icon="Check" label="Close library" onClick={() => sheet(null)} />
        </div>
      )}
      <div className="lib-inner">
        {!!cats.length && (
          <Categories
            options={cats}
            value={value}
            set={(x) => {
              category(x);
              query('');
              if (body.current) body.current.scrollTop = 0;
            }}
          />
        )}
        <div className="lib-main">
          <Search label={'Search ' + tab.toLowerCase()} query={search} set={query} />
          <div className="scroll-area lib-scroll" ref={body}>
            {tab === 'Media' && <MediaList {...props} />}
            {tab === 'Templates' && <Templates {...props} />}
            {recipeTabs[tab] && recipeCategories.includes(value) && <RecipeLibrary {...props}/>}
            {['Transitions', 'Effects', 'Filters'].includes(tab) && !recipeCategories.includes(value) && <Looks {...props} />}
            {tab === 'Captions' && <CaptionSettings {...props} />}
            {tab === 'Text' && !recipeCategories.includes(value) && <TextList {...props} />}
            {tab === 'Stickers' && <StickerList {...props} />}
            {tab === 'Audio' && !recipeCategories.includes(value) && <AudioList {...props} />}
            {tab === 'Animations' && <AnimationList {...props} />}
            {tab === 'Overlays' && <OverlayList {...props} />}
            {tab === 'Masks' && <MaskList {...props} />}
            {tab === 'Adjust' && <GradeList {...props} />}
          </div>
        </div>
      </div>
    </section>
  );
}
