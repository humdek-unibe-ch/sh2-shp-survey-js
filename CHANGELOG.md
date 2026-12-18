# Changelog

## Unreleased

- The published survey state's `viewer` names a signed-in person by public id (`user:<public id>`) or `guest`.
- Public survey edit uses the record public id (`record_id`); an integer is refused. Drafts, versions and responses refresh through host `res:surveyjs_survey:*` tags. Presence stays a plugin event on the host stream. Submit may send `prompt` (job public id) for `saveFor`. Requires `@tpfwb/shared` 0.1.3.
- PHP 8.5 and Node 26 everywhere (D294): CI `php-version` / `node-version`, `plugin.json` `compatibility.php` `^8.5` and `compatibility.node` `^26`, Composer `require.php` `>=8.5`; removed a PHP 8.5-deprecated `ReflectionProperty::setAccessible()` call in the publish-guard test.
- Frontend Vitest setup installs a `localStorage` Storage when Node 26 hides jsdom's (F433 class), so claims and draft-store tests pass on Node 26.
- Workflow step labels and script comments name PHP 8.5 / Node 26; the upload error asks for Node 26+ (D294).

## 0.1.0 - 2026-12-12

First version as TPF Workbench (`tpfwb-pl-survey_js`). The entries of the earlier versions follow below, under "Before TPF Workbench".

Formerly: `sh2-shp-survey-js`, SelfHelp SurveyJS plugin 0.1.0 to 0.6.0; entries below.

### What this package contains (summary of the work before the rebrand)

#### Surveys and versions

- SurveyJS v3 creator and runtime for the CMS; style `select-survey-js`
- Survey versions in the core revision journal; publish, draft conflict and answered-question guards
- Participant version pinning (`res:surveyjs_survey:<id>@v<n>`)
- Soft delete that keeps grants; live reads via `findLive()`
- Link codes and claim tokens for guest responses (hashed)

#### Creator and dashboard

- Mantine-themed Survey Creator for admins
- Response dashboard and charts; one response drawn as the survey
- Custom question types: GPX, video, microphone, rich-text (feature flags)
- Host where-used list on the Usage tab and delete dialog
- Collab editing and realtime grants

#### PDF export

- SurveyJS PDF export behind a feature flag and licence key setting
- Signed file URLs for uploads (`file_url_secret`, TTL)

#### Mobile

- `@tpfwb/pl-survey_js-mobile`: official SurveyJS runtime in a WebView
- Bridge protocol 3: uploads, microphone permission, guest key in host storage
- Host services bridge only; no token in the WebView
- Locale and theme from the host page

#### Data and records

- Answers as rows of the core data store; uploads as core form files
- Writes only through the host plugin API (`saveFor`, `saveWithoutOwner`, …)
- Reserved columns for version, guest key and language
- Draft responses then start / update / finish triggers

#### Settings and licence

- Plugin settings: licence key, signing secrets, link lifetime
- Environment overrides; secrets never fall back to a host secret
- Request headers for guest key / claim token (CORS via the host)
- Plugin texts through the host (`plugin.json` `texts`, `api.text` / `host.text`)
- Structure checks: Deptrac, ESLint layer rules; empty baselines

## Before TPF Workbench

The entries of the versions before the rebrand, as they were written, one heading level down. Names in them are the new ones (the map renamed them); version numbers are the old ones.

### [Unreleased]

Version **0.6.0** (breaking: plugin API `0.6.0`, `@tpfwb/shared` `^1.38.0`).

Task `2026-12-04-text-store` part 7: the plugin's texts through the host.

#### Changed (breaking)
- Requires TPF Workbench core 0.3.0 (plugin API 0.6.0).
- **`pluginApiVersion` is `0.6.0`.** `plugin.json` declares 32 `texts`
  (`format: text`): 10 `runtime.*` for the web runtime, 22 `mobile.*` for the
  app shell and its WebView, each with its English `default`. The host prefixes
  the plugin id; administrators translate them on the System texts and
  Translations screens. The vendored `docs/plugins/plugin-manifest.schema.json`
  matches the host schema byte for byte. Peer `@tpfwb/shared` is `^1.38.0`.
- **The runtime's own messages follow the visitor's language.** The web runtime
  reads them through `api.text()` (`runtimeText` in `runtime/SurveyRuntime.tsx`),
  the app through the optional `host.text()` with the full key; a text set on
  the section still wins, and without a host text the English default shows.
  The WebView keeps no English text of its own: the shell posts every text in
  `INIT`.
- **Section HTML is drawn only through the host's sanitizer (F221).** The web
  runtime's `MessageHtml` renders `api.sanitizeHtml(html, 'inline')`; without
  the host it draws nothing.
- **Every error answer carries a code in `error` and its text in `message`.**
  `SurveyJsReplies::failure($error, $message, $status, $reason)` (for example
  `not_found`, `body_not_json`, `request_invalid`; a refusal with a
  `data.reason` uses it as its code) and `SurveyJsReplies::refused()` for a
  caught `ServiceException` (its code and catalogue key). The plugin's own
  `ServiceException`s use `withText`: `too_many_uploads`, `section_required`,
  `section_other_survey`. The admin screens and the upload questions show
  `message`, never `error`; `data.reason` is unchanged.

#### Changed
- **Changed (refactor, task `2026-12-08-architecture-cleanup`, part 4):** plugin
  layer breaks cleared. `ServiceException` is in the Deptrac `PluginApi` layer;
  controllers call `SurveyService` (not the repository); `Survey` entity no
  longer builds `SurveyVersion`; services take plain request values via
  `Http\SurveyJsRequestContext` and never build `JsonResponse` (`SurveyJsApi`
  validates schemas only; controllers answer through `Http\SurveyJsReplies` /
  `ApiResponseFormatter`); Deptrac baseline empty; frontend licence health
  check goes through `frontend/src/api/`; mobile `stripHtmlToText` from
  `@tpfwb/shared/plugin-sdk`. No behaviour change.

#### Added
- **Structure checks (task `2026-12-07-structure-checks`).** Backend Deptrac
  (`composer deptrac`, `deptrac.yaml` / `deptrac.baseline.yaml`, F578 baseline)
  after PHPStan in `validate-plugin`. Frontend and mobile ESLint layer rules
  (`eslint` + `typescript-eslint` + `@eslint/js` as dev dependencies;
  `npm run lint -- --max-warnings=0`) after Type-check in those jobs. Tooling
  only; no product behaviour change.

#### Fixed
- **Certification runs again on GitHub's Ubuntu 26.04 runners.** The frontend
  dev dependency `@playwright/test` moves from 1.60 to `^1.65.2`; Playwright
  before 1.65 cannot install Chromium on Ubuntu 26.04, so the
  `plugin-certification` E2E job failed at the browser install (F445). Dev
  tooling only; nothing in the shipped plugin changes.

### [0.5.0] - 2026-12-05

Version **0.5.0** (breaking: plugin API `0.5.0`, no host degrade paths).

Task `2026-12-04-sh1-leftovers` part 8: one shape per contract with the host.

- **`pluginApiVersion` is `0.5.0`.** Every `apiRoutes` entry uses
  `"permissions": ["…"]` only (the retired `"permission"` string is gone). The
  vendored `docs/plugins/plugin-manifest.schema.json` matches the host schema
  byte for byte (F413). Peer `@tpfwb/shared` is `^1.37.0`.
- **Mobile requires the host features `compatibility.mobile` already promises**
  (`navigate`, `ui`, `requestPermission`, `upload`, plugin storage). A missing
  one is a visible error; there is no web-assign / Linking / in-memory guest-key
  fallback and no `values` fallback for the typed `page`.
- **File answers accept only the JSON pointer** from
  `SurveyFileAnswers::toClient` (`url` inside `{key, url, …}`). A bare URL in
  `content` and a `downloadUrl` alternate on a microphone value are refused.
- **Frontend style import** is `runtime/SurveyRuntime` directly; the
  `styles/SurveyJsStyle` shim is deleted.
- **CSRF:** bare `tpfwb_csrf` remains only for an empty instance id (local
  single-instance / dev). A namespaced instance never falls back to the
  unsuffixed cookie.
- **The install migration creates only the plugin's own tables.** The style,
  field and field-link seeding (`seedStyles()`, `seedStyleFields()`) is removed
  from `Version20260522063620`: `plugin.json` declares those rows and the host
  installer writes them (rule 7.8). The migration still creates and drops
  `surveys`, `survey_versions`, `survey_runs`, `survey_answer_links`,
  `survey_response_drafts` and `survey_files`. The migration was edited in place
  (before 1.0); an existing install is not touched.

### [0.4.0] - 2026-12-04

Version **0.4.0** (minor: new section fields, a DB change).

SurveyJS 3 upgrade (`docs/developer/upgrade-plan.md`), waves 1, 5, 6, 7, 8 and 9.

- **Guest responses need more than the link.** With `auto_session_key` or
  `update_based_on` the code in the link only names the response. The server
  makes a claim token on a guest's first save and stores its hash; the browser
  or app keeps the token. Reading, continuing, submitting, discarding and
  taking the response over after signing in need both. Anyone else with the
  link gets `409 response_started_elsewhere` and the new translatable text
  `label_started_elsewhere`. **A guest can no longer continue on another
  device.** `claim_token` is a new reserved question name.
- **A response opened by a link code keeps its own version.** Before, a
  signed-in participant with another unfinished response got that one's version.
- **The guest key and the claim token travel only as headers**
  (`X-SurveyJs-Guest-Key`, `X-SurveyJs-Claim-Token`), never in the URL, which
  ends up in logs; the server no longer reads `guest_key` or `claim_token` from
  the query. The manifest declares both headers in `security.requestHeaders`,
  so the host lets them through CORS for the app in a browser (Expo web, the
  CMS mobile preview). **`pluginApiVersion` is `0.4.0`: it needs a core with
  plugin API 0.4.0 and a web frontend on `@tpfwb/shared` 1.36.0 or newer**
  (an older frontend skips the plugin).
- **Guest keys are stored as a hash,** and no key comes from `Math.random`
  any more: an app without a secure random source gets its key from the server.
- **Versions live in the core revision journal** (C8); `survey_versions` is
  dropped without copying its rows (before 1.0 no data is migrated: reset the
  database, or publish each survey again). The published definition is a live
  copy on the survey. The versions endpoints
  name a version by its number and no longer return `definitionSha256`;
  publishing an unchanged definition makes no new version.
- **A deleted survey can be restored** with its versions, answers and access
  rights: `POST /admin/plugins/tpfwb-pl-survey_js/surveys/{id}/restore`, and the
  state **Deleted** in the survey list (`deletedItems` in the list response).
  Needs a core with `PluginDataTableInterface::restore()`.
- **Secrets are plugin settings:** `file_url_secret`, `visitor_secret` and
  `file_url_ttl_seconds`, overridden by the environment variables as before.
  **They no longer fall back to the host's `APP_SECRET`: set them after the
  update,** or uploaded files have no download links. The health check warns.
- **`file_url_secret` and `visitor_secret` are required** (`"required": true`
  in the manifest): the plugin page flags them until set.
- **`composer.lock` is tracked and includes `justinrainbow/json-schema`**
  (and its dependency `marc-mabe/php-enum`), which `composer.json` already
  required: CI's `composer install` and PHPStan/PHPUnit find
  `JsonSchema\Validator`.
- **Callers and names come from the host:** the controllers use
  `PluginCallerInterface`; the name other editors see comes from
  `PluginUserDirectoryInterface` and is never the email. A test refuses
  `_jwt_payload` in the code.
- **The install migration's `down()`** drops only the plugin's own tables.
  `Version20260522063620::down()` no longer removes catalogue rows (the host
  does that, F112); before 1.0 migrations are edited in place.
