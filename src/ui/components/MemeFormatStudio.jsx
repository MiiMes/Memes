import { useEffect, useState } from "react";
import {
  MEME_FORMATS,
  MEME_FORMAT_ALIGNMENT_COLUMNS,
  MEME_FORMAT_ALIGNMENT_ROWS,
  MEME_FORMAT_TIER_ROWS,
  createBlankTemplateFile,
  normalizeBlankTemplateAnchors,
  readBlankTemplateFile,
  renderNewsTickerGif,
  renderMemeFormat,
  renderRpgTypewriterGif,
} from "../services/memeFormatStudio.js";
import { stripPhotoMetadata } from "../services/photoPrivacy.js";

const INITIAL_OPTIONS = {
  platform: "x",
  username: "Your display name",
  handle: "@yourhandle",
  timestamp: "2:34 PM · Today",
  message: "Write your post here…",
  replyText: "Fair point.\nI did not expect that.",
  avatarInitial: "M",
  title: "MOTIVATION",
  subtitle: "A subtitle for the moment.",
  firstChoice: "The thing I said I would do",
  secondChoice: "The thing I actually did",
  newsLabel: "BREAKING",
  headline: "Your headline goes here",
  ticker: "Add ticker copy · Local meme generator ·",
  characterName: "Mysterious Stranger",
  dialogue: "A new quest begins…",
  musicPlatform: "Spotify",
  track: "A suspiciously specific song",
  artist: "Definitely a real artist",
  signShape: "hazard",
  signText: "CAUTION",
  blankTitle: "Blank template",
  compassTitle: "POLITICAL COMPASS",
  compassLabel: "Your position",
  compassX: "0",
  compassY: "0",
  elementWord: "MiiMes",
  monsterName: "Meme-saur",
  monsterLevel: "25",
  monsterType: "Meme",
  monsterHp: "120",
  monsterAttack: "85",
  monsterDefense: "72",
  battleText: "A wild situation appeared!",
  cardKind: "Spell",
  cardName: "Spell or Item Name",
  cardRarity: "Common",
  cardLevel: "1",
  cardRequirements: "Casting time / attunement: one action",
  cardDescription: "Describe the curious spell, artifact, or enchanted trinket.",
  cardEffect: "Add a memorable effect or a dubious side effect.",
  profileName: "Your name",
  profileAge: "27",
  profileDistance: "Nearby · probably",
  profileBio: "Seeking someone who also reads the whole menu.",
  errorStyle: "95",
  errorTitle: "System message",
  errorMessage: "Something went wrong. Please try again after a reboot.",
  errorCode: "Error code: 0x0000MEME",
  errorButton: "OK",
  gameTitle: "A game worth reviewing",
  reviewAuthor: "Player One",
  reviewHours: "12",
  reviewRecommended: "yes",
  reviewText: "A very considered opinion about this game goes here.",
  wikiTitle: "The Very Important Page",
  wikiEditor: "Anonymous editor",
  wikiDate: "Today",
  wikiEdits: "Fixed a typo in the very important section\nAdded a citation from a suspiciously confident source\nReverted an edit made by my past self",
  codeLanguage: "JavaScript",
  codeSnippet: "const answer = 42;\nconsole.log(answr);",
  codeErrorLine: "2",
  codeError: "Unexpected token. Did you mean to spell that variable correctly?",
  notificationStyle: "ios",
  notificationApp: "Messages",
  notificationSender: "A very important person",
  notificationTime: "now",
  lockscreenTime: "9:41",
  notificationText: "Your notification text goes here.",
  wrappedYear: "2025",
  wrappedArtist: "The Artist You Pretend Not to Like",
  wrappedMinutes: "42,069",
  wrappedTrack: "The Song You Played on Repeat",
  wrappedGenre: "Genre: Existential Pop",
  speedrunGame: "Game Name",
  speedrunCategory: "Any%",
  speedrunRunner: "Runner",
  speedrunSplit: "Current split",
  speedrunPb: "12:34.56",
  speedrunCurrent: "12:39.10",
  propertyName: "MEME STREET",
  propertyGroup: "red",
  propertyPrice: "$200",
  propertyRent: "$20",
  propertyRentOne: "$100",
  propertyRentTwo: "$300",
  propertyOwner: "Unclaimed",
  airportCode: "MMX",
  departureRows: "MM 101|SAN FRANCISCO|09:45|BOARDING\nMM 204|NEW YORK|10:20|ON TIME\nMM 303|SOMEWHERE|11:05|DELAYED",
};

const SARCASTIC_TRACK_TITLES = [
  "No Thoughts, Just Buffering",
  "Oops! All Consequences",
  "I Swear This Is Fine",
  "Emergency Contact: Myself",
  "Loading… Still Loading",
  "My Last Two Brain Cells",
];

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function makeDefaultAnchors() {
  return [];
}

