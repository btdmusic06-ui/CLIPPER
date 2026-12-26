import React, { useEffect, useRef, useState } from 'react';
import {
  Button,
  Icon,
  Range,
  Search,
  Select,
  Toggle,
  Wave,
  dragData,
  readDrag,
  useSize,
  useStudio,
  Modal,
  Group,
} from './ui';
import {
  effectCats,
  filterCats,
  lookups,
  templates,
  templateCats,
  transitionCats,
  stock,
  textStyles,
  languages,
  time,
  clamp,
  stickers,
  finish,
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
  ['Adjust', 'SlidersHorizontal'],
];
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
            ? ['Adjust', 'Stickers', 'Filters']
            : ['Adjust', 'Stickers', 'Filters', 'Audio', 'Effects'];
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
        a.name.toLowerCase().includes(query) &&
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
  const { putTemplate, showModal, favorites, setFavorites, mobile, dragging } = useStudio();
  const arr = templates.filter(
    (t) =>
      (category === 'For You' ||
        (category === 'Favorites' ? favorites.includes(t.name) : t.cats.includes(category))) &&
      (t.name + ' ' + t.cats + ' ' + t.label).toLowerCase().includes(query),
  );
  return arr.length ? (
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
              <small className="duration">{time(t.seconds, false)}</small>
            </button>
            <Button
              className={'tile-star ' + (liked ? 'liked' : '')}
              icon="Star"
              size={13}
              label={(liked ? 'Unfavorite ' : 'Favorite ') + t.name}
              filled={liked}
              onClick={() => setFavorites(liked ? favorites.filter((x) => x !== t.name) : [...favorites, t.name])}
            />
            <Button
              className="tile-plus"
              icon="Plus"
              size={14}
              label={'Add ' + t.name + ' template'}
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
  const items = [...(isT ? [] : [isF ? 'Original' : 'None']), ...(cats[category] || [])].filter((n) =>
    n.toLowerCase().includes(query),
  );
  const current = chosen?.[isT ? 'transition' : isF ? 'filter' : 'effect'];
  const filterStyle = {
    Dream: 'brightness(1.3) saturate(1.3)',
    Vignette: 'contrast(1.5)',
    VHS: 'sepia(.4) saturate(.6)',
    'B&W': 'grayscale(1)',
    'Soft glow': 'brightness(1.5) blur(.8px)',
    Invert: 'invert(1)',
    Shake: 'blur(1px)',
    Chromatic: 'hue-rotate(70deg)',
    Blur: 'blur(3px)',
    Flash: 'brightness(2)',
    Pulse: 'contrast(1.4)',
    Pixelate: 'contrast(2)',
  };
  const image = assets[chosen?.asset]?.thumb || stock.alley.thumb;
  if (category === 'My presets')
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
  if (!items.length) return <Empty>No matches in {category}.</Empty>;
  return (
    <>
      <div className="tile-grid looks-grid">
        {items.map((name) => {
          const src = isT ? stock.coast.thumb : image;
          const effect = name.toLowerCase().replaceAll(' ', '-');
          return (
            <button
              key={name}
              type="button"
              title={name}
              className={'look ' + (current === name ? 'selected ' : '') + (isT ? 'trans-look ' : '') + effect}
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
                      style={{ filter: isF ? lookups[name] : isT ? '' : filterStyle[name] }}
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
        })}
      </div>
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
function CaptionSettings() {
  const {
      project,
      updateProject,
      captions,
      choose,
      timeNow,
      total,
      mobile,
      session,
      manualCaption,
      busyCaptions,
    } = useStudio(),
    v = project.captions;
  const put = (change) =>
    updateProject((p) => ({ ...p, captions: { ...p.captions, ...change } }), 'captionPreferences');
  const rows = project.layers.filter((a) => a.kind === 'caption');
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
      <hr />
      <Toggle label="Auto highlight keywords" value={v.keywords} set={(keywords) => put({ keywords })} />
      <Toggle label="Context icons" value={v.emoji} set={(emoji) => put({ emoji })} />
      <Toggle label="Identify filler words" value={v.fillers} set={(fillers) => put({ fillers })} />
      <p className="note">
        {session.cues.length
          ? 'Uses timed words from your project. Generate again after changing cuts. Existing caption lines will be replaced.'
          : 'No timed transcript available for this clip. Add a caption at the playhead.'}
      </p>
      {!!session.cues.length && (
        <Button className="primary full" disabled={!total || busyCaptions} icon="Captions" onClick={captions}>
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
    </div>
  );
}
function TextList({ query }) {
  const { addTitle } = useStudio();
  return (
    <>
      <Button className="subtle full add-text" icon="Plus" onClick={() => addTitle()}>
        Add text
      </Button>
      <div className="tile-grid style-grid">
        {textStyles
          .filter((n) => n.toLowerCase().includes(query))
          .map((style) => (
            <button
              type="button"
              key={style}
              draggable
              onDragStart={(e) => dragData(e, 'text', style)}
              onClick={() => addTitle(style)}
            >
              <div className={'text-style ' + style.toLowerCase()}>Aa</div>
              <span>{style}</span>
            </button>
          ))}
      </div>
    </>
  );
}
function StickerList({ query }) {
  const { addSticker } = useStudio();
  return (
    <div className="sticker-list">
      {stickers
        .filter((n) => n.toLowerCase().includes(query))
        .map((n, i) => (
          <button
            key={n}
            type="button"
            aria-label={n}
            style={{ color: ['#feda6a', '#86cbff', '#fa7480', '#9f9fff', '#31decf', '#fbb678'][i % 6] }}
            draggable
            onDragStart={(e) => dragData(e, 'sticker', n)}
            onClick={() => addSticker(n)}
          >
            <Icon name={n} size={32} />
          </button>
        ))}
    </div>
  );
}
function AudioList({ category, query }) {
  const { assets, addMedia, askFiles, showModal, pause, playing: timelinePlaying, modal } = useStudio();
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
      a.kind === 'audio' &&
      a.name.toLowerCase().includes(query) &&
      (category === 'All' ||
        (category === 'Music' && a.id === 'music') ||
        (category === 'Sound FX' && a.id === 'rain') ||
        (category === 'Imported' && a.custom)),
  );
  return (
    <div className="audio-list">
      <div className="row gap8">
        <Button className="subtle" icon="Plus" onClick={() => askFiles({ audio: true })}>
          Import
        </Button>
        <Button icon="Mic" className="subtle" onClick={() => showModal('voice')}>
          Voiceover
        </Button>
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
              {time(a.duration, false)} · {a.custom ? 'Imported' : a.id === 'music' ? 'Instrumental' : 'Ambience'}
            </small>
          </div>
          <Button
            icon="Plus"
            label={'Add ' + a.name}
            onClick={() => {
              stop();
              addMedia(a);
            }}
          />
        </div>
      ))}
      {!arr.length && <Empty>No audio in this category.</Empty>}
    </div>
  );
}
export function Library() {
  const { tab, mobile, sheet, chooseTab, picker } = useStudio();
  const [filter, category] = useState(''),
    [search, query] = useState(''),
    body = useRef();
  const categories = {
    Media: ['All', 'Project', 'Revisions', 'Imported', 'Videos', 'Images', 'Audio'],
    Audio: ['All', 'Music', 'Sound FX', 'Imported'],
    Templates: [...templateCats, 'Favorites'],
    Transitions: Object.keys(transitionCats),
    Filters: [...Object.keys(filterCats), 'My presets'],
    Effects: Object.keys(effectCats),
  };
  const cats = categories[tab] || [];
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
          {tab !== 'Captions' && <Search label={'Search ' + tab.toLowerCase()} query={search} set={query} />}
          <div className="scroll-area lib-scroll" ref={body}>
            {tab === 'Media' && <MediaList {...props} />}
            {tab === 'Templates' && <Templates {...props} />}
            {['Transitions', 'Effects', 'Filters'].includes(tab) && <Looks {...props} />}
            {tab === 'Captions' && <CaptionSettings />}
            {tab === 'Text' && <TextList {...props} />}
            {tab === 'Stickers' && <StickerList {...props} />}
            {tab === 'Audio' && <AudioList {...props} />}
          </div>
        </div>
      </div>
    </section>
  );
}
