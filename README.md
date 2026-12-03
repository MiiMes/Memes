# Memes

A static React + TanStack Query meme discovery app and provider API playground.
It runs entirely in the browser and can be deployed to GitHub Pages.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local` and add provider keys.
3. Run `npm install`, then `npm run dev`.
4. Open <http://localhost:5173>.

GitHub Actions secrets are only injected into the GitHub Pages build; they
cannot be read back into a local `.env.local` file. Add local development
values separately in `.env.local`. That file is ignored by Git.

The app calls GIPHY, Tenor, and KLIPY directly from the browser. The **API
console** page lets you select an operation and providers, run the requests,
inspect raw provider JSON, and review request status, duration, result count,
redacted endpoint URLs, and errors. TanStack Query Devtools are available in
the app to inspect cache and query state.

## Source organization

- `src/ui/App.jsx` composes the app shell and page views.
- `src/ui/components/` contains the shared and page-specific UI components.
- `src/ui/hooks/` contains application state, provider queries, and hash routing.
- `src/ui/services/` contains provider requests and debugging logs.
- `src/ui/constants/` and `src/ui/utils/` hold shared configuration and pure helpers.

The existing `#/`, `#/explore`, `#/reactions`, and `#/api` routes are preserved
through `useHashRoute`; a routing dependency is unnecessary for these four
static views. App-wide state is coordinated by `useAppController` and passed
directly to the components that need it rather than introducing a global store
or context for the current shallow component tree.

The reactions page uses category-provided preview GIFs where available. For
reactions without one, it lazily searches that provider for a single preview
when the tile scrolls into view; TanStack Query caches fetched previews during
the session.

The browser-only meme editor accepts provider GIFs, uploaded images, and local
MP4, WebM, Ogg, or QuickTime video files up to 20 MB. Video decoding and
frame-by-frame GIF or WebM/MP4 generation stay on-device; trim video to a
maximum 10-second export. WebM and MP4 require canvas capture and `MediaRecorder`
and do not support reverse playback. Source-video audio is muted by default;
source audio can be enabled and an optional sound effect (up to 5 MB) can be
mixed into video exports locally. MP4 is offered only when the browser reports a compatible encoder. Browser codec support
varies by format. Animated GIFs and animated WebP (where `ImageDecoder` is
available) can be trimmed, reordered, duplicated, deleted, sped up, reversed,
ping-ponged, and exported with a chosen loop count. GIF previews use the edited
frame order and client-side speed setting. Kinetic text supports bounce, shake,
and typewriter entry effects; digital glitch bursts can be added to animated
exports. Text layers include drag-adjustable start/end timing bars. Text positions can be
keyframed, including emoji sticker layers; optional face detection can suggest
positions across sampled video frames. This is not arbitrary-object tracking.
Canvas presets support square, landscape, portrait, and story
aspect ratios. **Export platform pack** creates a ZIP containing square,
landscape, and story renders plus an editable `.meme` project. Portable project
files bundle the source media and editor settings. Canvas text layers support
font choice, per-layer sizing, drag/rotation handles, line spacing, Impact-style
outlines, rounded semi-transparent caption pills, color pickers, and drop
shadows. Add emoji or local PNG/JPEG/WebP sticker layers, then drag, rotate, and
resize them on the canvas. Image stickers are limited to 3 MB each, 6 MB
combined, and 12 layers. Individual pixelation, contrast boost, chromatic
aberration, and noise-grain effects are available alongside a one-click **Deep
fry all** preset.
Text layers also support curved and circular paths, padded alignment boxes,
linear or radial gradient fills, adjustable shadow direction and opacity, and
neon glow. Image and text layers can use blend modes, opacity, and affine skew;
this is not full four-corner perspective warping. Dragging layers snaps to
common alignment guides. Extracted template colors can be applied as text
swatches, and an editable watermark layer can be added. Social export presets
include 1:1, 16:9, and 9:16 crops. A local, 30-state history drawer supports
undo/redo with Ctrl/Cmd+Z and Ctrl/Cmd+Y.
Power-user controls include a Ctrl/Cmd+K command palette, custom recorded
macros stored in this browser with local key bindings, multi-select layer grouping and
reordering, a pixel-coordinate/rotation/opacity inspector, configurable grid
snapping and rulers, pan/zoom canvas navigation, and right/left/bottom property
docking. Number keys 1–3 apply font presets, 4 applies a padded caption style,
and 5–9 apply or clear quick filter presets.
Eight in-memory checkpoints can restore experimental edits. Discord, Twitter/X,
Reddit, and TikTok export profiles apply format, crop, and quality settings.
Favorites support batch tagging with slash-separated hierarchical tag paths.
The guided tour explains editor workflows. Search can be opened beside the
canvas for a dual-workspace layout. Ctrl/Cmd+Shift+H (or Escape) shows and
restores a spreadsheet-style privacy cover without changing the edit.
The media tools also include video-to-comic-strip PNG export, a client-side
chroma key with preview color sampling, image/video comparison stitching, and
short-video sound-effect mixing. Comparison media and audio are local-only and
are bundled in portable project files; share links do not include those assets.