- **Compare versions in plain language.** The Versions tab's comparison
  starts with a few sentences generated from the changes ("Version 4 added
  German, French and Italian translations (22 texts each)"), lists
  translations once per language (expandable), names the older and newer
  version with date and publisher, shows the Creator's names for question
  types and properties, and gives a page a badge only when the page itself
  changed. Questions are matched by name, choices by value; reordering is
  only a note. The older version is always first, the dialog is wider and
  only the list of changes scrolls; the raw JSON is under **Technical
  details (JSON)**.
- **Usage tab.** A survey's Usage tab (`?view=usage`) and its delete dialog
  show the host's where-used list (C7, `api.ui.ResourceUsageList`): the pages
  (draft or published) and actions that use the survey; places the caller may
  not open are counted, never named.
- **Each answer names the page version it was given on.** Saving progress and
  submitting pass the checked page and section to the record writer
  (`section:`, contract C15), so the core stores the page version served
  (`page_ref`: `page:<id>@v<n>`, or `@draft` in an editor's preview) on the
  record and its history, as for a core form.

**Needs**

| Host piece | Floor |
| --- | --- |
| Backend plugin API | `0.4.0` (`pluginApiVersion`; `security.requestHeaders` / CORS for guest headers; record, table, file, caller and restore doors from 0.3.0) |
| TPF Workbench core | `compatibility.tpfwb` `>=0.2.0` (open floor; the API floor above is the real gate) |
| Web frontend / `@tpfwb/shared` | `1.36.0` or newer (plugin API 0.4.0; an older frontend skips the plugin). Must pass `page` to plugin styles and lend the HTML sanitizer and where-used list |
| Mobile app / renderer | `compatibility.mobile` `>=0.4.0` for uploads, microphone and the kept guest key (older apps degrade) |

Tag `v0.4.0` to publish the composer package, the web artifact and the mobile renderer. Set the required plugin secrets `file_url_secret` and `visitor_secret` after install.

#### Changed (admin screens)
- **Versions tab: who published.** "By" shows the publisher's name with the
  email under it (the email only for admins who may read users,
  `admin.user.read`). The versions endpoints return `createdBy`
  (`{ id, name, email|null }`, null for the system) instead of
  `createdByUserId`, resolved with one call to the host user directory
  (C34, `SurveyVersionAuthors`). Needs a core with C34.
- **Versions tab: no hash.** The list no longer shows each version's
  definition SHA-256; it meant nothing to editors and nothing used it.
- **Answers tab: photo, GPX and voice answers.** They no longer say "not
  visualized yet": photos and files are listed with a preview for images and
  an icon for other files, voice notes with a player and their length, GPX
  tracks with their distance and a small OpenStreetMap map (maps load when
  they scroll into view, the first 10). The dashboard rows carry signed file
  links like the response view.
- **Answers tab: no broken number charts.** A question survey-analytics would
  draw as a number chart (gauge, bullet) but that has no numeric answer, such
  as the video question, gets no chart instead of a "NaN / -2e308" axis.
- **Answers tab: dropdowns like the host's.** The chart type and order
  dropdowns look like a Mantine Select: the chevron sits in the field with no
  box, and the list opens docked under the field at its width, like the admin
  search, with a check mark on the chosen option instead of a filled pill
  (`admin/dashboard/dashboard.css`, scoped to the dashboard).
- **Feature flags** are read through one helper in the designer, the response
  view, the Answers tab and the web runtime.

#### Changed (app look)
- **The frame around the survey is HeroUI.** The load-error box with its Retry
  button and the notices are drawn with the app's own UI components when the
  app hands them over (`host.ui`, C35), so they follow the app's theme and
  light/dark mode; an older app keeps the plain look. The loading line is shown
  inside the survey's WebView.
- **Its texts are CMS fields.** New translatable section fields
  `label_load_error`, `btn_retry_label`, `label_session_expired` and
  `label_app_update_required` (with English defaults when empty); the loading
  line in the app now uses the existing `label_loading`. The web uses
  `label_load_error` as the title of its load error. "The section is missing a
  selected survey" stays English (an editor's setup error).
- **Status texts inside the survey follow dark mode** (loading, success and
  error lines of the WebView).
- **The survey follows the app's light or dark mode.** The app passes the
  typed `page` with `colorScheme` (and `locale`); the WebView applies SurveyJS's
  own default light or dark theme without its brand colours, so the app's blue
  stays. A switch while the survey is open is sent as `SET_THEME`. An older app
  passes only `values`, which still works.

#### Changed (survey language)
- **The survey follows the page's language.** On web the survey takes the
  language from the host's `page.locale` (plugin API 0.3.0), in the app from
  `values.language`, and switches when the participant changes the language
  (the app sends `SET_LOCALE`). A survey shows its translations for that
  language, else its default texts. SurveyJS's own words (Next, Complete, the
  required-field message) come in German, French and Italian; English ships
  with survey-core. Before, the survey always showed its default language.
- **Translation tab.** The Creator shows its Translation tab (it was hidden,
  `showTranslationTab` off by default), where an author adds languages and
  fills in every text of the survey per language. The designer loads every
  language SurveyJS ships (`survey-core/i18n`), so "Add Language" offers them
  all (it was disabled: only English was loaded).

#### Changed (custom question look and texts)
- **Translated texts.** The voice recording, GPX and video questions no longer
  show fixed English. Their button labels and hints (`recordText`,
  `recordAgainText`, `stopText`, `readyText`, `chooseFileText`,
  `chooseAnotherFileText`, `noFileText`, and the video's
  `requiredWatchMessage`, now localizable) are edited per language in the
  Creator like a title (Translation tab); empty means the English default.
  Status and error lines are English. The video's message lost its built-in
  de/fr/it texts: it is translated in the Creator like the others. The app's
  microphone refusal is sent as a reason (`denied`, `blocked`, `appTooOld`,
  `appNotReady`) and the question shows the matching text.
- **The survey's look.** The questions mount inside the question's content
  area, so SurveyJS keeps their title and padding (they used to replace the
  whole question). The record, stop and "choose a GPX file" buttons are the
  survey's own `sd-action` buttons instead of browser defaults; the recorder
  shows the recording time and the player only once there is a recording;
  the video fits its card. In the app the survey no longer has an 8 px white
  band above and below.

#### Changed (plugin API 0.3.0)
- **Only the plugin API.** The backend uses only the host's plugin API
  (plugins.md section 2a): grants through `PluginResourceServiceInterface`
  (C3; the plugin's own grant code and the `role_data_access` writes are
  gone), answers through the record writer (C20: `saveFor` for a signed-in
  participant, `saveWithoutOwner` for a guest, `deleteRecord`, column labels),
  the answer tables through `PluginDataTableInterface` (C31), files through
  `PluginRecordFilesInterface` (C32), the caller's id, timezone and
  permissions through `PluginCallerInterface` (C33), and for the public routes
  the public-section helpers, section interpolation and the response envelope
  (part of the plugin API since 2026-11-30).
- **Version pinning.** Every write names the survey version it was answered
  on (`res:surveyjs_survey:<id>@v<n>`, C19); a signed-in participant keeps the
  version they started on after a new one is published.
- **Placing a survey.** The section field is now `survey_id` and holds the
  survey's id (was `survey_js` with its key; `renamedFrom` keeps old
  sections). The core checks the editor may view the survey (C8,
  `resourceFields`); the plugin's own placing check
  (`SurveyJsSectionBindingSubscriber`) is gone. The survey picker converts an
  old key to the id when a section is opened.
- **Licence key setting.** The licence key is the plugin setting
  `license_key` (a secret the host stores, C14); `SURVEYJS_LICENSE_KEY` still
  overrides it.
- **Manifest.** `pluginApiVersion` `0.3.0`, `compatibility.tpfwb`
  `>=0.2.0` (open floor, as the compatibility policy asks), `compatibility.mobile` `>=0.4.0`; `ownedTables` lists only
  `surveys` and `survey_versions`. Shared `^1.31.0`.
- **Mobile uploads, voice recording and HTML texts (wave 9).** File answers
  upload in the app through the host (`host.upload`, after a progress save, at
  most 25 MB); the plugin's own question types (video, GPX without the map,
  voice recording, rich text as a plain box) run in the WebView with the web's
  code. A recording starts after the app asked for the microphone; a blocked
  permission opens the app settings. The section's messages show their
  formatting (DOMPurify with the host's inline rules, bundled in the WebView)
  and their links go through the host. A guest's key is kept on the device,
  so an unfinished survey is found again after the app was closed. Bridge
  protocol 3.
- **Microphone format.** A recording uses a format the browser supports
  (Safari and iOS record mp4); before, Safari refused to start.
- **Files are never stored in the answer.** A file question left on SurveyJS's
  "store as text" kept the file as base64 in the data cell; every file question
  now uploads, and the server drops a file entry sent as content.
- **Plugin question settings kept.** The video address, the GPX sampling and the
  recording length were dropped (registered before their component existed), so
  a video always said "No video URL configured". A failed GPX upload now says
  why instead of "Failed to parse GPX".

Wave 5 ships a migration, so the release is a **minor** version (plugin SemVer rule).

#### Changed
- **Mobile on SurveyJS 3 and the new contract (wave 9).** The WebView runs
  `survey-core` / `survey-react-ui` 3.2.5 with a look close to HeroUI (its
  blue, medium radius, system font) through the SurveyJS 3 tokens. Every call
  names `page_id` and `section_id` (query parameters) and sends the guest key
  as a header (see "The guest key and the claim token travel only as headers"
  above); the config echo and client limits are gone, the
  server decides. Reads `survey_js` (falling back to `survey-js`) and
  `close_modal_on_save`, and the refusal reason from the envelope. Without
  this the mobile part fails against a backend with wave 6 (400, no page or
  section).
- **Mobile matches the web runtime (wave 9).** Every setting comes from the
  server's `runtimeConfig` and "not active" from the server (the client window
  check and the limits sent with a submit are gone). The "Other" comment is
  stored as `<question>_Comment`. All the section's participant texts show as
  on web (as plain text; an empty one shows nothing, the error texts have a
  default). The autosave interval and the time limit work in the app and stop
  after a submit; after a submit the success texts show, also with once per
  user, and **new response** starts a fresh survey. A file question says
  uploads are not available in the app yet instead of keeping the file in the
  answer (uploads came later, see above). Bridge protocol 2; shared `^1.30.0`.
- **Guests can answer again.** The participant routes (`published`,
  `progress`, `submit`, `edit`, `files`, the file download) now say
  `"public": true`. Since the host's rule 4.9 (F09) a route that names no
  permission and is not public is refused, so every guest call got 401 and
  the host refused to install or update the plugin. An installed plugin
  needs an update for the host to write the flag.
- **Mobile: sign-in text and frame height.** A participant who never signed
  in sees the section's sign-in text instead of "Your session has expired"
  (the host marks every 401 it cannot refresh as expired). The survey frame
  follows its content, so a short step after a long survey no longer leaves
  a tall empty block.
- **Admin screens redone (wave 8).** The survey list is its own screen with
  search, a state filter and the host's table look; opening a survey shows its
  tabs **Design**, **Answers**, **Versions**, **Settings**, and the browser's
  back and forward buttons work. Buttons follow the caller's rights: the list
  reply now is `{items, canCreate}` and each survey carries `rights`
  (`update`, `publish`, `delete`) and `dataTableId`, so a read-only role no
  longer sees **New survey**, edit, publish, restore or delete. The editor is
  built once per survey (saving or publishing no longer reloads it and loses
  undo), is read-only without the update right, offers "load the saved
  version" or "overwrite" on a draft conflict, and warns before leaving with
  unsaved changes. Duplicate makes an unpublished draft. Modals and tables
  copy the host's `ModalWrapper` and admin table.
- **More room for the editor.** On the Design tab the Creator fills the
  screen's height instead of its 480px minimum; Save draft, Publish and the
  draft state sit at the right of the tab row, with a **Full screen** button
  that gives the editor the whole window. The survey header is one compact
  line like the host's app screens (**All surveys**, name, state, survey ID
  with a copy button).