export function MemeFormatStudio({
  hasSourceImage,
  getSourceBlob,
  onOutput,
}) {
  const [format, setFormat] = useState("social");
  const [options, setOptions] = useState(INITIAL_OPTIONS);
  const [avatarFile, setAvatarFile] = useState(null);
  const [artworkFile, setArtworkFile] = useState(null);
  const [templateFile, setTemplateFile] = useState(null);
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState("");
  const [anchors, setAnchors] = useState(makeDefaultAnchors);
  const [tierInput, setTierInput] = useState("");
  const [tierEntries, setTierEntries] = useState([]);
  const [alignmentItems, setAlignmentItems] = useState(Array(9).fill(""));
  const [brainRows, setBrainRows] = useState(["Basic idea", "Better idea", "Galaxy-brain idea"]);
  const [contributionCells, setContributionCells] = useState(() => Array(52 * 7).fill(0));
  const [isGenerating, setIsGenerating] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [draggedTierEntryId, setDraggedTierEntryId] = useState("");

  useEffect(() => {
    if (!templateFile) {
      setTemplatePreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(templateFile);
    setTemplatePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [templateFile]);

  function updateOption(name, value) {
    setOptions((current) => ({ ...current, [name]: value }));
  }

  async function acceptImageFile(file, setter) {
    if (!file) return false;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setFeedback("Choose a PNG, JPEG, or WebP image up to 8 MB.");
      return false;
    }
    try {
      setter(await stripPhotoMetadata(file));
      setFeedback("");
      return true;
    } catch (cause) {
      setFeedback(`Image privacy processing failed. ${cause instanceof Error ? cause.message : String(cause)}`);
      return false;
    }
  }

  async function importBlankTemplate(file) {
    if (!file) return;
    setFeedback("");
    try {
      const imported = await readBlankTemplateFile(file);
      setTemplateFile(await stripPhotoMetadata(imported.imageBlob));
      setAnchors(imported.anchors);
      updateOption("blankTitle", imported.title);
      setFormat("blank");
      setFeedback(`Loaded “${imported.title}” and its ${imported.anchors.length} text anchor${imported.anchors.length === 1 ? "" : "s"}.`);
    } catch (cause) {
      setFeedback(`Template could not be opened. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function addBlankAnchor(event) {
    if (!templatePreviewUrl) return;
    if (anchors.length >= 12) {
      setFeedback("A blank template supports up to 12 text anchors.");
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const anchor = {
      id: createId(),
      label: `Text ${anchors.length + 1}`,
      text: "",
      x: event.type === "click" && Number.isFinite(event.clientX)
        ? Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
        : 0.5,
      y: event.type === "click" && Number.isFinite(event.clientY)
        ? Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
        : 0.5,
      width: 0.6,
      height: 0.14,
    };
    setAnchors((current) => [...current, anchor]);
    setFeedback(`Added ${anchor.label}.`);
  }

  function updateAnchor(anchorId, key, value) {
    setAnchors((current) => normalizeBlankTemplateAnchors(
      current.map((anchor) => anchor.id === anchorId ? { ...anchor, [key]: value } : anchor),
    ));
  }

  function addTierEntries() {
    const additions = tierInput.split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
    const remaining = Math.max(0, 60 - tierEntries.length);
    if (!additions.length) return;
    const newEntries = additions.slice(0, remaining).map((text) => ({
      id: createId(),
      text: text.slice(0, 80),
      tier: "",
    }));
    setTierEntries((current) => [...current, ...newEntries]);
    setTierInput("");
    setFeedback(additions.length > remaining
      ? "The tier board is limited to 60 entries; some items were not added."
      : "");
  }

  function setEntryTier(entryId, tier) {
    if (tier && tierEntries.filter((entry) => entry.tier === tier && entry.id !== entryId).length >= 10) {
      setFeedback(`Each tier can display up to 10 items.`);
      return;
    }
    setTierEntries((current) => current.map((entry) => entry.id === entryId ? { ...entry, tier } : entry));
    setFeedback("");
  }

  function dropTierEntry(event, tier) {
    event.preventDefault();
    const entryId = event.dataTransfer.getData("text/plain") || draggedTierEntryId;
    if (entryId) setEntryTier(entryId, tier);
    setDraggedTierEntryId("");
  }

  async function saveBlankTemplate() {
    setFeedback("");
    try {
      if (!templateFile) throw new Error("Upload a blank image before exporting a template.");
      const file = await createBlankTemplateFile(templateFile, anchors, options.blankTitle);
      downloadBlob(file, "miimes-blank-template.json");
      setFeedback("Blank template JSON downloaded with its image and text anchors.");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function generateFormat() {
    setIsGenerating(true);
    setFeedback("");
    try {
      const sourceBlob = hasSourceImage ? await getSourceBlob() : null;
      const imageOptions = {
        ...options,
        tierEntries,
        alignmentItems,
        brainRows,
        contributionCells,
        anchors,
      };
      const renderOptions = {
        ...imageOptions,
        ...(format === "rpg" ? { renderDialogue: false } : {}),
        ...(format === "news" ? { renderTicker: false } : {}),
      };
      const assets = {
        source: sourceBlob,
        avatar: avatarFile,
        artwork: artworkFile,
        template: templateFile,
      };
      const background = await renderMemeFormat(format, renderOptions, assets);
      const blob = format === "rpg"
        ? await renderRpgTypewriterGif(background, options.dialogue)
        : format === "news"
          ? await renderNewsTickerGif(background, options.ticker)
          : background;
      onOutput(blob, MEME_FORMATS.find((entry) => entry.id === format)?.label || "Meme format");
      setFeedback(`${MEME_FORMATS.find((entry) => entry.id === format)?.label || "Meme format"} image is ready.`);
    } catch (cause) {
      setFeedback(`The format image could not be generated. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <details className="meme-format-studio">
      <summary>Niche generators & community formats</summary>
      <p className="meme-editor-preview-note">Generate a local PNG. Use your own artwork for source-image formats; no template artwork is bundled.</p>
      <label className="meme-editor-field">
        <span>Format</span>
        <select value={format} onChange={(event) => {
          setFormat(event.target.value);
          setFeedback("");
        }}>
          {MEME_FORMATS.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>

      {format === "social" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field">
            <span>Mockup style</span>
            <select value={options.platform} onChange={(event) => updateOption("platform", event.target.value)}>
              <option value="x">Twitter / X post</option>
              <option value="reddit">Reddit post</option>
              <option value="discord">Discord chat</option>
              <option value="slack">Slack DM</option>
            </select>
          </label>
          <label className="meme-editor-field"><span>Display name</span><input value={options.username} maxLength={70} onChange={(event) => updateOption("username", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Handle / community</span><input value={options.handle} maxLength={70} onChange={(event) => updateOption("handle", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Timestamp</span><input value={options.timestamp} maxLength={60} onChange={(event) => updateOption("timestamp", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Post or chat text</span><textarea value={options.message} maxLength={700} onChange={(event) => updateOption("message", event.target.value)} /></label>
          {options.platform !== "x" && (
            <label className="meme-editor-field">
              <span>{options.platform === "reddit" ? "Comment replies (one per line)" : "Additional chat messages (one per line)"}</span>
              <textarea value={options.replyText} maxLength={700} onChange={(event) => updateOption("replyText", event.target.value)} />
            </label>
          )}
          <label className="meme-editor-field"><span>Avatar initial</span><input value={options.avatarInitial} maxLength={2} onChange={(event) => updateOption("avatarInitial", event.target.value)} /></label>
          <label className="meme-editor-upload"><span>Optional local avatar image (8 MB max)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => acceptImageFile(event.target.files?.[0], setAvatarFile)} /></label>
        </div>
      )}

      {format === "demotivational" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Large red title</span><input value={options.title} maxLength={70} onChange={(event) => updateOption("title", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Italic subtitle</span><textarea value={options.subtitle} maxLength={180} onChange={(event) => updateOption("subtitle", event.target.value)} /></label>
          <p className="meme-editor-preview-note">The current still image is placed inside the classic black frame.</p>
        </div>
      )}

      {format === "tier" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Items to rank (one per line)</span><textarea value={tierInput} maxLength={3000} onChange={(event) => setTierInput(event.target.value)} placeholder={"Favorite game\nBest snack\nMost chaotic friend"} /></label>
          <button type="button" className="meme-editor-secondary" onClick={addTierEntries}>Add items to board</button>
          <div className="meme-tier-board" aria-label="Drag items into S to F tiers">
            {MEME_FORMAT_TIER_ROWS.map((tier) => (
              <div className="meme-tier-row" key={tier.id} style={{ "--tier-color": tier.color }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropTierEntry(event, tier.id)}>
                <strong>{tier.id}</strong>
                <div>{tierEntries.filter((entry) => entry.tier === tier.id).map((entry) => (
                  <span key={entry.id} draggable onDragStart={(event) => {
                    setDraggedTierEntryId(entry.id);
                    event.dataTransfer.setData("text/plain", entry.id);
                  }}>{entry.text}</span>
                ))}</div>
              </div>
            ))}
            <div className="meme-tier-unranked" onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropTierEntry(event, "")}>
              <strong>Unranked</strong>
              {tierEntries.filter((entry) => !entry.tier).map((entry) => (
                <span key={entry.id} draggable onDragStart={(event) => {
                  setDraggedTierEntryId(entry.id);
                  event.dataTransfer.setData("text/plain", entry.id);
                }}>{entry.text}</span>
              ))}
            </div>
          </div>
          {tierEntries.length > 0 && (
            <div className="meme-format-keyboard-rank">
              {tierEntries.map((entry) => (
                <label key={entry.id}>
                  <span>{entry.text}</span>
                  <select value={entry.tier} onChange={(event) => setEntryTier(entry.id, event.target.value)} aria-label={`Tier for ${entry.text}`}>
                    <option value="">Unranked</option>
                    {MEME_FORMAT_TIER_ROWS.map(({ id }) => <option value={id} key={id}>{id}</option>)}
                  </select>
                  <button type="button" aria-label={`Remove ${entry.text}`} onClick={() => setTierEntries((current) => current.filter(({ id }) => id !== entry.id))}>×</button>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {format === "alignment" && (
        <div className="meme-alignment-grid" aria-label="Lawful Good to Chaotic Evil matrix">
          <div className="meme-alignment-corner" />
          {MEME_FORMAT_ALIGNMENT_COLUMNS.map((column) => <strong key={column}>{column}</strong>)}
          {MEME_FORMAT_ALIGNMENT_ROWS.map((row, rowIndex) => (
            <div className="meme-alignment-row" key={row}>
              <strong>{row}</strong>
              {MEME_FORMAT_ALIGNMENT_COLUMNS.map((column, columnIndex) => {
                const index = rowIndex * 3 + columnIndex;
                return (
                  <input
                    key={column}
                    value={alignmentItems[index]}
                    maxLength={80}
                    aria-label={`${row} ${column} entry or emoji`}
                    onChange={(event) => setAlignmentItems((current) => current.map((value, cell) => cell === index ? event.target.value : value))}
                    placeholder="Name / emoji"
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}

      {format === "two-choice" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>First panel phrase</span><textarea value={options.firstChoice} maxLength={160} onChange={(event) => updateOption("firstChoice", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Second panel phrase</span><textarea value={options.secondChoice} maxLength={160} onChange={(event) => updateOption("secondChoice", event.target.value)} /></label>
          <p className="meme-editor-preview-note">Uses an original generic two-choice layout and icons, not bundled Drake artwork.</p>
        </div>
      )}

      {format === "brain" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field">
            <span>Progression rows ({brainRows.length}/6)</span>
            <textarea value={brainRows.join("\n")} maxLength={600} onChange={(event) => {
              const rows = event.target.value.split(/\r?\n/).slice(0, 6);
              setBrainRows(rows.length >= 2 ? rows : [...rows, ""]);
            }} />
          </label>
          <button type="button" className="meme-editor-secondary" disabled={brainRows.length >= 6} onClick={() => setBrainRows((rows) => [...rows, `Progression ${rows.length + 1}`])}>Add a panel</button>
          {brainRows.length > 2 && <button type="button" className="meme-editor-secondary" onClick={() => setBrainRows((rows) => rows.slice(0, -1))}>Remove last panel</button>}
        </div>
      )}

      {format === "news" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Breaking label</span><input value={options.newsLabel} maxLength={24} onChange={(event) => updateOption("newsLabel", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Headline</span><textarea value={options.headline} maxLength={150} onChange={(event) => updateOption("headline", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Scrolling ticker text</span><input value={options.ticker} maxLength={180} onChange={(event) => updateOption("ticker", event.target.value)} /></label>
          <p className="meme-editor-preview-note">Exports a looping GIF with a horizontally scrolling ticker.</p>
        </div>
      )}

      {format === "rpg" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Character name</span><input value={options.characterName} maxLength={60} onChange={(event) => updateOption("characterName", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Dialogue</span><textarea value={options.dialogue} maxLength={240} onChange={(event) => updateOption("dialogue", event.target.value)} /></label>
          <label className="meme-editor-field"><span>Avatar initial</span><input value={options.avatarInitial} maxLength={2} onChange={(event) => updateOption("avatarInitial", event.target.value)} /></label>
          <label className="meme-editor-upload"><span>Optional local character portrait (8 MB max)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => acceptImageFile(event.target.files?.[0], setAvatarFile)} /></label>
          <p className="meme-editor-preview-note">Exports a looping GIF with a typewriter-style dialogue reveal.</p>
        </div>
      )}

      {format === "music" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Card style</span><select value={options.musicPlatform} onChange={(event) => updateOption("musicPlatform", event.target.value)}><option>Spotify</option><option>Apple Music</option></select></label>
          <label className="meme-editor-field"><span>Track title</span><input value={options.track} maxLength={80} onChange={(event) => updateOption("track", event.target.value)} /></label>
          <button type="button" className="meme-editor-secondary" onClick={() => updateOption("track", SARCASTIC_TRACK_TITLES[Math.floor(Math.random() * SARCASTIC_TRACK_TITLES.length)])}>Suggest a sarcastic track title</button>
          <label className="meme-editor-field"><span>Artist</span><input value={options.artist} maxLength={80} onChange={(event) => updateOption("artist", event.target.value)} /></label>
          <label className="meme-editor-upload"><span>Local album art (8 MB max)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => acceptImageFile(event.target.files?.[0], setArtworkFile)} /></label>
        </div>
      )}

      {format === "sign" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Sign style</span><select value={options.signShape} onChange={(event) => updateOption("signShape", event.target.value)}><option value="hazard">Triangular hazard</option><option value="street">Green street sign</option></select></label>
          <label className="meme-editor-field"><span>Sign text</span><textarea value={options.signText} maxLength={80} onChange={(event) => updateOption("signText", event.target.value)} /></label>
        </div>
      )}

      {format === "blank" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field"><span>Template title</span><input value={options.blankTitle} maxLength={120} onChange={(event) => updateOption("blankTitle", event.target.value)} /></label>
          <label className="meme-editor-upload"><span>Upload blank image (PNG/JPEG/WebP, 8 MB max)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => acceptImageFile(event.target.files?.[0], setTemplateFile)} /></label>
          <label className="meme-editor-upload"><span>Import a shared MiiMes blank-template JSON</span><input type="file" accept="application/json,.json" onChange={(event) => {
            void importBlankTemplate(event.target.files?.[0]);
            event.target.value = "";
          }} /></label>
          {templatePreviewUrl && (
            <>
              <div
                className="meme-blank-template-preview"
                onClick={addBlankAnchor}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  addBlankAnchor(event);
                }}
                role="button"
                tabIndex={0}
                aria-label="Click or press Enter to add a text anchor to the template"
              >
                <img src={templatePreviewUrl} alt="Uploaded blank template; click to add a text anchor" />
                {anchors.map((anchor) => (
                  <span key={anchor.id} style={{
                    left: `${anchor.x * 100}%`,
                    top: `${anchor.y * 100}%`,
                    width: `${anchor.width * 100}%`,
                    height: `${anchor.height * 100}%`,
                  }}>{anchor.label}</span>
                ))}
              </div>
              <p className="meme-editor-preview-note">Click the image to place an anchor. Set its label, sample caption, and normalized bounds below.</p>
              {anchors.map((anchor) => (
                <fieldset className="meme-template-anchor" key={anchor.id}>
                  <legend>{anchor.label}</legend>
                  <label className="meme-editor-field"><span>Anchor label</span><input value={anchor.label} maxLength={60} onChange={(event) => updateAnchor(anchor.id, "label", event.target.value)} /></label>
                  <label className="meme-editor-field"><span>Sample caption</span><input value={anchor.text} maxLength={500} onChange={(event) => updateAnchor(anchor.id, "text", event.target.value)} /></label>
                  <div className="meme-template-anchor-grid">
                    {["x", "y", "width", "height"].map((key) => (
                      <label className="meme-editor-field" key={key}><span>{key} (0–1)</span><input type="number" min={key === "width" || key === "height" ? 0.03 : 0} max="1" step="0.01" value={anchor[key]} onChange={(event) => updateAnchor(anchor.id, key, Number(event.target.value))} /></label>
                    ))}
                  </div>
                  <button type="button" className="meme-editor-secondary" onClick={() => setAnchors((current) => current.filter(({ id }) => id !== anchor.id))}>Remove anchor</button>
                </fieldset>
              ))}
              <div className="meme-editor-project-tools">
                <button type="button" className="meme-editor-secondary" onClick={() => void saveBlankTemplate()}>Export reusable template JSON</button>
                <button type="button" className="meme-editor-secondary" onClick={() => setAnchors((current) => current.length < 12 ? [...current, {
                  id: createId(), label: `Text ${current.length + 1}`, text: "", x: 0.5, y: 0.5, width: 0.6, height: 0.14,
                }] : current)} disabled={anchors.length >= 12}>Add centered anchor</button>
              </div>
            </>
          )}
        </div>
      )}

      {format === "political-compass" && (
        <div className="meme-format-fields">
          <FormatField label="Chart title" value={options.compassTitle} maxLength={70} onChange={(value) => updateOption("compassTitle", value)} />
          <FormatField label="Point label" value={options.compassLabel} maxLength={60} onChange={(value) => updateOption("compassLabel", value)} />
          <FormatField label="Economic left (−10) to right (+10)" value={options.compassX} type="number" min="-10" max="10" step="1" onChange={(value) => updateOption("compassX", value)} />
          <FormatField label="Libertarian (−10) to authoritarian (+10)" value={options.compassY} type="number" min="-10" max="10" step="1" onChange={(value) => updateOption("compassY", value)} />
        </div>
      )}

      {format === "periodic-word" && (
        <div className="meme-format-fields">
          <FormatField label="Word or name (up to 24 letters)" value={options.elementWord} maxLength={24} onChange={(value) => updateOption("elementWord", value)} />
          <p className="meme-editor-preview-note">Uses real element symbols where possible and marked custom letter tiles for any unmatched letters.</p>
        </div>
      )}

      {format === "monster-card" && (
        <div className="meme-format-fields">
          <FormatField label="Creature name" value={options.monsterName} maxLength={50} onChange={(value) => updateOption("monsterName", value)} />
          <FormatField label="Level" value={options.monsterLevel} maxLength={3} onChange={(value) => updateOption("monsterLevel", value)} />
          <FormatField label="Type" value={options.monsterType} maxLength={24} onChange={(value) => updateOption("monsterType", value)} />
          <FormatField label="HP" value={options.monsterHp} maxLength={8} onChange={(value) => updateOption("monsterHp", value)} />
          <FormatField label="Attack" value={options.monsterAttack} maxLength={8} onChange={(value) => updateOption("monsterAttack", value)} />
          <FormatField label="Defense" value={options.monsterDefense} maxLength={8} onChange={(value) => updateOption("monsterDefense", value)} />
          <FormatField label="Battle dialogue" value={options.battleText} maxLength={120} multiline onChange={(value) => updateOption("battleText", value)} />
          <p className="meme-editor-preview-note">Uses the current editor image as creature art. Original fan-made layout; no game artwork is bundled.</p>
        </div>
      )}

      {format === "tabletop-card" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field">
            <span>Card kind</span>
            <select value={options.cardKind} onChange={(event) => updateOption("cardKind", event.target.value)}>
              <option>Spell</option>
              <option>Item</option>
            </select>
          </label>
          <FormatField label="Name" value={options.cardName} maxLength={70} onChange={(value) => updateOption("cardName", value)} />
          <FormatField label="Rarity" value={options.cardRarity} maxLength={30} onChange={(value) => updateOption("cardRarity", value)} />
          <FormatField label="Level" value={options.cardLevel} maxLength={8} onChange={(value) => updateOption("cardLevel", value)} />
          <FormatField label="Casting / attunement requirements" value={options.cardRequirements} maxLength={160} multiline onChange={(value) => updateOption("cardRequirements", value)} />
          <FormatField label="Description" value={options.cardDescription} maxLength={500} multiline onChange={(value) => updateOption("cardDescription", value)} />
          <FormatField label="Effect" value={options.cardEffect} maxLength={300} multiline onChange={(value) => updateOption("cardEffect", value)} />
          <p className="meme-editor-preview-note">Original fantasy tabletop card styling, not an official rulebook or game asset.</p>
        </div>
      )}

      {format === "dating-profile" && (
        <div className="meme-format-fields">
          <FormatField label="Name" value={options.profileName} maxLength={50} onChange={(value) => updateOption("profileName", value)} />
          <FormatField label="Age" value={options.profileAge} maxLength={3} onChange={(value) => updateOption("profileAge", value)} />
          <FormatField label="Distance / tagline" value={options.profileDistance} maxLength={60} onChange={(value) => updateOption("profileDistance", value)} />
          <FormatField label="Bio" value={options.profileBio} maxLength={240} multiline onChange={(value) => updateOption("profileBio", value)} />
          <p className="meme-editor-preview-note">Uses the current editor image as the profile photo. Generic dating-app parody, not an actual profile.</p>
        </div>
      )}

      {format === "retro-error" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field">
            <span>Window style</span>
            <select value={options.errorStyle} onChange={(event) => updateOption("errorStyle", event.target.value)}>
              <option value="95">Windows 95-inspired</option>
              <option value="xp">Windows XP-inspired</option>
            </select>
          </label>
          <FormatField label="Dialog title" value={options.errorTitle} maxLength={60} onChange={(value) => updateOption("errorTitle", value)} />
          <FormatField label="Error message" value={options.errorMessage} maxLength={240} multiline onChange={(value) => updateOption("errorMessage", value)} />
          <FormatField label="Error code" value={options.errorCode} maxLength={50} onChange={(value) => updateOption("errorCode", value)} />
          <FormatField label="Button label" value={options.errorButton} maxLength={20} onChange={(value) => updateOption("errorButton", value)} />
          <p className="meme-editor-preview-note">A retro desktop-inspired satire mockup.</p>
        </div>
      )}

      {format === "game-review" && (
        <div className="meme-format-fields">
          <FormatField label="Game title" value={options.gameTitle} maxLength={80} onChange={(value) => updateOption("gameTitle", value)} />
          <FormatField label="Reviewer name" value={options.reviewAuthor} maxLength={60} onChange={(value) => updateOption("reviewAuthor", value)} />
          <FormatField label="Hours played" value={options.reviewHours} maxLength={8} onChange={(value) => updateOption("reviewHours", value)} />
          <label className="meme-editor-field">
            <span>Verdict</span>
            <select value={options.reviewRecommended} onChange={(event) => updateOption("reviewRecommended", event.target.value)}>
              <option value="yes">Recommended</option>
              <option value="no">Not recommended</option>
            </select>
          </label>
          <FormatField label="Review text" value={options.reviewText} maxLength={700} multiline onChange={(value) => updateOption("reviewText", value)} />
          <p className="meme-editor-preview-note">Parody review card; not affiliated with a game store.</p>
        </div>
      )}

      {format === "contribution-graph" && (
        <div className="meme-format-fields">
          <p className="meme-editor-preview-note">Click a day to cycle its intensity from empty to full. Click Clear to start over.</p>
          <div className="meme-contribution-painter" role="group" aria-label="Paint a 52-week contribution graph">
            {contributionCells.map((level, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Week ${Math.floor(index / 7) + 1}, day ${(index % 7) + 1}, intensity ${level}`}
                aria-pressed={level > 0}
                title={`Week ${Math.floor(index / 7) + 1}, day ${(index % 7) + 1}: ${level}`}
                style={{ "--contribution-color": ["#202a33", "#0e4429", "#006d32", "#26a641", "#39d353"][level] }}
                onClick={() => setContributionCells((current) => current.map((value, cell) => cell === index ? (value + 1) % 5 : value))}
              />
            ))}
          </div>
          <button type="button" className="meme-editor-secondary" onClick={() => setContributionCells(Array(52 * 7).fill(0))}>Clear graph</button>
        </div>
      )}

      {format === "wiki-history" && (
        <div className="meme-format-fields">
          <FormatField label="Page title" value={options.wikiTitle} maxLength={90} onChange={(value) => updateOption("wikiTitle", value)} />
          <FormatField label="Editor" value={options.wikiEditor} maxLength={60} onChange={(value) => updateOption("wikiEditor", value)} />
          <FormatField label="Date" value={options.wikiDate} maxLength={40} onChange={(value) => updateOption("wikiDate", value)} />
          <FormatField label="Edit summaries (one per line)" value={options.wikiEdits} maxLength={1200} multiline onChange={(value) => updateOption("wikiEdits", value)} />
          <p className="meme-editor-preview-note">Clearly marked illustrative revision-history satire.</p>
        </div>
      )}

      {format === "code-error" && (
        <div className="meme-format-fields">
          <FormatField label="Language" value={options.codeLanguage} maxLength={30} onChange={(value) => updateOption("codeLanguage", value)} />
          <FormatField label="Code (up to 22 lines)" value={options.codeSnippet} maxLength={1100} multiline onChange={(value) => updateOption("codeSnippet", value)} />
          <FormatField label="Highlighted line" value={options.codeErrorLine} type="number" min="1" max="22" step="1" onChange={(value) => updateOption("codeErrorLine", value)} />
          <FormatField label="Error message" value={options.codeError} maxLength={140} onChange={(value) => updateOption("codeError", value)} />
          <p className="meme-editor-preview-note">Generic code-editor error mockup; no editor branding or logos.</p>
        </div>
      )}

      {format === "notification" && (
        <div className="meme-format-fields">
          <label className="meme-editor-field">
            <span>Notification style</span>
            <select value={options.notificationStyle} onChange={(event) => updateOption("notificationStyle", event.target.value)}>
              <option value="ios">iOS-inspired</option>
              <option value="android">Android-inspired</option>
            </select>
          </label>
          <FormatField label="Lockscreen time" value={options.lockscreenTime} maxLength={8} onChange={(value) => updateOption("lockscreenTime", value)} />
          <FormatField label="App name" value={options.notificationApp} maxLength={32} onChange={(value) => updateOption("notificationApp", value)} />
          <FormatField label="Sender" value={options.notificationSender} maxLength={60} onChange={(value) => updateOption("notificationSender", value)} />
          <FormatField label="Notification time" value={options.notificationTime} maxLength={30} onChange={(value) => updateOption("notificationTime", value)} />
          <FormatField label="Message" value={options.notificationText} maxLength={240} multiline onChange={(value) => updateOption("notificationText", value)} />
          <p className="meme-editor-preview-note">Generic mobile notification mockup; not a real alert.</p>
        </div>
      )}

      {format === "audio-wrapped" && (
        <div className="meme-format-fields">
          <FormatField label="Year" value={options.wrappedYear} maxLength={4} onChange={(value) => updateOption("wrappedYear", value)} />
          <FormatField label="Top artist" value={options.wrappedArtist} maxLength={100} onChange={(value) => updateOption("wrappedArtist", value)} />
          <FormatField label="Minutes listened" value={options.wrappedMinutes} maxLength={12} onChange={(value) => updateOption("wrappedMinutes", value)} />
          <FormatField label="Top track" value={options.wrappedTrack} maxLength={100} onChange={(value) => updateOption("wrappedTrack", value)} />
          <FormatField label="Top genre / stat" value={options.wrappedGenre} maxLength={80} onChange={(value) => updateOption("wrappedGenre", value)} />
          <p className="meme-editor-preview-note">Parody listening stats; not connected to a music service.</p>
        </div>
      )}

      {format === "speedrun-split" && (
        <div className="meme-format-fields">
          <FormatField label="Game" value={options.speedrunGame} maxLength={50} onChange={(value) => updateOption("speedrunGame", value)} />
          <FormatField label="Category" value={options.speedrunCategory} maxLength={40} onChange={(value) => updateOption("speedrunCategory", value)} />
          <FormatField label="Runner" value={options.speedrunRunner} maxLength={40} onChange={(value) => updateOption("speedrunRunner", value)} />
          <FormatField label="Current split" value={options.speedrunSplit} maxLength={50} onChange={(value) => updateOption("speedrunSplit", value)} />
          <FormatField label="Personal best time (mm:ss.xx or hh:mm:ss.xx)" value={options.speedrunPb} maxLength={20} onChange={(value) => updateOption("speedrunPb", value)} />
          <FormatField label="Current run time" value={options.speedrunCurrent} maxLength={20} onChange={(value) => updateOption("speedrunCurrent", value)} />
          <p className="meme-editor-preview-note">Delta is calculated from the entered times when both are valid.</p>
        </div>
      )}

      {format === "property-card" && (
        <div className="meme-format-fields">
          <FormatField label="Property name" value={options.propertyName} maxLength={40} onChange={(value) => updateOption("propertyName", value)} />
          <label className="meme-editor-field">
            <span>Color group</span>
            <select value={options.propertyGroup} onChange={(event) => updateOption("propertyGroup", event.target.value)}>
              <option value="brown">Brown</option>
              <option value="lightBlue">Light blue</option>
              <option value="pink">Pink</option>
              <option value="orange">Orange</option>
              <option value="red">Red</option>
              <option value="yellow">Yellow</option>
              <option value="green">Green</option>
              <option value="darkBlue">Dark blue</option>
            </select>
          </label>
          <FormatField label="Purchase price" value={options.propertyPrice} maxLength={20} onChange={(value) => updateOption("propertyPrice", value)} />
          <FormatField label="Base rent" value={options.propertyRent} maxLength={20} onChange={(value) => updateOption("propertyRent", value)} />
          <FormatField label="Rent with one upgrade" value={options.propertyRentOne} maxLength={20} onChange={(value) => updateOption("propertyRentOne", value)} />
          <FormatField label="Rent with two upgrades" value={options.propertyRentTwo} maxLength={20} onChange={(value) => updateOption("propertyRentTwo", value)} />
          <FormatField label="Owner" value={options.propertyOwner} maxLength={40} onChange={(value) => updateOption("propertyOwner", value)} />
          <p className="meme-editor-preview-note">Original classic board-game property layout, not official game artwork.</p>
        </div>
      )}

      {format === "split-flap" && (
        <div className="meme-format-fields">
          <FormatField label="Airport code" value={options.airportCode} maxLength={6} onChange={(value) => updateOption("airportCode", value)} />
          <FormatField label="Departures (one per line: FLIGHT|DESTINATION|TIME|STATUS)" value={options.departureRows} maxLength={1000} multiline onChange={(value) => updateOption("departureRows", value)} />
          <p className="meme-editor-preview-note">Mechanical-style character tiles; separate each field with a vertical bar.</p>
        </div>
      )}

      <button type="button" className="meme-editor-primary" onClick={() => void generateFormat()} disabled={isGenerating}>
        {isGenerating ? "Generating format…" : "Generate meme format"}
      </button>
      {feedback && <p className="meme-editor-copy-feedback" role="status">{feedback}</p>}
    </details>
  );
}

function FormatField({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
  type = "text",
  min,
  max,
  step,
}) {
  const fieldProps = {
    value,
    onChange: (event) => onChange(event.target.value),
    ...(type === "text" ? { maxLength } : { min, max, step }),
  };
  return (
    <label className="meme-editor-field">
      <span>{label}</span>
      {multiline ? <textarea {...fieldProps} /> : <input type={type} {...fieldProps} />}
    </label>
  );
}