Accessibility and discovery tools include metadata-based generated media alt
text, with local browser OCR text added when the native `TextDetector` API is
available. Search supports `/` keyboard focus, arrow-key autocomplete, frequency-
weighted local search history, internet-subculture synonym chips, and drag/drop
reverse image matching against results already loaded in the browser and
favorites (not a provider-wide image search). A random-meme picker opens a
loaded result in the editor with a locally generated caption; emoji and
kaomoji buttons are also available beside caption layers.
English, Spanish, Arabic, Hebrew, Japanese, Chinese, and Russian navigation and
search UI strings live in static JSON dictionaries, with English fallback.
RTL locales set document direction and script-aware system font fallbacks are
available in the editor. Appearance controls include 90s web, OLED dark, and
cyberpunk themes plus approximate protanopia/deuteranopia display simulations;
these previews are not a diagnostic or accessibility conformance test.

Live collaboration uses manually exchanged WebRTC offers and answers. Once
connected, peers can see each other's canvas cursor, chat over the encrypted
data channel, react, synchronize canvas snapshots/undo-redo with deterministic
last-writer-wins conflict resolution, and transfer a project or media file up
to 30 MB. Both peers must open the same source media first. Optional STUN can
help peers connect across networks; no room server is provided. Share links can
be encrypted locally with a passphrase (send the passphrase separately), and a
local QR code can hand off a supported HTTPS share link to a phone. Local media
files are not included in share links or QR codes. Discord and Slack webhook
tools only create copyable JSON payloads; they do not send requests.

The editor's **Developer tools & export utilities** panel imports browser-local
JSON template indexes such as `{"templates":[{"title":"Example","url":"https://cdn.example.test/meme.gif","tags":["reaction"]}]}`,
creates Markdown/HTML snippets, copies an image-capture
bookmarklet, exports still-image captions as SVG, adds a share-link QR to a
rendered image, and batches up to ten still images into a ZIP. Uploaded JPEG
photos are re-encoded as PNG locally to discard metadata. Custom TTF/WOFF2
fonts are session-only. The optional WebLLM caption tool downloads its model on
first use, requires WebGPU, and uses the media title and current captions as
text context plus an optional user-provided image description; unlike the
browser-native visual copilot, it does not inspect image pixels. A performance drawer reports animation-frame rate, browser-
exposed JavaScript heap, and recent provider latency; memory readings are not
available in every browser. SVG output embeds the original still-image source
and keeps text as vectors; it does not reproduce every image effect, drawing,
or sticker layer. QR-marked animated GIF exports become still PNG images.

**Niche generators & community formats** creates fake X/Reddit/Discord/Slack
posts, demotivational posters, editable S–F tier boards, 3×3 alignment charts,
two-choice and expanding-brain panels, scrolling-news GIF tickers, RPG
typewriter-dialogue GIFs, music cards, hazard/street signs, political compass
charts, periodic-table word tiles, Pokémon-style monster stat cards,
D&D-inspired spell/item cards, Tinder-style profile cards, retro error dialogs,
Steam-style reviews, editable contribution graphs, Wikipedia edit-history
mockups, VS Code-style error screens, lockscreen notifications, Spotify Wrapped
parodies, speedrun split comparisons, Monopoly-inspired property cards, and
split-flap departure boards. The contribution graph is painted in an accessible
52×7 keyboard-operable grid. The periodic-table generator uses real element
symbols when possible and labels unmatched letters as custom tiles.

The blank-template studio lets you place and size text anchors on a local image,
then export or import a portable JSON template containing that image and its
anchors. Rendering stays local; the template image is embedded only when you
explicitly export its JSON. Platform and game-inspired generators use original
mockup layouts, do not bundle third-party artwork or logos, and are clearly
identified as illustrative or parody graphics.