- **Archived surveys stay visible (wave 8 fix).** The admin list left them
  out, so an archived survey vanished from every filter. The list now returns
  them; archiving shows a note with **Undo** and **Show archived**. The
  section's survey picker hides archived surveys, except one the section
  already uses (marked "archived").
- **Restore is described as it works.** It makes the chosen version current
  again and resets the draft to it; it creates no new version. The Versions tab
  marks the version participants get as current (it marked the newest) and
  offers Restore on every other one.
- **A refused publish is no longer shown as a conflict.** Save and publish
  refusals carry `data.reason` (`draft_conflict`, `answered_question_renamed`,
  `reserved_question_name`). Only a real conflict offers "load the saved
  version" or "overwrite"; a renamed answered question shows the message, and
  the editor carries on from the draft the server saved, so the next save is
  not reported as a conflict with itself.
- Smaller fixes from the full test: old links (`view=dashboard`) are rewritten
  in the address bar; an unknown or unshared survey says so in words; a blank
  name says "Enter a name."; the response lookup is hidden while a survey has
  no responses; unarchiving offers "Show active"; the archive note clears on
  the next action.
- Fixes from the code review: Delete shows only with the delete grant on the
  survey's data table too (once it has answers), as deleting checks; a survey
  without responses shows 0 answers instead of "no access"; the editor no
  longer warns about the user's own presence (the presence reply now carries
  `userId`) and only users who may edit announce themselves; after a restore
  the editor is rebuilt from the restored draft; a publish whose follow-up
  reload fails is not reported as failed; the delete dialog stays open and
  shows the error when deleting fails; the list looks up each data table once.
- **The list's filter card works like the host's.** Full-width search with a
  clear button, a **State** select, and **Apply Filters**, **Reset**,
  **Refresh** (as on Users or Data); the filters take effect on Apply. The
  State column, which read "Active" on every row, is gone; an archived survey
  has an **Archived** badge next to its name.
- **The editor follows saves made elsewhere.** A draft saved in another window
  or by another editor now reaches an open editor: without unsaved edits it
  loads the new draft and says so; with unsaved edits it keeps them, warns, and
  offers **Load the saved version** (saving still asks before overwriting). A
  new published version updates the header and the change count.
- **Survey realtime reaches the screens.** No survey event ever arrived: the
  plugin never granted its topics (the host subscribes only to granted topics),
  and it sent events under names `usePluginRealtime` does not listen for. A new
  `SurveyJsRealtimeGrantSubscriber` grants the answers topic for every survey a
  user sees and the editing topic for every survey they may edit; events are
  named `plugin/tpfwb-pl-survey_js/surveys/<id>/<topic>`. This also makes "someone
  else is editing" and the Answers tab's live counts work.