Publishing to Nostr, ActivityPub/Fediverse, Matrix, or Bluesky, IPFS pinning,
WebTorrent swarms, and public DHT room discovery are not included in this
browser-only build. Those features need externally hosted protocol services,
trackers, gateways, or account credentials.

Batch variations render up to four alternate captions. Caption suggestions can
use the browser's built-in on-device multimodal `LanguageModel` API to inspect
the current image or video frame; the media is not uploaded. Face placement
uses the optional browser `FaceDetector` API when available. These APIs are
browser-dependent, report unsupported or failed operations, and leave manual
editing available. Visual similarity compares thumbnails from currently
loaded results and favorites on-device; cross-origin image restrictions can
prevent some images from being compared. It is not a provider-wide reverse
image search.

Still images can be exported as PNG, WebP, or JPEG, with a quality control for
lossy formats; animated edits remain GIF or browser-supported WebM/MP4. Press
Ctrl+C or Cmd+C in the editor to copy the current rendered still image without
downloading it. GIF export is limited by the format's 256-color palette. Draft
source files and settings, generated GIF favorites, favorite collections/tags,
favorite fonts, and recent searches are stored locally in the browser and are
not synchronized across devices. Editor changes are automatically saved as
local drafts after the media loads; matching drafts are restored when the same
source is reopened, and the newest draft resumes when opening the editor
without a source. Favorites can be exported to and merged from a JSON backup;
generated GIF bytes are included, so backups can be large (50 MB maximum).
Local drafts and their source files are not part of that backup.

**Copy edit link** compresses the HTTPS source URL and bounded editor settings
with LZ-String in the URL fragment; existing uncompressed links continue to
open. No edit state is stored on a server. Anyone with the link can see its
media URL and caption text. Links are limited to 12 KB and do not embed local
source uploads; export a portable `.meme` project for those edits. Source hosts
may block browser-side access, and their media must be reachable for a recipient
to load the edit. Small image sticker layers can be included in edit links when
the compressed URL fits the 12 KB limit; larger edits should be shared as
portable projects.

Dropping or pasting an image onto the preview adds it as a sticker; the upload
control replaces the source media, and dropped video replaces it. On browsers
that provide the File System Access API, **Save to folder** opens a native save
picker; the usual download remains available as a fallback. PNG, JPEG, and
WebP exports are converted to PNG for clipboard compatibility; clipboard
access depends on browser permissions and secure-context support.
Favorites search includes titles, captions, providers, and tags;
saved drafts are searchable too. **Search by meaning** uses a quantized
all-MiniLM model in the browser to rank local favorites and drafts. The model
is downloaded from Hugging Face on first use and cached by the browser; media,
queries, and library metadata are not sent for inference. **Remove background**
uses the quantized MODNet portrait-matting model to create a transparent PNG
from a still image. Its model is also downloaded on first use. Both features
are optional; model loading and inference require a compatible browser and
available memory. MODNet is portrait matting, not a general-purpose object
selection tool. The models are Apache-2.0 licensed.
Background removal currently loads the transparent cutout as the editor's
source image; it does not automatically composite that cutout over another
background.

**Collaborate live** uses WebRTC data channels and manual copy/paste of the
connection offer and answer, with no signaling server. Both participants must
open the same source media; editor settings (captions, drawing, timing,
transforms, effects, and sticker layers) are synchronized peer-to-peer, not the
source media itself. Direct connectivity
depends on the networks involved. A STUN server can be entered to improve
connectivity across networks; it can see network addresses in the handshake,
but does not receive media or editor settings. Simultaneous edits use
last-update-wins synchronization rather than conflict-free merging.

The optional `<miimes-search>` web component can be embedded with a single
module script:

```html
<script type="module" src="https://miimes.github.io/Memes/miimes-search.js"></script>
<miimes-search providers="giphy,tenor" app-url="https://miimes.github.io/Memes/"></miimes-search>
```

The component searches the selected providers and opens the editor in a
dialog. `providers`, `locale`, and `app-url` are optional attributes. The
standalone bundle is emitted into `dist/miimes-search.js` by `npm run build`.
The host page needs no keys or server; provider keys are the public,
build-time keys in the MiiMes bundle, so this is not a keyless provider API.
These keys are visible to visitors and must be restricted in each provider
dashboard.
Reaction Deck presents filtered favorites in a fullscreen view with
arrow-key/Space navigation and clipboard actions. Trending and search results
from GIPHY, Tenor, and KLIPY appear together in one mosaic. Provider pages are
interleaved, and loading another page appends results without reordering cards
already shown.