- **The editor's frame is clean.** The editor is clipped to its rounded frame
  (its square corners covered the frame's border), and the line under the
  side panel button joins the toolbar line instead of showing as a short
  loose dash.
- **Saving from the JSON Editor tab.** That tab takes its edits into the survey
  only when it is left (surveyjs/survey-creator#7212), so Save draft and
  Publish there sent the survey without them. Like the SelfHelp 1 plugin, they
  now show a note to check the changes in the Designer tab first; an edit in
  the JSON tab enables both buttons so the click reaches the note.
- **The Preview tab has room around the survey.** The theme removes the
  survey's own padding so it fills its page section; the Creator's preview now
  adds the spacing a section would give (smaller on a phone or tablet screen).
  Phones and tablets preview upright instead of SurveyJS's default landscape.
- **No Answers eye without access to the answers.** A row whose count is a
  dash has no eye, and its name opens Versions instead of an Answers tab that
  only says "no access".
- **SurveyJS shows up in the host's plugin health report.** `SurveyJsHealthCheck`
  now implements the host's `PluginHealthCheckInterface` and carries the
  `tpfwb.plugin.health_check` tag, so the plugin's Health tab and the doctor
  list its subchecks (`database`, `license-key`; an unreadable table is a
  failed subcheck, not an exception). Before, it had its own format and no tag,
  and the host never ran it. The plugin's own route
  `/admin/plugins/tpfwb-pl-survey_js/health` (`SurveysHealthController`) and the
  manifest `health` block are removed: the route had the same address as the
  host's report for this plugin and answered in its place.
- **The Creator no longer paints over the host's banners.** Its z-indexes
  (the side panel uses 1000) stay inside the editor frame, so the
  impersonation banner shows in full.
- **Fixes from the pre-PR review.**
  - A guest key no longer opens a response a signed-in user owns: a signed-in
    write clears the row's guest key, and guest lookups skip user rows. Before,
    the next anonymous person on the same browser got that user's answers.
  - Unsent answers the browser keeps (localStorage) carry their owner
    (`state.viewer` of the published survey: `user:<id>` or `guest`) and go back
    only to them, so after logging out the next person no longer sees a user's
    unfinished answers.
  - Once per user is all time even with a daily window: submit checks it the
    way the lockout does (`SurveySectionSettings::limitWindow()`).
  - Answer keys the core data table refuses no longer break every save. The
    "Other" comment is stored as `<question>_Comment` (the runtime sets
    SurveyJS's `commentSuffix`; a leftover `-Comment` is mapped). Publish and
    restore refuse question names the core cannot store (letters, digits, `_`
    and `.`, starting with a letter) or that the core reserves (`id`,
    `deleted`, ...); panel names are not checked.
  - A file question on the first page works without autosave: the runtime saves
    progress before the first upload.
  - After a submit the time limit and the autosave stop; **new response**
    really starts a new answer; an edit link whose response cannot be opened
    submits as a new answer instead of a refused edit.
  - Restore runs the publish guards (409 or 422 with a reason, 404 for another
    survey's version; the refusal shows in the restore dialog). The answered
    question guard now counts only questions with stored answers, so an older
    version without a newer, unanswered question can be restored.
  - The Answers tab of a survey without answers opens for every survey reader
    (empty charts) instead of being refused.
- **The response list, its delete and the dashboard's results table are gone
  (wave 8).** Listing, exporting and deleting answers is the core Data screen,
  linked from the list and the survey. The Answers tab keeps the counts, the
  charts (`survey-analytics`, Chart.js) and one response drawn as the survey
  with its PDF. Routes `surveyjs_admin_responses` and
  `surveyjs_admin_response_delete` and the `response_deleted` realtime event
  are removed; the dashboard summary no longer has `recent`. Tabulator and its
  stylesheets left the bundle.
- **New permission `surveyjs.survey.read`** opens the SurveyJS admin screens,
  like `admin.page.read` for pages. The admin page, its menu entry, the
  read-only routes and the response stream use it; changing a survey still
  needs `create`, `update`, `publish` or `delete`. Existing survey roles need
  `read` added, or they no longer open the screens.
- **Fields and styles come from the manifest (wave 7, rule 7.8).** `plugin.json`
  declares the style group, the `select-survey-js` field type, the plugin's
  fields and each style's field list; the host installer writes them.
- **Renamed in place:** field `survey-js` is now `survey_js`, style `gpxMap` is
  now `gpx-map` (`renamedFrom`, same rows, section values kept). Pages published
  before the update still name the old ones in their stored version until they
  are published again, so the backend and the runtime read `survey-js` when
  `survey_js` is empty, and `gpxMap` still draws the map. **Mobile apps built
  with the old plugin read `survey-js`: release mobile (wave 9) with or before
  this.**
- **`close_modal_on_save`** (the core form's field) replaces
  `close_modal_at_end`, which did nothing: after a submit the popup the page is
  shown in closes.
- **`gpx-map` draws `sample_points`:** a list of points (`{lat, lon}`,
  `{lat, lng}` or `[lat, lon]`) or a whole GPX answer, possibly through a
  variable. It read a `gpx_url` field that never existed.
- **New `update_based_on` and `auto_session_key`, as in SelfHelp 1.** With
  `update_based_on` naming a column (usually `extra_param_<name>` from the
  link), the survey continues the unfinished row holding the link's value;
  without the value it starts empty. `auto_session_key` gives each guest on a
  shared invite link a private `?sid=`, so guests never resume each other and
  the link continues the response on another device. The key is stored in the
  row; a finished row is never reopened; the browser's local draft is not used
  in these modes.
- **Standard envelope and request schemas (wave 6c).** Every reply of the
  plugin's API is the TPF Workbench envelope (`status`, `message`, `error`,
  `logged_in`, `meta`, `data`); a refusal's reason is `data.reason`. Every
  write request (submit, progress, survey create, update, draft, publish,
  presence) is checked against a JSON Schema the plugin ships under
  `backend/src/Resources/schemas/requests/`; a body that breaks it gets 400
  with the field errors. Needs `justinrainbow/json-schema` (the host has it).
- **Survey permissions and grants (wave 6b).** Four permissions,
  `surveyjs.survey.create`, `.update`, `.publish`, `.delete`, replace
  `surveyjs.surveys.manage`. A survey is the data-access resource type
  `surveyjs_survey` (H6): every admin action checks the permission and the
  grant on that survey; the list shows only readable surveys. The creator's
  roles that hold `create` get all four rights on a new survey. Publishing
  needs `publish` plus the update grant.
- **Answers' access is the data table's (wave 6b).** The dashboard, responses,
  PDF and response delete need the grant on the survey's data table; the roles
  that may edit the survey get it when the table is created. A file
  upload/download by staff checks the same grant.
- **Placing a survey needs a view grant on it (wave 6b),** checked on section
  save and import through the core event of H7.
- **The server decides, the client draws (wave 6a).** Every public call names
  the page and the section (`page_id`, `section_id`, `language_id`, `preview`,
  `route[...]`). The core checks the caller may use that section (page access,
  section on the page, condition, style) and every setting (once per user, once
  per window, open hours, login needed, labels, autosave, PDF) is read from the
  published section. The client sends no limits any more; a forged limit in the
  request is ignored. A guest on a section that needs a login gets 401 and a
  "Please sign in" notice.
- **The daily window is in the participant's timezone** (their profile, else
  the CMS default), computed on the server. Submitting outside it is refused
  (409, `not_active`).
- **Variables in the survey come from the section (H1).** `{{variables}}` in
  the survey's texts get the values valid at the section: user and system
  values, globals, route parameters, the section's `data_config` data. Replaced
  on text values only, never on the JSON as one string.
- The licence key is sent with the survey only when the section offers the PDF
  download. The survey reply is never cached (`Cache-Control: no-store`).
- **Answers in one home (wave 5).** A response is now only a row of the core
  data table `tpfwb_surveyjs_<survey id>`, written through
  `DataService::saveData()` and read through the data query engine. Progress of
  an unsubmitted survey is the same row with trigger `started` / `updated`;
  submitting makes it `finished`. So actions, audit, history, cache and user
  cleanup work for survey answers as for any form, and an admin sees
  unfinished responses in the Data screen.
- **One cell per question.** A matrix, multiple-text or dynamic-panel answer
  stays whole in one cell (JSON) instead of one `question.row` column per row.
- **Guests have no owner.** A guest's response is stored with no user (it was
  stored as user 1) and found again by its guest key: a random id the browser
  keeps and sends as the `X-SurveyJs-Guest-Key` header. The host BFF drops
  cookies the backend sets, so the `_tpfwb_sjs_vid` cookie never reached a browser
  and guest resume and guest limits did not work on web. A row keeps the guest
  key only when a guest wrote it.
- **Uploads are core form files.** An upload is stored by the core as a form
  file of the response's row (`var/form-files/user_<id>/…` or `guest/…`, a kept
  volume) and the answer names it by its key. The column is a file column, so
  the Data screen shows, downloads and zips the files, and deleting the table,
  a column or the user erases them, with no plugin code. The reserved column
  `uploaded_files` names every upload as soon as it is made. An answer may only
  name files of its own response. The core accepts audio, video and GPX up to
  25 MB, with the content checked against the extension. Participants open
  their files through short signed links (one hour). **Upgrade step:** files
  uploaded before are not carried over (their rows are dropped).
- The admin Responses list and detail read the data table and show unfinished
  responses; deleting a response is the core soft delete (history kept).
- Publishing refuses a question named like a column the system writes
  (`response_id`, `survey_revision`, `guest_key`, `language`, `page_no`,
  `id_users`, ...), with HTTP `422`.
- **SurveyJS 3.** `survey-core`, `survey-react-ui`, `survey-creator-core`,
  `survey-creator-react`, `survey-analytics` and `survey-pdf` move from 2.5.25
  to 3.2.5.
- **Surveys take the site's Mantine look.** The new stylesheet
  `frontend/src/theme/mantine-adapter.css` points the SurveyJS 3 design tokens
  (`--sjs2-*`) at Mantine's CSS variables. The survey, the Creator and the
  dashboard follow the site's primary colour, radius, font and light or dark
  mode with no plugin code. It replaces `theme/mantineBridge.ts`, which copied
  colour values in JavaScript.
- A question's error is shown under its field by default, as in a Mantine form.
  An author can still choose another place in the Creator.
- Each rendered survey sets `elementIdPrefix`, so two surveys on one page do
  not produce duplicate HTML ids.

#### Fixed
- **One copy of SurveyJS in the app's WebView.** The WebView build took
  `survey-core` for the web runtime files it borrows (languages, custom
  questions) from `frontend/node_modules`, so the bundle carried two copies
  (4.8 MB, now 2.9 MB) and the build failed where only the mobile part is
  installed (CI). `survey-core` is now deduped in `vite.webview.config.ts`.
- **Deleting a survey deletes its answers.** The survey's data table stayed
  as a live table. Deleting a survey now marks it deleted through the core,
  like a delete in the Data screen: the answers, history and files are kept
  until an admin erases them there, and the dialog says so. Once the survey
  has answers, deleting it also needs the delete grant on its data table.
- **Section texts are sanitized by the host.** A text the editor wrote as
  HTML went into the page unsanitized; it now goes through the host's
  `sanitizeHtml` (the core pages' rules). On a host without it the HTML is
  shown as plain text.
- **A refused upload says why** (wrong type, too large, too many files)
  under the question, instead of nothing.
- **The manifest declares `lookupExtend`.** It adds the resource type
  `surveyjs_survey` to a core lookup group; without the capability the
  installer refused the plugin.
- **`update_based_on` with a reserved column name.** A name the core keeps
  for itself (`record`, `user`, `scope`, …) was dropped on save, so every
  visit made a new row. Such a name is now ignored.
- **`gpx-map` broke the page layout.** Leaflet's stylesheet was never loaded,
  so the map tiles spilled out of the section; it is now part of the plugin
  stylesheet.
- **Every text the participant sees is a section field (translatable).**
  New: `label_survey_timeout` (the timeout reused the "not active" text),
  `label_login_required`, `label_loading`, `label_submitting` and
  `btn_new_response_label`; the success and error messages use the core form
  fields `alert_success_title`, `alert_success`, `alert_error_title` and
  `alert_error`. An empty text shows nothing: no message, the spinner alone,
  no "new response" button (never shown with once per user or per schedule
  either). Only the error texts fall back to a default. After a submit the
  success message shows, also with once per user; "survey done" is for
  coming back.
- **Licence badge.** The admin page no longer says "License not configured"
  when the licence could not be read (for example without permission).
- The browser could switch off a survey's limits: the backend believed the
  limits the client sent and checked no page or section (problem 1, F109).
- The plugin's backend tests failed when run without the host (the plugin CI):
  the host stubs are now loaded in plugin-only runs (`autoload-dev`).
- Submitting a survey with a matrix question failed (HTTP 400) when a row
  value contained a space: the split columns were keys the core refuses.
- The PDF of a response printed answers that look like HTML unsanitized; on
  the HTML fallback (no dompdf) a guest could place markup an admin's browser
  ran. Such answers now go through the HTML sanitizer.
- Deleting a user now deletes the files they uploaded to surveys; as core form
  files they go with the user's data.
- The Designer no longer shows "N unpublished changes" on a survey nobody
  edited. SurveyJS 3 renames some properties and drops default values when it
  loads a definition, so the published version is now normalized the same way
  (in design mode) before it is compared with the Creator's JSON.

#### Removed
- **The plugin's own file storage:** the table `survey_files` (dropped by
  migration `Version20261117132938`), `SurveyFileStorage`, the user-cleanup
  listener, the file delete route (clearing a file only changes the answer;
  the file stays in the response's history) and the settings
  `SURVEYJS_UPLOAD_DIR` and `SURVEYJS_UPLOAD_MAX_BYTES`. The download route is
  now `GET /plugins/tpfwb-pl-survey_js/files?k=…&e=…&s=…`.
- **Fields `survey-js-theme`, `dynamic_replacement`, `close_modal_at_end`
  (wave 7)** are no longer linked to the style. The installer leaves the field
  rows until the plugin is purged.
- **Old permissions (wave 6b):** `surveyjs.surveys.manage`, `view-responses`,
  `export-pdf`, `delete-responses`, `export-csv`, `export-xlsx`, `export-json`
  and `upload-files` (unused). The installer removes them on update; roles
  that held them need the new permissions and survey grants.
- **Client-sent configuration (wave 6a):** the `X-SurveyJs-Runtime-Config`
  header, the `enforce` limits and the `config` parameter are no longer read;
  `dynamic_replacement` and the `data_config` token map are replaced by core
  variables; the `choices/{token}` endpoint (it echoed client data back).
- **Plugin copies of the answers (wave 5).** The tables `survey_runs`,
  `survey_answer_links` and `survey_response_drafts` and the `survey_files`
  columns `id_survey_runs` / `id_survey_response_drafts` are dropped by
  migration `Version20261117132938`. Submitted answers stay in the data tables.
  Lost on purpose: the plugin's metadata about them (revision, visitor id) and
  unfinished drafts. Responses saved by a guest before the upgrade no longer
  count for guest limits.
- **Plugin CSV / Excel / JSON exports** (the routes
  `/surveys/{id}/responses/export/{csv,xlsx,json}` and their buttons): the
  core Data screen exports every data table, Excel included (core wave 4).
  Their permissions stay until wave 6 reworks the permissions.
- Drafts no longer expire after 30 days; an abandoned response stays as an
  unfinished row.
- `SurveyJsGdprService` (never called: the host has no such hook).
- The per-survey theme choice (Default, Modern, High contrast) in the survey
  settings, the section field `survey-js-theme` as a runtime input, and the
  Creator's Theme tab: on web a survey always looks like the site. The
  `surveys.theme_code` column, the `themeCode` API field and the
  `surveyJsTheme` lookup are still there and no longer read by the web part;
  a later wave removes them.

#### Added
- **Theme test page.** `npm --prefix frontend run dev:theme` opens a page with
  every SurveyJS question type next to real Mantine controls, in light and
  dark and with any primary colour. It runs without a TPF Workbench host.
- Tests that fail when a SurveyJS or Mantine update renames a variable the
  adapter uses, and when SurveyJS adds a question type the test page does not
  show.


### [0.3.4] - 2026-06-26

#### Changed
- **Immutable storage keys for survey answers (host issue #56).** Survey answers
  are written to the host `data_tables` keyed by `question.name`, which the host
  now treats as the permanent, immutable `data_cols.field_key`. The plugin now
  also forwards each question's **title** as the column's mutable
  `display_name`, so admin data views and CMS interpolation show the
  human-readable label while storage stays keyed by the stable question name.
  `SurveyAnswerNormalizer` emits an optional per-cell `title`, and
  `CoreDataTableWriter` passes those titles to `DataService::saveData()` as
  field labels. The label enrichment requires host **core `>=0.1.23`** (the
  version that added the `saveData()` field-labels parameter); it is a
  progressive enhancement, not a hard requirement, so `compatibility.tpfwb`
  stays `>=0.1.0`. On an older host the extra label argument is ignored: answers
  are still stored, only the column keeps its auto label instead of the question
  title.

#### Added
- **Question-name rename/removal guard.** Publishing a new survey version is now
  blocked (HTTP 409) when it renames or removes a `question.name` that already
  has stored responses, so historical answers cannot be orphaned or fragmented.
  Editing a question **title** stays free (it is only a display label), and
  adding new questions is always allowed.

> Patch release (no DB migration). Tag `v0.3.4` to publish the composer package
> and the mobile renderer. Recommended on hosts that ship the issue-#56
> `data_cols.field_key`/`display_name` split; older hosts are unaffected.

### [0.3.3] - 2026-06-25

#### Fixed
- **Survey "redirect on completion" was broken in the CMS live preview** (it
  worked in the standalone app). After submit, the mobile shell's web fallback
  did a same-window `location.assign(target)`, which navigated — and broke — the
  embedded preview iframe instead of the host app. The redirect now routes
  through the host: `SurveyJsStyle.handleRedirect` prefers the new
  `IMobileHostServices.navigate(target, external)` (renderer >= 0.3.0), so the
  host owns the router and an internal CMS target goes through the app's
  navigation stack while an explicit external URL leaves the app — correct in
  BOTH the native app and the live-preview iframe. This also makes internal
  redirects work on native, which the old shell did not support. The routing
  decision is extracted to the pure, exported `chooseRedirectAction()` and
  regression-tested (`__tests__/security/webviewNavigation.test.ts`). The plugin
  feature-detects `navigate`, so it degrades gracefully on a host older than
  renderer 0.3.0 (external opens; web falls back to the legacy assign).
- **Self-contained survey fonts in the web export / live preview.** The bundled
  survey-core theme shipped ~24 `@font-face` rules for "Open Sans" pointing at
  `fonts.gstatic.com`; under the runtime CSP (`font-src data:`) those requests
  are blocked and flooded the live-preview console with "fonts cannot be loaded"
  errors. `scripts/wrap-webview-html.mjs` now strips every external `@font-face`
  and aliases "Open Sans" to the device UI font, and a guard aborts the build if
  any font CDN URL remains. Locked in by
  `__tests__/security/webviewSelfContained.test.ts`.

#### Changed
- **`compatibility.mobile` corrected `^0.1.0` -> `>=0.2.0`.** The renderer
  contract uses pre-1.0 caret semantics, so `^0.1.0` matched only renderer
  `0.1.x` and (incorrectly) excluded the `0.2.0`/`0.3.0` images the plugin
  actually runs on — the source of the version warnings. The plugin genuinely
  requires the host-services bridge (renderer `>=0.2.0`) and optionally uses the
  `0.3.0` `navigate()` capability, so the open-ended `>=0.2.0` is the honest,
  warning-free range.
- **Mobile dev dependency `@tpfwb/shared` `^1.16.0` -> `^1.17.0`** (the
  `navigate` type lives there). The peer dependency stays `^1.16.0`: the plugin
  feature-detects `navigate` and runs against an older host.

> Patch release (no DB migration). Tag `v0.3.3` to publish the composer package
> and the mobile renderer (npm Trusted Publishing). Requires `@tpfwb/shared`
> `1.17.0` to be on npm first so the mobile lockfile resolves.

### [0.3.2] - 2026-06-25

#### Verified
- **WebView/iframe runtime is UI-only (architecture confirmed).** The SurveyJS
  runtime renders `survey-core` + `survey-react-ui`, owns validation + the UI
  lifecycle, and makes ZERO backend calls: it never receives the access token,
  never sends a backend header, and only emits typed bridge intents (`READY` /
  `LOAD_SURVEY` / `SAVE_PROGRESS` / `SUBMIT_SURVEY` / `RESIZE` /
  `REQUEST_REDIRECT` / `RUNTIME_ERROR`). The host shell owns every authenticated
  call (load / progress / submit), the single 401 refresh, session-expiry, and
  the completion redirect. Every bridge message is strictly schema-validated
  (`source` discriminator + type allow-list + per-type field checks) and unknown
  messages are dropped; WebView navigation is allow-listed and external redirects
  are host-approved. See `docs/developer/mobile-architecture.md`.

#### Fixed
- **Mobile survey load failed cross-origin with "Survey not available: Network
  Error".** The mobile `loadPublishedSurvey` sent the runtime-config echo as a
  custom `X-SurveyJs-Runtime-Config` request header. That header is not in the
  backend CORS allow-list (`Access-Control-Allow-Headers: content-type,
  authorization, x-client-type`), so a cross-origin mobile shell (the Expo web
  export, the CMS mobile-preview iframe, or the RN debugger) failed the CORS
  preflight (`400 Unauthorized header x-surveyjs-runtime-config`) and the survey
  load never reached the server — surfacing as an axios "Network Error". The
  config is now passed as the `?config=` **query param**, which the backend's
  `readRuntimeConfigFromRequest()` already accepts and which is CORS-safe (no
  preflight). The web frontend is unaffected (it proxies same-origin). This is a
  HOST→backend call (not a runtime call), carries only NON-SENSITIVE section
  settings (never a token/PII), and is required for the server-side "already
  completed" lockout pre-check that keeps mobile at full parity with web.
- **Automatic npm publish unblocked.** `mobile/package-lock.json` was pinned to
  an older version than `mobile/package.json`, so `npm ci` in `publish-mobile.yml`
  would fail and the tagged release never published the package (this is why the
  `v0.3.1` tag produced no `0.3.1` on npm). The lockfile is now synchronized, so
  the `v*` tag publishes the mobile renderer via npm Trusted Publishing (OIDC).
- **Frontend version alignment.** The `frontend/package.json` and `frontend/src/index.ts`
  `PLUGIN_VERSION` were missed during the 0.3.0 release and remained at 0.2.25.
  All version fields are now synchronized at 0.3.2.

> Note: `0.3.1` was tagged but its mobile npm publish failed on the lockfile
> drift fixed above, so `0.3.2` is the first build that actually ships the
> cross-origin load fix. Tag `v0.3.2` to release.

### [0.3.0] - 2026-06-24

#### Added
- **WebView SurveyJS mobile renderer with full web parity (native + web
  export).** The mobile package now hosts the **official SurveyJS runtime**
  (`survey-core` + `survey-react-ui`) inside an isolated, self-contained WebView
  — `react-native-webview` on native, a sandboxed `<iframe srcDoc>` on the Expo
  web export — driven by a typed `postMessage` bridge. Mobile renders the same
  survey JSON as web: same question types, validation, conditional logic,
  completion, and redirect. Submitting (including from the CMS mobile preview)
  stores a **real** `SurveyRun` identically to web (the backend has no
  preview/test branch).
- **Native host-owned auth/network via `@tpfwb/shared` `MobileHostServices`.**
  The WebView renders SurveyJS and owns the UI lifecycle but performs **no**
  authenticated network calls: it emits typed intents (`LOAD_SURVEY` /
  `SAVE_PROGRESS` / `SUBMIT_SURVEY`) and the native host calls `/published`,
  `/progress`, `/submit` with the bearer token + single 401-refresh retry +
  session-expiry handling. The WebView never sees the access token.
- **Self-contained runtime (no CDN).** The SurveyJS JS + CSS are bundled into a
  single HTML string (`build:webview` = Vite + `scripts/wrap-webview-html.mjs`),
  inlined into the published package; the runtime HTML carries a strict CSP
  (`connect-src 'none'`).
- New developer doc `docs/developer/mobile-architecture.md` and a rewritten
  `docs/user/mobile-guide.md` (WebView model + supported/unsupported question
  matrix).

#### Changed
- **`compatibility.mobile` raised `^0.1.0` → `^0.2.0`** — the mobile renderer
  contract (`@tpfwb/shared` `MOBILE_RENDERER_VERSION` 0.2.0) now includes the
  typed host-services bridge. This is the breaking-contract reason for the minor
  bump (pre-1.0, a `0.x` minor is a breaking change).
- **`react-native-webview` declared as a mobile `peerDependency`** (the host
  provides the native module; a plugin npm package cannot autolink native code).
- Version bumped to `0.3.0` across `plugin.json` (`version`, `mobile.version`,
  `backend.composer.version`), `composer.json`, `mobile/package.json`, and
  `mobile/src/index.ts` (`PLUGIN_VERSION`).

#### Removed
- The obsolete native read-only renderer and "open on web" normal path. There
  are no longer two competing SurveyJS renderers; "Open on web" remains only for
  a missing/incompatible mobile package.

#### Publish note
- No DB change / migration. The bump is **minor** because it raises the mobile
  compatibility floor (a breaking contract change pre-1.0), not because of a
  schema change. Tag the plugin (publishes `@tpfwb/pl-survey_js-mobile`)
  **before** tagging `tpfwb-mobile` (whose `tpfwb-mobile-preview` image
  bundles that version and must also carry `react-native-webview`). `@tpfwb/shared`
  must already be on npm at the version the mobile package builds against.


### [0.2.25] - 2026-06-24

#### Added
- **Interactive mobile SurveyJS renderer (web export) + automated npm
  publishing.** The mobile package now ships a real runtime, not just a
  read-only viewer: on the Expo **web** export (react-native-web, which is what
  the `tpfwb-mobile-preview` image ships) the `surveyjs` style renders the
  survey with the SurveyJS React library (`survey-core` + `survey-react-ui`) and
  mirrors the frontend runtime — fetch the published definition, render, save
  per-page progress, submit, and redirect at the end. On **native** (no DOM) it
  falls back to the existing read-only viewer + "Open on web". A platform
  dispatcher (`styles/SurveyJsStyle`) selects the renderer at runtime.

#### Changed
- **Mobile package renamed `@tpfwb/pl-survey_js-mobile` →
  `@tpfwb/pl-survey_js-mobile`** (the `@tpfwb` npm scope, matching
  `@tpfwb/shared`) and `plugin.json#mobile.readonly` flipped to `false`.
- **`plugin.json#mobile.package` / `version` updated** to the new scope/version;
  the mobile package declares `survey-core` + `survey-react-ui` as runtime
  dependencies and builds with `tsup` (externalizing react / react-native /
  `@tpfwb/shared` / the SurveyJS libs).

#### Publish note
- Code-only change (no DB change / migration), so per the TPF Workbench plugin SemVer
  rules this is a **patch** bump. The mobile package is published to npm by the
  new `publish-mobile.yml` workflow via **npm Trusted Publishing (OIDC)** — the
  same logic/structure as `@tpfwb/shared` (no stored `NPM_TOKEN`) — on the
  `v0.2.25` tag. The old `NPM_TOKEN`-gated mobile-publish step in
  `publish-to-registry.yml` was removed so the two workflows do not double
  publish.


### [0.2.24] - 2026-06-24

#### Added
- **Declared `compatibility.mobile: "^0.1.0"` in `plugin.json`.** This is the
  mobile-renderer-contract range (mirrors `@tpfwb/shared`
  `MOBILE_RENDERER_VERSION`) that this plugin's mobile package
  (`@tpfwb/pl-survey_js-mobile`) is built against. It is the second axis
  of the TPF Workbench Manager's dual-axis mobile gate (alongside the existing
  `compatibility.reactNative` / `compatibility.expoSdk`): the Manager reads it
  from the published plugin release descriptor and, for the selected
  `tpfwb-mobile-preview` image, decides whether this plugin renders
  **natively** (bundled + contract satisfied), **warns** (contract satisfied but
  not baked into the image, or a bundled-version drift — falls back to
  open-on-web), or **blocks** (the image's `mobileRendererVersion` does not
  satisfy the declared range). Web-only plugins omit the field and always
  open-on-web in the preview.

#### Publish note
- No DB change accompanies this metadata addition, so per the TPF Workbench plugin
  SemVer rules the next publish is a **patch** bump. The registry release
  descriptor is updated automatically on the `v*` tag — `build-plugin-release.mjs`
  already maps manifest `compatibility.mobile` → `release.compatibility.mobile`
  (pruned when absent), so no registry-side change is required to surface the new
  axis.


### [0.2.23] - 2026-06-16

#### Fixed
- **Surveys could not be created or submitted on a deployed instance
  (`403 "CSRF validation failed"`).** The admin and public browser API
  clients echoed the CSRF double-submit token from a hardcoded `tpfwb_csrf`
  cookie, but the host namespaces every cookie per instance
  (`tpfwb_csrf_<instanceId>`, derived from `<html data-tpfwb-instance>`; see the
  frontend's `config/cookie-names.ts`). On any manager-installed instance the
  real cookie is `tpfwb_csrf_<id>`, so the hardcoded lookup found nothing, sent
  no `X-CSRF-Token`, and the host BFF rejected every unsafe request — admin
  create / update / save-draft / publish / presence / delete **and** public
  submit / draft / file-upload — with `403 CSRF validation failed`. Both
  clients now read the token through a shared `api/csrf.ts` helper that
  derives the same per-instance cookie name the host uses (falling back to the
  un-suffixed cookie for dev checkouts, then scanning the jar so a present
  token is never missed). Covered by `frontend/src/api/csrf.test.ts`,
  including a regression asserting a stale un-suffixed `tpfwb_csrf` no longer
  shadows the namespaced token.

#### Changed
- Version bump to 0.2.23 across `plugin.json` (manifest + `backend.composer`
  + `mobile` mirrors), `composer.json`, `frontend/package.json`,
  `mobile/package.json`, and the `PLUGIN_VERSION` constants in
  `frontend/src/index.ts` + `mobile/src/index.ts`.

### [0.2.22] - 2026-06-12

#### Changed
- Version bump to 0.2.22.

### [0.2.21] - 2026-06-12

#### Changed
- **Open-ended core compatibility (ecosystem compatibility policy).**
  `plugin.json#compatibility.tpfwb` `>=0.1.0 <0.2.0` -> `>=0.1.0`. Plugins
  now declare an open-ended minimum on the core axis; `pluginApiVersion` is
  the breakage contract and the registry `blocked` flag / advisories handle
  retroactive breakage. This stops every future core minor (0.2.x, 0.3.x, ...)
  from being wrongly reported as incompatible by the backend update preflight
  and the manager update plan. Policy reference:
  `tpfwb-backend/docs/developer/26-plugin-compatibility-rules.md`.
- Version `0.2.1` supersedes the registry's `0.2.0` entry (which pinned
  `>=0.2.0 <0.3.0` and could not install on 0.1.x hosts). Patch-only release:
  no DB change, no migration, no code change beyond the manifest + version
  mirrors and their contract tests.

#### Changed
- **Ecosystem 0.1.0 version reconciliation.** Re-baselined this plugin to the
  pre-release `0.1.0` scheme shared by the whole TPF Workbench ecosystem (nothing is
  officially released yet, so no backward compatibility is kept):
  - `plugin.json#version`, `backend.composer.version`, and `mobile.version`
    `0.2.20` -> `0.1.0`; `frontend/package.json`, `mobile/package.json`, and the
    `PLUGIN_VERSION` constants in `frontend/src/index.ts` + `mobile/src/index.ts`
    follow.
  - `plugin.json#pluginApiVersion` `1.1` -> `0.1.0` (the unified SDK version the
    `@tpfwb/shared` package now exports); the web (`1.1`) and mobile (`1.0`)
    runtime registrations both move to `0.1.0`.
  - `plugin.json#compatibility.tpfwb` `>=8.0.0-dev <9.0.0` -> `>=0.1.0 <0.2.0`
    (pre-1.0 SemVer: each minor is breaking, so the range tracks one core minor).
  - Contract tests realigned: the frontend manifest guardrail, the mobile parity
    snapshot, and the backend manifest certification now assert the `0.1.x`
    scheme.

#### Added
- **Backend certification tests (ecosystem testing strategy, Slice 8C).**
  - `backend/tests/Service/SurveyResponseServiceTest.php` — unit coverage
    for the normal (non-edit) submission path: a finished submit creates a
    completed `SurveyRun`, writes one `SurveyAnswerLink` per normalized
    answer, records the data-table row id, publishes the realtime event,
    and enforces the once-per-user guard. Complements the existing
    edit-mode regression test.
  - `backend/tests/Service/SurveyDashboardServiceTest.php` — unit coverage
    for the dashboard summary + flattened results aggregations, including
    JSON answer decoding and the version/progress fallbacks.
  - `backend/tests/Certification/PluginManifestCertificationTest.php` —
    standalone certification that `plugin.json` declares a complete,
    self-consistent compatibility matrix + deny-by-default capability /
    trust-level contract (runs in plugin CI without the host checkout).
  - The runtime install-lifecycle certification lives in the host repo as
    `App\Tests\Certification\Plugin\SurveyJsPluginCertificationTest`, which
    runs this plugin's real manifest through the host's manifest,
    compatibility, and capability validators.
- **Frontend + mobile certification (ecosystem testing strategy, Slice 8D).**
  - `frontend/tests/e2e/creator.spec.ts` + `frontend/playwright.config.ts` —
    a release-tier Playwright golden that logs in as a manage-capable admin,
    opens the consolidated SurveyJS admin page, and reaches the Survey
    Creator (`.svc-creator` when a QA survey id is supplied). Self-skips
    when no QA stack env is configured, with login/list/creator perf budgets.
  - `mobile/__tests__/parity/registration.test.ts` +
    `mobile/vitest.config.ts` — the first mobile test: renderer-parity +
    registration snapshot for the read-only `surveyjs` style. Guards the
    "keep `PLUGIN_VERSION` in sync with `plugin.json`" footgun and the
    declared style/feature-flag contract.
  - CI: `validate-plugin.yml` now runs Vitest in the frontend and mobile
    jobs; new `plugin-certification.yml` runs the release-tier certification
    (backend PHPStan + PHPUnit, Playwright Creator E2E, mobile parity).

### 0.2.20 — 2026-05-28
 - update `@tpfwb/shared` to `v1.2.1`

### 0.2.19 — 2026-05-28

#### Fixed
- **SurveyJS Creator still showed the "developer license required"
  watermark even when `SURVEYJS_LICENSE_KEY` was configured.** The
  Designer page used to pass the license string through the
  `licenseKey` SurveyCreator constructor option, which `survey-
  creator-core` 2.5.x silently ignores (the symbol is no longer in
  its source). The supported v2.x path is the global
  `setLicenseKey()` exported from `survey-core`, called BEFORE
  constructing the Creator. `SurveyDesignerPage` now dynamically
  imports `survey-core` and invokes `setLicenseKey(license.licenseKey)`
  whenever `fetchLicenseKey()` returns a non-null key, then
  constructs the Creator without the unsupported option. The
  watermark disappears as soon as a valid key is provided. The
  public survey runtime (`SurveyRuntime.tsx`) was already using
  this API path correctly for the SavePDF feature and was not
  affected by this bug.

- **"Developer live reload" admin panel was shown to all admins on
  the SurveyJS plugin page.** The panel documents the dev-server
  install workflow (`install-local.mjs --symlink` +
  `npm run dev:runtime`) and is only useful to plugin developers
  iterating locally. It now renders only when the plugin runtime
  was loaded from a cross-origin location relative to the host
  page (i.e. an external Vite dev server like
  `http://localhost:5174`). Regular installs from the registry,
  archives, or connected sources resolve their entry through the
  host's own `/plugin-artifacts/...` origin, so the panel stays
  hidden. The check lives in the new
  `frontend/src/runtime-mode.ts` module and uses
  `import.meta.url` so it stays correct across every dev
  live-reload cycle (each re-import gets a fresh URL) without
  requiring a new field on the `IPluginApi` SDK contract.

#### Internal
- New small helper module `frontend/src/runtime-mode.ts` exporting
  `IS_DEV_RUNTIME` (computed once at module load). Used by
  `SurveyAdminPage` for now; available to any other admin/runtime
  module that needs the same signal in the future.


### 0.2.18 — 2026-05-28

#### Fixed
- **Dev live reload re-imported the entry but the browser served stale
  inner modules — visible changes required a hard reload.** After
  0.2.16 hardened the SSE pipeline and the host's URL handling, the
  full chain (`watcher → SSE → host re-import → registerOne`) ran
  end-to-end on every edit, the plugin re-registered correctly,
  yet the rendered UI kept showing the previous code until the
  user pressed F5 / Ctrl-R.

  Root cause (traced against Vite 7's source): Vite tracks two
  separate timestamps on every module in its graph,
  `lastInvalidationTimestamp` (server-side transform-cache
  invalidation) and `lastHMRTimestamp` (set only when invalidation
  is triggered through the HMR path). Vite's import-analysis
  plugin gates the `?t=<ts>` cache-bust on child import URLs on
  `lastHMRTimestamp > 0`, not on `lastInvalidationTimestamp`. With
  `hmr: false` (which middleware mode forces because the host page
  doesn't run Vite's HMR client) Vite's own watcher → moduleGraph
  chain only updates `lastInvalidationTimestamp`. The result was:
  1. We broadcast SSE → host re-imports
     `plugin.esm.js?_tpfwbDevReload=<newToken>`.
  2. Vite re-transformed the entry because its URL changed.
  3. The entry's inner imports kept their previous Vite-generated
     URLs (e.g. `/src/admin/SurveyAdminPage.ts?import` with NO
     `?t=` query) because `lastHMRTimestamp` had never been bumped.
  4. The browser saw the same inner-module URLs and returned the
     cached transforms from before the edit.
  5. The "fresh" plugin module imported the OLD inner exports.
     React's diff saw the same component types as before, nothing
     remounted, and no visual change appeared.
  6. Hard reload bypassed the browser module cache and worked.

  `scripts/dev-runtime.mjs` now calls
  `viteServer.moduleGraph.invalidateModule(mod, seen, Date.now(), true)`
  — with `isHmr = true` — for every Vite module mapped to the
  changed file before broadcasting the SSE reload. That's exactly
  what stamps `lastHMRTimestamp`, so the next entry transform
  emits fresh `?t=<timestamp>` queries on every importer of the
  changed file. The browser refetches them, the host receives
  genuinely new function references, React sees a new component
  type, unmounts the old subtree, and mounts the new code without
  a hard reload.

  The fix also normalises Windows-style chokidar paths
  (`D:\...\Foo.tsx`) to forward slashes before the moduleGraph
  lookup, because Vite's `fileToModulesMap` is keyed by normalised
  paths and a raw-path lookup silently returned `undefined` on
  Windows — the cascade was triggering correctly on Linux/macOS
  but no-op'ing on Windows, so the symptom looked identical to
  the un-fixed version on Windows hosts. Both the
  invalidate-hit and the no-modules-found cases now log a single
  `[dev-runtime] HMR-invalidated N module(s) for <path>` or
  `[dev-runtime] WARNING: no Vite modules tracked for <path> …`
  line on dev-server stdout regardless of `TPFWB_DEV_RUNTIME_DEBUG`,
  so a quick glance at the terminal confirms whether each edit
  reached the moduleGraph.

#### Internal
- Bumped to v0.2.18 to unblock validation; no schema or behaviour
  change beyond the dev-only invalidation fix above.


### 0.2.16 — 2026-05-28

#### Fixed
- **Dev runtime live reload silently no-op'd after the first transform.**
  The 0.2.14 / 0.2.15 fixes restored singleton identity between the
  dev bundle and the host, but on top of that, Vite 7's middleware
  mode chokidar watcher only registers the files Vite has already
  added to its module graph through prior transforms. After the
  browser loaded `plugin.esm.js`, the entry file plus its direct
  imports WERE tracked, but the watcher could silently skip emitting
  the `change` event to user listeners attached on
  `viteServer.watcher` in some edit cycles — particularly when an
  editor saves via atomic-replace (which chokidar surfaces as
  `unlink` + `add` rather than `change`). The dev runtime now:
  - explicitly tells chokidar to watch `frontend/src/` from boot, so
    the very first edit fires an event regardless of which Vite
    transforms have already happened,
  - listens for `add` / `change` / `unlink` (not just `change`),
  - skips events that originate outside the plugin tree (e.g. files
    chokidar surfaces inside `node_modules/.vite/deps/`),
  - applies a 1.5 s startup grace window so the chokidar catch-up
    scan triggered by the explicit `.add(srcDir)` call cannot
    broadcast a spurious reload to an EventSource that connects in
    those first few ms.
- **EventSource reload stream could be silently buffered.** The
  `/__tpfwb_plugin_reload` SSE response now sends a 2 KB padding
  byte burst and `retry: 1000` directive immediately on connect,
  flushes a `: ping\n\n` keep-alive every 25 s, and sets
  `X-Accel-Buffering: no`. This guarantees `EventSource.readyState`
  reaches `OPEN` and that idle connections cannot be torn down by
  upstream proxies / Windows TCP keep-alive policies during long
  edit-free intervals.

#### Added
- **`scripts/dev-runtime.mjs` is now self-diagnosing.**
  - Every SSE client connect / disconnect is logged unconditionally,
    including the `Origin` header, so it is obvious from the
    terminal whether the host EventSource actually reached the dev
    runtime.
  - Every reload broadcast prints
    `[dev-runtime] reload broadcast → N client(s) (M connected)`
    so you can see at a glance whether an edit produced an SSE
    fan-out (and whether the browser was attached at the moment).
  - Setting `TPFWB_DEV_RUNTIME_DEBUG=1` (or passing `--debug`)
    additionally logs every watcher event with its file path and
    every filter decision (`suppressed (within startup grace
    window)`, `ignored: path outside …`, `client write failed: …`),
    making it straightforward to localise a stuck reload chain
    without rebuilding the host.

#### Changed
- Bumped `plugin.json#version`, `backend.composer.version`,
  `mobile.version`, `frontend/package.json#version`, and
  `frontend/src/index.ts#PLUGIN_VERSION` from `0.2.15` to `0.2.16`.

### 0.2.15 — 2026-05-28

#### Fixed
- **`npm --prefix frontend run dev:runtime` crashed on startup with**
  `X [ERROR] The entry point "react" cannot be marked as external` /
  `X [ERROR] The entry point "react-dom" cannot be marked as external`.
  The 0.2.14 `vite.config.ts` set
  `optimizeDeps.exclude = [...PLUGIN_RUNTIME_SHIM_SPECIFIERS]` as a
  cold-start optimisation, but Vite's dep scanner already adds
  `react`/`react-dom` to esbuild's entry-points list when it walks
  `src/index.ts`. `exclude` then also adds them to esbuild's
  `external` list, and esbuild refuses to be told to bundle and
  externalize the same id, which aborts the dev server. The fix is
  to drop `optimizeDeps.exclude`: the shim plugin's `enforce: 'pre'`
  `resolveId` hook still intercepts every shimmed specifier BEFORE
  Vite's pre-bundled-dep redirect runs, so the pre-bundle sitting
  in `node_modules/.vite/deps/` is never actually loaded by the dev
  bundle. Production build path is unchanged.
- **Runtime self-reported version was stale.**
  `src/index.ts`'s `PLUGIN_VERSION` constant (passed to
  `definePlugin({ version })`) still read `'0.2.13'` after the 0.2.14
  manifest bump. The host's `PluginRuntime.registerOne()` refuses to
  apply a registration whose `version` mismatches the manifest entry,
  so once the dev server actually started serving the bundle the
  plugin would have been silently dropped with a
  `registrationMismatch` warning. The constant is now bumped to
  `'0.2.15'` alongside `plugin.json`, `backend.composer.version`,
  `mobile.version`, and `frontend/package.json#version`.

### 0.2.14 — 2026-05-28

#### Fixed
- **Dev runtime live reload broke after the first edit cycle.** When
  `npm --prefix frontend run dev:runtime` served the plugin through
  Vite middleware mode, the `tpfwb-runtime-shim` Vite plugin was
  gated to `command === 'build'` and therefore never ran in dev.
  Vite's default resolver then pointed bare specifiers (`react`,
  `@mantine/core`, `@tanstack/react-query`, …) at the plugin's own
  `node_modules`, so the dev bundle ran against a SECOND React copy
  and the host's hooks could not see the plugin's components after
  the SSE reload re-imported the entrypoint. The shim plugin now
  runs in BOTH build and dev: in dev it inlines the host's shim
  payload, so the dev bundle reads from the host's
  `globalThis.__TPFWB_RUNTIME__` and shares singletons with the
  host shell just like the production build does. Live reload now
  works end-to-end through the SSE stream + cache-busted re-import.

#### Changed
- The plugin's `frontend/vite.config.ts` and `scripts/dev-runtime.mjs`
  now read the canonical singleton list, the host import map, and
  the runtime-shim base path from `@tpfwb/shared/plugin-sdk`
  (`PLUGIN_RUNTIME_SHIM_SPECIFIERS`, `PLUGIN_RUNTIME_IMPORT_MAP`,
  `PLUGIN_RUNTIME_SHIM_BASE_PATH`). The previous hand-maintained
  arrays/maps duplicated the host's list and drifted whenever the
  host added a new singleton. Removing the duplication fixes the
  long-standing problem where `react/jsx-dev-runtime` and other
  dev-only specifiers were missing from the externalisation set.
- Bumped `@tpfwb/shared` peer/dev dep from `^1.1.0` to `^1.2.0`
  for the new runtime-shim contract export.
- `frontend/package.json` version + `plugin.json#version` +
  `plugin.json#backend.composer.version` +
  `plugin.json#mobile.version` bumped to `0.2.14` (patch — pure
  build + dev fix, no schema change, no migration).

### 0.2.13 — 2026-05-27
 - new build

### 0.2.12 — 2026-05-27
 - build `standalone` and `connected` versions

### 0.2.11 — 2026-05-27
 - new build strucutre

### 0.2.10 — 2026-05-27
 - add proper installation `mode`

### 0.2.9 — 2026-05-27
 - change signed files

### 0.2.8 — 2026-05-27
 -  adjust the installation build

### 0.2.7 — 2026-05-27

#### Added

- **Inline survey rename**. The surveys list now exposes a pencil
  icon next to each name plus a **right-click → Rename** context menu;
  the Designer header lets you double-click the title (or click the
  pencil icon) to rename without leaving the editor. Press `Enter` to
  save and `Esc` to cancel. The Settings tab still works for renames
  too — the inline shortcuts are an additive, friendlier path.
- **Designer change detection + change counter**. The Designer header
  now compares the live Creator JSON against the last published
  revision after every Creator mutation and shows an orange
  "N unpublished changes" badge with a structural change count. The
  **Publish** button:
  - is rendered in the warning (`orange`) color so it never looks like
    a passive secondary action,
  - is **disabled when there are no changes** (preventing redundant
    revisions with identical SHA-256), and
  - displays the change count inline (`Publish (3)`) so the admin
    knows exactly how big the publish will be.
- **Versions tab — side-by-side comparison**. The Versions tab now
  carries a checkbox per row to pick a base + target version and a
  **Compare selected** action that opens a structural diff modal.
  Diffs categorise changes as `added` / `removed` / `modified` /
  `moved` / `setting`, with old/new value snapshots for settings.
  Both the Designer badge and the comparison modal share the new
  `definitionDiff.ts` engine so semantics stay consistent across the
  UI.
- **Restore guidance**. The restore confirmation dialog now spells
  out that restore is non-destructive (creates a new revision, leaves
  historical responses attached to their original revision) so
  operators understand what they are committing to.
- **Single-version API endpoint**. `GET /admin/.../surveys/{id}/versions/{versionId}`
  returns one version with its full definition. Used by the
  comparison modal to fetch two definitions on demand without
  inflating the list response.

#### Fixed

- **Designer required a full page reload to switch surveys.** When
  navigating between two surveys via `?id=` URL changes, the Designer
  state (creator instance, draft cache, change count) carried over
  from the previous survey, leaving the editor frozen on the wrong
  JSON. The page now resets all state on `surveyId` change and rebuilds
  the Creator on the new survey's draft.
- **Plugin runtime import map was rendered inside React's tree.**
  React 19 logged a dev-only warning ("Encountered a script tag while
  rendering React component") and could strip the script during
  client-side navigation, leaving subsequent plugin imports unable to
  resolve bare specifiers like `@tpfwb/shared/plugin-sdk`. The host
  layout now streams the import map through `useServerInsertedHTML`
  (new `PluginImportMapInjector` client component) so the browser
  parses it before any module script runs and React's reconciler
  never touches it. *(Host frontend change — tpfwb-frontend.)*

### 0.2.6 — 2026-05-26

#### Changed

- **Plugin API routes are now host-persisted, not event-registered.**
  The host (`tpfwb-backend` ≥ pre-release) replaced the event-
  based `ApiRouteRegistryEvent` with a database-backed pipeline: the
  installer's `PluginApiRouteSynchronizer` reads `plugin.json#apiRoutes`
  and writes one row per route into `api_routes` (tagged with
  `id_plugins`), linked to permissions via `rel_api_routes_permissions`.
  `ApiRouteLoader` then loads plugin routes through the same
  DB-backed pipeline used for core routes and filters out rows whose
  owning plugin is disabled. To match the new contract:

  - `plugin.json#apiRoutes` now declares `controller`
    (`Humdek\SurveyJsBundle\Controller\Api\V1\…::method`) and
    `requirements` (regex per path placeholder) for every route, so
    the host can validate the manifest, resolve permissions, and
    build the `api_routes` row up-front.
  - `backend/src/EventSubscriber/SurveyJsApiRouteSubscriber.php`
    and its `App\Plugin\Event\ApiRouteRegistryEvent` stub were
    removed — the manifest is now the only source of truth.
  - The plugin's migration still seeds the eight
    `surveyjs.surveys.*` permissions and links them to the `admin`
    role so administrators get full access out of the box.
  - The vendored `docs/plugins/plugin-manifest.schema.json` was
    refreshed to the host's canonical copy (which now requires
    `controller` on every `apiRoutes` entry and accepts optional
    `version` / `requirements` / `params` / `permission` /
    `permissions`).

  No DB schema change — this is a code-level change only (patch
  bump per the host's plugin version semantics).

### 0.2.5 — 2026-05-26

#### Fixed

- **Admin Surveys page now loads.** Browser-side API clients were
  hitting the Symfony route prefix (`/cms-api/v1/...`) directly,
  which 404'd against the Next.js dev server because the host
  frontend funnels every API call through its BFF proxy at
  `/api/[...path]`. The plugin now uses the BFF-relative form
  (`/api/admin/plugins/tpfwb-pl-survey_js/...` and
  `/api/plugins/tpfwb-pl-survey_js/...`); the proxy validates CSRF,
  attaches the httpOnly JWT, and forwards to
  `/cms-api/v1/...` on the Symfony backend. Affected files:
  `frontend/src/api/surveys-admin.ts`, `frontend/src/api/surveys.ts`,
  `frontend/src/index.ts` (license-key health check),
  `frontend/src/admin/SurveyResponsesPage.tsx` (PDF download link),
  and the `select-survey-js` field renderer comment.

#### Changed

- **Migrations consolidated into a single install file.** The plugin
  is still pre-release, so the schema + CMS surface registration that
  used to be split across `Version20260522063620`,
  `Version20260525200000`, and `Version20260525200500` now lives in a
  single `Version20260522063620.php`. Fresh installs (and
  `tpfwb:plugin:install` followed by enable) run one migration
  that creates the six plugin-owned tables (`surveys`,
  `survey_versions`, `survey_runs` with `visitor_id`,
  `survey_answer_links`, `survey_response_drafts`, `survey_files`),
  seeds the full field set (including `timeout`,
  `dynamic_replacement`, `own_entries_only`, `data_config`,
  `allow_anonymous`, `sample_points`), and registers all eight
  permissions (`surveyjs.surveys.{manage, view-responses, export-pdf,
  delete-responses, export-csv, export-xlsx, export-json,
  upload-files}`).

#### Upgrading from 0.2.x

This release REPLACES the migration set. Reinstall the plugin
locally to apply the unified migration:

```bash
node scripts/install-local.mjs --symlink
```

The install script purges the previous install (which drops the
plugin-owned tables thanks to `id_plugins` tagging) before
re-running the consolidated migration.

### Unreleased

#### Added

- Legacy `sh-shp-survey_js` plugin parity: anonymous submissions via
  signed `_tpfwb_sjs_vid` visitor cookie (`VisitorIdResolver`), cross-device
  draft autosave with server-side `survey_response_drafts` table +
  client-side `LocalDraftStore`, client-side `CountdownTimer` timeout
  enforcement, schedule (`start_time`/`end_time`) gating, edit mode via
  `?record_id=`, URL-parameter forwarding through `extra_param_<key>`
  SurveyJS variables, and the `label_survey_done` / `label_survey_not_active`
  Markdown messages.
- Secure file pipeline: new `SurveyFile` entity + `SurveyFileStorage`
  (private uploads under `var/plugin-data/tpfwb-pl-survey_js/uploads/`),
  HMAC-signed download URLs via `SignedFileUrlService`, SurveyJS
  upload/download/clear events wired through the plugin's secure
  `/files` endpoints, and graceful promotion of draft files to runs on
  submission.
- All four custom question types: rich-text (via the host's Tiptap
  adapter), video (with required-watch segment enforcement), GPX
  (file picker → in-browser parse → Leaflet preview → upload), and
  microphone (`MediaRecorder` → upload pipeline). Each is gated by an
  individual feature flag so existing surveys keep working.
- Server-side `{{token}}` interpolation (`SurveyDataInterpolator`) with
  JSON-injection-safe substitution. Tokens declared in `data_config` /
  `dynamic_replacement` are replaced inline; URL params can override
  declared tokens but cannot inject new ones.
- Server-side export endpoints for CSV (UTF-8 BOM, Excel-friendly
  delimiters), XLSX (when `phpoffice/phpspreadsheet` is installed) and
  JSON (streaming so wide surveys do not buffer in PHP memory). Per-
  response PDF endpoint (`/responses/{rid}/pdf`) uses `dompdf/dompdf`
  when available, gracefully falls back to a print-friendly HTML page
  otherwise.
- Runtime "Save as PDF" navigation button gated by the `save_pdf`
  section field. Uses `survey-pdf` when installed, falls back to the
  browser print dialog so the button keeps working everywhere.
- Dashboard rewrite: Tabulator-backed results table with persisted
  column layout per survey, SurveyAnalytics chart panel (with
  graceful fallback when the optional `survey-analytics` package isn't
  installed), Mantine-themed export menu, realtime refresh on
  `surveys/{surveyId}/responses`, and a new "Versions" tab listing
  every published revision with restore support.
- Responses page enhancements: filter input, per-row delete + open-PDF
  actions, server-side export menu, realtime live updates.
- `surveyjs.surveys.delete-responses`, `surveyjs.surveys.export-csv|
  xlsx|json`, `surveyjs.surveys.upload-files` permissions wired
  through `plugin.json` and seeded by Doctrine migration
  `Version20260525200000`.
- Backend tests under `backend/tests/Service/` for
  `SignedFileUrlService`, `SurveyDataInterpolator`,
  `VisitorIdResolver`, and `SurveyResponseService` edit-mode submit
  path (`SurveyResponseServiceEditModeTest`). Frontend Vitest
  scaffolding under `frontend/tests/` covers `markdown`,
  `LocalDraftStore`, `CountdownTimer`, and `extractUrlParams`.
- QA scenarios catalogue at `docs/qa-scenarios.md` documenting every
  legacy-parity behaviour we expect operators to validate against.

#### Fixed

- Export endpoints now enforce per-format permissions. The single
  `/admin/surveys/{id}/responses/export?format=...` route used to
  resolve to one permission entry in `plugin.json`, so the
  `export-csv` / `export-xlsx` / `export-json` permissions seeded by
  `Version20260525200000` were never actually checked. The route is
  now split into three real endpoints (`.../export/csv`,
  `.../export/xlsx`, `.../export/json`) — each declared in both
  `SurveyJsApiRouteSubscriber` and `plugin.json` with its specific
  permission — and `buildResponsesExportUrl()` builds the matching
  URLs. The runtime export menu calls the format-specific URLs;
  scheduled callers must update any hard-coded `?format=...` URLs.
- File upload (`POST /surveys/{surveyId}/files`) now enforces
  ownership of the supplied `responseId`. Anonymous callers must hold
  the matching `_tpfwb_sjs_vid` visitor cookie for the draft/run they
  are uploading into; authenticated callers must own the draft/run
  (or hold `surveyjs.surveys.view-responses`). This closes the gap
  where the seeded `surveyjs.surveys.upload-files` permission could
  not be enforced as a static route permission because the endpoint
  must remain reachable for anonymous respondents.
- Edit-mode submit (`enforce.editMode === true`) now updates the
  existing `survey_runs` row in place instead of creating a second
  run with a fresh `response_id`. The corresponding `data_rows` row
  is rewritten through `DataService::saveData(..., ['id' => $row])`,
  the previous `survey_answer_links` are replaced atomically, and
  `completed_at` is preserved. Edit attempts against runs owned by
  another user/visitor are rejected with HTTP 403; missing
  `responseId` or unknown ids return HTTP 404.
- Frontend API clients (`frontend/src/api/surveys.ts`,
  `frontend/src/api/surveys-admin.ts`, the runtime license-key health
  check in `frontend/src/index.ts`, the responses-page PDF link and
  the survey-select field renderer) now call the real backend
  prefixes `/cms-api/v1/plugins/...` and
  `/cms-api/v1/admin/plugins/...`. The previous `/api/plugins/...`
  and `/api/admin/plugins/...` paths were leftovers from a different
  host conventions and 404'd against the route table registered by
  `SurveyJsApiRouteSubscriber`.
- `markdown.ts` now renders inline backtick code as `<code>...</code>`
  with HTML-escaped content. The implementation previously left
  backticks as literal characters even though `markdown.test.ts`
  expected the inline-code rendering, so the suite was red.

#### Tests / coverage status

Phase 6 of the parity plan is **in progress**, not completed. The
new tests added in this changeset cover the critical fixes above
(edit-mode submit happy + reject paths) but the full Phase 6
checklist still has open items:

- `SurveyResponseServiceTest` — once-per-user, per-schedule,
  anonymous + visitor cookie, draft promotion (only the edit-mode
  subset ships today).
- `SurveyResponseDraftServiceTest`, `SurveyFileStorageTest`,
  `SurveyExportServiceTest`.
- Symfony `WebTestCase` coverage for the public/admin API (upload,
  signed download, exports, edit mode, permission enforcement).
- Vitest coverage for `SurveyRuntime` lifecycle, custom question
  types and the dashboard renderer.
- Mobile read-only regression test.

These remain explicit follow-ups.

### [0.2.2] — Unreleased

#### Added

- `response_id` is now written into every CMS form-data row created by
  `CoreDataTableWriter` (cell is auto-created in `data_cols` on first
  submission). Operators can now look at a row in CMS Data Management
  and trace it straight back to a survey response in the dashboard
  without having to join the plugin-owned `survey_runs` table.
- Server-side enforcement of `once_per_user` / `once_per_schedule` in
  `SurveyResponseService::submit`. The runtime forwards the section's
  flags through a new `enforce: { oncePerUser, windowStart, windowEnd }`
  payload field; the backend rejects duplicate completions with
  HTTP 409 (`reason` discriminator: `already_submitted_once` /
  `already_submitted_in_window`) and HTTP 401 when authentication is
  required but missing (`reason: authentication_required`). The
  client-side flags continue to work for UX; this is the bypass-proof
  backstop.
- `SurveyRunRepository::findLatestCompletedForUser(Survey, userId,
  windowStart?, windowEnd?)` powers the new guard and is reusable from
  any caller that needs to know whether a user already completed a
  run.

#### Added

- Local runtime dev server (`npm --prefix frontend run dev:runtime`) for
  live-reloading SurveyJS plugin UI through the host runtime without
  rebuilding/reinstalling the plugin after every frontend change.
- Survey drafts are now stored separately from published versions, with
  conflict-safe save/publish APIs, restore-version support, and
  collaborative editing presence events.

#### Changed

- Survey creation now asks only for a name. The backend generates the
  stable survey ID automatically; admins can rename and retheme the
  survey later from Settings.
- SurveyJS admin is organized around a selected survey workspace so
  Designer, Responses, Dashboard, and Settings always keep survey
  context visible.

#### Fixed

- Survey submissions now keep answer values in the plugin response
  metadata while still writing the same values into the CMS data table,
  so the Responses/Dashboard views and the CMS data browser show the
  submitted data.
- `scripts/build-tpfwbplugin.mjs` now writes archive-root-relative paths
  in `artifacts/SHA256SUMS` (`<hash>  artifacts/<file>`). The host's
  `PluginArchiveValidator` rejects unprefixed paths as a
  zip-slip / signed-payload-smuggling defence, so the previous
  layout produced "SHA256SUMS entry must be archive-root-relative
  and live under artifacts/" install errors.
- `scripts/build-tpfwbplugin.mjs` now feeds `sha256-`-prefixed digests
  into `sign.mjs build-payload` (matches the SRI /
  `PluginArchiveValidator::normaliseChecksum()` convention).
  Previously the canonical signed payload diverged from the host's
  recomputed payload by exactly that prefix, surfacing as
  "Canonical signed payload mismatch" once the SHA256SUMS layout
  was fixed.
- `selfValidate()` resolves SHA256SUMS lines from the staging root
  instead of the staging `artifacts/` dir so it matches the new
  prefixed layout.

#### Changed

- Single cross-platform Node scripts replace the previous PowerShell
  / Bash duplicates:
  - `scripts/install-local.{ps1,sh}` → `scripts/install-local.mjs`.
  - `scripts/publish-to-registry.{ps1,sh}` → `scripts/publish-to-registry.mjs`.
  Same command on PowerShell, Git Bash, WSL, macOS, and Linux —
  no more "wrong shell" syntax errors.
- `.github/workflows/publish-to-registry.yml` calls
  `node scripts/publish-to-registry.mjs` instead of `bash`.

#### Added

- `.env.example` documents every env variable the build / install /
  publish scripts read (signing keys, admin token, host base URL,
  backend path, registry path). Every script auto-loads
  `<plugin>/.env` via Node 22's `process.loadEnvFile`, so plugin
  authors can keep their local dev keypair next to `plugin.json`
  instead of exporting it in every shell. Real `process.env`
  values still override `.env`, which keeps CI secrets dominant.

- `plugin.json` `compatibility.tpfwb` bumped from `^2.0` to
  `>=8.0.0-dev <9.0.0` so the install policy accepts the current
  TPF Workbench host (which reports `8.0.0-dev`).

#### Docs

- `README.md`, `docs/install.md`, `docs/publish.md`, `docs/secrets-setup.md`
  and `AGENTS.md` updated to reflect the `.mjs`-only script layout,
  the `.env` workflow, and the SHA256SUMS prefix fix. Every
  reference to `install-local.{ps1,sh}` / `publish-to-registry.{ps1,sh}`
  has been replaced with the canonical `node scripts/<name>.mjs`
  invocation.

### [0.1.0] — 2026-05-22 (pre-release)

#### Added

- End-user [Install guide](docs/install.md) covering the three install paths (UI registry → Available tab; UI local paste; terminal one-shot via `scripts/install-local.{ps1,sh}`).
- End-user [Publish guide](docs/publish.md) explaining how to publish the plugin so admins can install it from the new **Available** tab.
- Cross-platform install scripts under `scripts/`:
  - `install-local.ps1` — Windows / PowerShell.
  - `install-local.sh` — macOS / Linux / WSL.
  Both add a Composer path repo, call `tpfwb:plugin:install`, and run `npm link` on the frontend/mobile packages so the host dev servers resolve the plugin without a registry round-trip.
- End-user [User guide](docs/user-guide.md) and [Mobile guide](docs/mobile-guide.md) covering survey creation, publishing, version comparison/restore, embedding via the `surveyjs` style, response collection, and mobile behaviour.
- Vendored copy of the host's `plugin-manifest.schema.json` under `docs/plugins/` so CI manifest validation works without a public host repo checkout.
- PHPStan host-event stubs (`backend/stubs/host-events.php`) so the plugin lints cleanly outside the host autoload path.

#### Changed

- **Versioning**: bumped to `0.1.0` across `plugin.json`, `frontend/package.json`, and `mobile/package.json` to reflect pre-release status (no public 1.x has shipped yet).
- **Package alignment**: plugin frontend now declares peers compatible with the host frontend stack — React `^19.2.0`, Mantine `^9.0.0`, `@tpfwb/shared` `^1.0.4`. Mobile peer set narrowed to React `^19.2.0`, React Native `^0.83.0`, `@tpfwb/shared` `^1.0.4`. Tiptap is no longer declared as a runtime dep — the plugin uses the host's Tiptap via `IRichTextEditorAdapter`.
- Bumped peer + dev dependency on `@tpfwb/shared` to `^1.0.4` (now exports `usePluginRealtime` + Tiptap adapter types).
- Survey Designer + runtime style now render through Mantine primitives (`Paper`, `Alert`, `Loader`, `Stack`, `Box`) for consistent admin UX.
- `HumdekSurveyJsBundle::loadExtension()` updated to the Symfony 7.4 `AbstractBundle` signature; `services.php` now imports the configurator's `service()` helper explicitly.
- `validate-plugin` workflow now (a) falls back to the vendored manifest schema when the host repo is private, (b) drops `npm ci` in favour of `npm install --legacy-peer-deps` so plugin lock-less repos no longer fail the "lock missing" branch.

#### Fixed

- Backend `SurveysAdminController::update()` no longer relies on an unreachable `$body['themeCode'] === null` branch (use `array_key_exists()` instead of `isset()` so explicit null clears the theme).

### Pre-`0.1.0` (initial development)

Folded into `0.1.0` above. Initial development scope:

- Backend Symfony bundle with `Survey`, `SurveyVersion`, `SurveyRun`, `SurveyAnswerLink` entities.
- Public + admin API routes under `/cms-api/v1/admin/plugins/tpfwb-pl-survey_js/*` and `/cms-api/v1/plugins/tpfwb-pl-survey_js/*`.
- Frontend npm package contributing the `surveyjs` runtime style + `gpxMap` standalone style.
- Mantine theme bridge for both the SurveyJS Creator and the runtime renderer.
- Tiptap-based rich-text question + Creator property editors via the host `IRichTextEditorAdapter`.
- Optional GPX (Leaflet) and Video question types behind feature flags.
- Readonly mobile package with an "Open on web" fallback for unsupported question types.
- Mercure-driven realtime topics: `surveys/{surveyId}/editing` for collaborative editing and `surveys/{surveyId}/responses` for live response streams.
- Health-check endpoint + service id `humdek.surveyjs.health_check`.
- Admin-only license-key endpoint (env var `SURVEYJS_LICENSE_KEY`).