On supported installed desktop PWAs, the manifest registers local image, video,
and `.meme` project files for **Open with Memes**. Browser support varies; a
failed file launch is reported in the app. An optional Chromium context-menu
extension is in [`browser-extension/`](./browser-extension/); it opens a web
image URL in the editor without host permissions or uploads. Some image hosts
block browser-side editing, in which case download the image and open it
locally. The installable PWA caches the app shell and static assets after the
first visit, keeps up to 60 previously viewed external image previews, and
caches up to 60 successful provider result pages for offline replay. Provider
requests are network-first so current provider errors are not hidden by cached
successes; a cached result is used only when the network request fails. New
provider searches and uncached source media still require a network connection.
Failed provider requests without a cached result return a readable 503 response
marked as an offline fallback instead of a rejected service-worker fetch; GIPHY
key rotation does not treat that fallback as a provider-key error. Local drafts
and generated favorites remain on-device. Offline availability depends on the
browser retaining its service-worker and cache storage.

The language/region selector includes Tenor's documented search languages and
common regional variants. Tenor receives both `locale` and `country`; KLIPY
receives the combined locale. GIPHY search requests receive a supported `lang`
and `country_code`; trending media receives `country_code` only. GIPHY
categories and trending-search terms have no documented locale filter, so
those responses remain in the provider's default/global locale. For languages
outside GIPHY's supported list, `lang` is omitted rather than sending an
unsupported code.
GIPHY can be configured with `VITE_GIPHY_API_KEYS`, a comma-separated list of
API keys. If a GIPHY request returns HTTP 401, 403, 429, or 5xx, the app retries
with each remaining key once before reporting the error. The existing
`VITE_GIPHY_API_KEY` remains supported and is included as a fallback if it is
not already in the list. These are public browser keys; this rotation is
availability handling, not a way to conceal credentials or evade provider
limits. Retries honor `Retry-After` when supplied and use a short backoff;
network failures and service-worker offline fallbacks do not trigger key
rotation.
Search and trending views expose GIPHY ratings (`G`, `PG`, `PG-13`, `R`, or
unfiltered) and the documented low-contrast exclusion option, plus Tenor's
`high`, `medium`, `low`, and `off` content-filter levels. These settings are
serialized into the view URL and applied only to the provider that supports
them; KLIPY has no equivalent rating or contrast-filter parameters.
Tenor's GIF Explore section uses a static list of its top-level category names
and loads matching GIF previews from Tenor's categories response or a lazy
one-result search when a category thumbnail is missing; other Explore
categories are loaded from their providers.

## Important: no hosted REST API

This static site previews logical paths such as `/api/media/search`, but those
are **not HTTP API endpoints**. GitHub Pages cannot run Express or dynamically
return provider JSON to another frontend. A reusable REST API requires a
separately hosted server; this Pages-only version has no server runtime.

## Provider keys and terms

All `VITE_*` values are included in the public frontend bundle and visible to
site visitors. Use application keys restricted to the appropriate APIs and
allowed origins. Never put private credentials in these variables. Keys
previously pasted into chat should be revoked/rotated before deployment.

KLIPY integration approval was confirmed by the project owner. Its media URLs
are used as returned, and each provider remains in its own result section.
GIPHY Clips are available in the trending view through its `/v1/clips/trending`
endpoint; clip search is not enabled in this app. Tenor returns GIF-only
results for the Clips selection.
Tenor's current documentation says it is no longer accepting new API clients
as of January 2026, so confirm that the existing key remains active.

## GitHub Pages deployment

The included Actions workflow publishes the frontend from `main`. Add these
repository Actions secrets:

- `VITE_GIPHY_API_KEY`
- `VITE_GIPHY_API_KEYS` (optional comma-separated fallback keys)
- `VITE_TENOR_API_KEY`
- `VITE_KLIPY_API_KEY`

`VITE_TENOR_CLIENT_KEY` is optional and defaults to `tenor_web`.
The credentials are public in a static app, so restrict them in each provider
dashboard. After adding or changing the secrets, rerun the **Deploy frontend
to GitHub Pages** workflow; the keys are embedded into the frontend at build
time. For server-side secret protection and a reusable REST API, deploy
Express separately and use a server-backed frontend instead.
