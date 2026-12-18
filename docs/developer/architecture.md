# tpfwb-pl-survey_js — Architecture

Audience: Developers and technical operators.
Status: active.
Applies to: TPF Workbench SurveyJS plugin (tpfwb-pl-survey_js).
Last verified: 2026-12-18 (state `viewer` is `user:<public id>` or `guest`); 2026-12-18 (submit answer `recordId` is the record's public id; host row keys `public_id` / `owner_public_id` are not survey answers); 2026-12-17 (public record ids, `res:` tags, presence on the host stream, submit `prompt`; `@tpfwb/shared` 0.1.3); 2026-12-12 (rebrand names; generated plugin-bundles file referred to without the host path that P2 still renames); 2026-12-10 (plugin texts through the host, host sanitizer for section HTML, error codes; task `2026-12-04-text-store` part 7); 2026-12-08 (architecture cleanup part 4: empty Deptrac baseline, `ServiceException` in PluginApi, request context, F588 path prefixes); 2026-12-08 (structure checks: Deptrac + frontend/mobile ESLint layer rules, task `2026-12-07-structure-checks`); 2026-12-04 (guest key as `X-SurveyJs-Guest-Key` header for browser and app); 2026-12-04 (required `file_url_secret`); 2026-12-03 (claim token, versions in the core journal, restorable delete, settings); 2026-12-01 (survey language and Creator translations, custom question texts and look; backend on the plugin API 0.3.0 doors, mobile uploads 2026-11-30; admin screens 2026-11-19; theming 2026-11-16).
Source of truth: Runtime code, configuration, and tests in this repository.

This document describes the moving parts of the SurveyJS v3 plugin and how they connect to the TPF Workbench host. The plugin is split into three packages: a Symfony bundle (`backend/`), a React/Mantine npm package (`frontend/`), and a React Native package (`mobile/`) that runs the survey in a WebView.

## High-level layout

```
┌────────────────────────────────────────────────────────────────┐
│  SurveyJS plugin (tpfwb-pl-survey_js)                           │
│                                                                │
│  ┌──────────────┐    ┌────────────────┐    ┌────────────────┐  │
│  │  backend/    │    │  frontend/     │    │  mobile/       │  │
│  │  Symfony     │    │  Next.js side  │    │  Expo / RN     │  │
│  │  bundle      │    │  (Mantine)     │    │  WebView       │  │
│  └──────┬───────┘    └────────┬───────┘    └────────┬───────┘  │
│         │                     │                     │          │
│         │ Doctrine entities   │ definePlugin()      │ defineMo…│
│         │ services            │ → SurveyJS Style    │ → style  │
│         │ event subscribers   │ → Survey Designer   │          │
│         │ migrations          │ → Admin screens     │          │
│         │                     │ → Realtime topics   │          │
│         └─────────┬───────────┴────────┬────────────┘          │
│                   ▼                    ▼                       │
│           Manifest (plugin.json) — single source of truth      │
└────────────────────────────────────────────────────────────────┘
```

## Backend bundle

The bundle exposes a single `HumdekSurveyJsBundle` class registered dynamically by the host's generated plugin-bundles PHP file. The host installer regenerates that file when the plugin is installed / enabled / disabled. The bundle does not need to know how it is registered; it just provides:

| Component                                | Purpose                                                              |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `Entity\Survey`                          | Aggregate root (key slug, theme, live copy, deleted mark).           |
| `Service\SurveyHistory`                 | Survey versions in the core revision journal (C8).                   |
| `Service\SurveyService`                  | CRUD + publish flow with `EM::wrapInTransaction()`.                  |
| `Service\SurveyAccessService`            | Asks the host for the grants on a survey (resource type `surveyjs_survey`, C3) and on its data table (C31), and for the caller's permissions (C33); tells the host when a survey is created, changed or deleted. Keeps no grant logic of its own. |
| `Service\SurveySectionResolver`          | Public calls: the core checks page and section (H4), the settings are read from the published section; the section names its survey by id in `survey_id`. |
| `Service\SurveyParticipantVersion`       | The version a participant answers: the one a signed-in participant started on (C19 pin), else the current one. |
| `Service\SurveyJsLicense`                | The SurveyJS licence key from the plugin settings (C14). |
| `Service\SurveyAnswerNormalizer`         | One cell per question; a complex answer stays whole (JSON).          |
| `Service\SurveyJsHtmlSanitizer`          | Whitelist-based HTML sanitization for rich-text answers.             |
| `Service\SurveyResponseStore`            | The one home of responses: rows of the core data table `tpfwb_surveyjs_<survey id>`, created through the table door (C31), written through the record writer (C20: `saveFor` for a signed-in participant, `saveWithoutOwner` for a guest, each write naming the survey version, C19), files through the files door (C32), read through `DataQueryEngine`. |
| `Service\SurveyResponseService`          | Submit: limits, then the response saved as `finished`.               |
| `Service\SurveyResponseDraftService`     | Progress: the same row saved as `started` / `updated`, resume, discard. |
| `Service\SurveyDashboardService`         | Totals and chart rows for the Answers tab, read from the store.      |
| `Service\SurveyPdfService`               | One response as a PDF (dompdf when installed, else a printable page). |
| `Service\SurveyFileAnswers`              | File answers: keys stored without links, links added on load, keys of other responses dropped (the files door decides what is a file key). |
| `Service\SurveyJsHealthCheck`            | Subchecks (database, licence key) in the host's plugin health report, tagged `tpfwb.plugin.health_check`. |
| `Service\SurveyJsRealtimePublisher`      | Wraps the host's `App\Plugin\Realtime\PluginRealtimePublisherInterface`. |
| `EventSubscriber\SurveyJsStyleRegistrySubscriber`| Contributes `surveyjs` + `gpx-map` styles to the admin catalog. |
| `EventSubscriber\SurveyJsLookupRegistrySubscriber`| Declares `surveyJsTheme` as `plugin_owned`.                   |
| `EventSubscriber\SurveyJsRealtimeTopicSubscriber`| Registers the realtime topic catalog for JWT scoping.          |
| `EventSubscriber\SurveyJsRealtimeGrantSubscriber`| Grants a user's event stream the survey topics they may follow. |
| `EventSubscriber\SurveyJsDataAccessResourcesSubscriber`| Lists the surveys on the core role screen (H6).          |

The plugin owns one table: `surveys`. The install migration `Version20260522063620.php` creates it and five older ones; `Version20261203135233.php` drops `survey_versions` (versions live in the core revision journal) and `Version20261117132938.php` the other four (responses and their uploads now live only in the core data store). `surveys.survey_id` and the `response_id` cell of each response are generated stable external keys; shared CMS rows and generated core `data_tables` are tagged with `id_plugins` so the host purger can delete them by plugin ownership. `down()` is safe (drops only plugin-owned objects).

### Decoupling from the host

The bundle depends on host contracts, not concrete host services:

- `App\Plugin\Realtime\PluginRealtimePublisherInterface` — imported directly from the host. The CMS aliases this to its concrete `App\Plugin\Realtime\PluginRealtimePublisher` in `config/services.yaml`. The bundle ships **no** plugin-local null fallback; the host realtime layer must be present for the bundle to boot.
- The plugin API doors of `App\Plugin\` (plugins.md section 2a, host hooks C3, C14, C19, C20, C31 to C33): `PluginResourceServiceInterface`, `PluginSettingsInterface`, `PluginRecordWriterInterface`, `PluginDataTableInterface`, `PluginRecordFilesInterface`, `PluginCallerInterface`; and the read side of `App\Service\CMS\DataQuery\DataQueryEngine` (rule 2.7). A response is therefore an ordinary data row: actions, audit, cache, history and user cleanup work with no plugin code.
- For the public routes, the plugin API's public-section helpers (plugins.md section 2a, decided 2026-11-30): `PublicSectionAccessService` and `PublicSectionScope` (the page and section check of rule 7.7), `InterpolationService` (section texts) and `ApiResponseFormatter` (the response envelope). The plugin uses nothing else of the host; `backend/stubs/host-events.php` lists exactly these classes.
- Placing a survey in a section: the core checks the editor may view the survey from the style's `resourceFields` (C8); the plugin has no hook of its own. Where a survey is used comes from the core (C7, `api.resources.usage`).

## Structure rules and checks

The plugin follows the same layers as the core (rule 7.22). Backend layers inside `Humdek\SurveyJsBundle\` (`Controller`, `Service`, `Repository`, `Entity`) match rule 1.4b: controllers call services only; services never take the request or build a response (`Response` status codes and `UploadedFile` are allowed); repositories call no service; entities call no service or repository (naming `repositoryClass` in the Doctrine mapping is not a call). From `App\` the plugin may use only the host plugin API (plugins.md section 2a; host docs: `tpfwb-backend/docs/plugins/developer-guide.md` “Structure rules” and the list in plugins.md): everything under `App\Plugin\`, `App\Exception\ServiceException` (decided 2026-12-08; announced with plugin API 0.6.0), `CacheService`, `DataQueryEngine` and its value objects, `PublicSectionAccessService` / `PublicSectionScope`, `InterpolationService`, and `ApiResponseFormatter`. Every other `App\` class is `HostInternal` and fails the check.

Request facts for services come from `Http\SurveyJsRequestContext` (Infrastructure): guest-key header, visitor cookie, claim token, section params, body content. Controllers answer through `Http\SurveyJsReplies` (wraps `ApiResponseFormatter`). `SurveyJsApi` only validates request schemas. The survey entity stores the published revision and definition as plain fields; `SurveyVersion::of($survey)` builds the value object in the service layer.

Run from the repository root:

```
composer deptrac
```

Config: `deptrac.yaml` (paths `backend/src/`). `deptrac.baseline.yaml` is empty (F578 fixed in task `2026-12-08-architecture-cleanup` part 4) — never add a skip; fix the break. Unconstrained folders (`Http`, `EventSubscriber`, `Migrations`, `Exception`, `DependencyInjection`, Resources, the bundle root) sit in an `Infrastructure` layer and are not checked as Controllers/Services/Repositories/Entities. CI runs `composer deptrac` after PHPStan in `.github/workflows/validate-plugin.yml` (job `backend`).

Frontend layer rules: host packages only from `@tpfwb/shared/plugin-sdk`; `fetch` / default `axios` only in `frontend/src/api/**` (licence health check: `probeLicenseHealth` in `frontend/src/api/surveys-admin.ts`). Config `frontend/eslint.config.mjs`, gate `npm run lint -- --max-warnings=0` in `frontend/`. Exception list empty. Mobile: see [mobile-architecture.md](mobile-architecture.md).

## Frontend package

The npm package's entry point (`src/index.ts`) returns an `IPluginRegistration` from `definePlugin()`:

- **Styles**: `surveyjs` (runtime), `gpx-map` (route map from `sample_points`).
- **Admin page**: one page, `/admin/plugins-host/tpfwb-pl-survey_js/surveys`, opened with `surveyjs.survey.read` (see "Admin screens").
- **Menu items**: one entry under the host's `admin` section.
- **Feature flags**: `gpx`, `video`, `microphone`, `rich-text`, `pdf-export`, `dashboard`, `collab-editing`.
- **Realtime topics**: `surveys/{surveyId}/editing`, `surveys/{surveyId}/responses`.
- **Health checks**: database and licence key, in the host's plugin health report.

SurveyJS modules (`survey-core`, `survey-react-ui`, `survey-creator-react`) are declared as `peerDependencies` and imported through dynamic `import()` inside the style/admin components, so the host shell only pays for them when the SurveyJS plugin is actively rendering something.

The look comes from one stylesheet, `frontend/src/theme/mantine-adapter.css`. SurveyJS 3 is styled through design tokens (CSS variables starting with `--sjs2-`), set on `.sjs-theme-overrides`, the class SurveyJS puts on the root of every survey and of the Creator. The adapter points those tokens at Mantine's variables (`--mantine-*`) and copies no value, so the site's primary colour, radius, font and light or dark mode restyle the survey, the Creator and the dashboard with no plugin code. No theme is applied in JavaScript. The few things tokens cannot express are targeted rules at the end of the file. `frontend/src/theme/surveyDefaults.ts` holds the one model default that belongs to the look: a question's error is shown under its field.

**Language.** The survey follows the page's language. On web the runtime takes the host's `page.locale` (the typed `page` the host passes to the style) and uses its language part (`de-CH` becomes `de`, `surveyLocaleOf` in `runtime/surveyLocale.ts`); a switch by the participant changes the running survey. The survey shows its translations for that language, else its default texts. SurveyJS's own words (Next, Complete, the required-field message) are registered for German, French and Italian (`runtime/surveyLocales.ts`); English ships with `survey-core`. The Creator shows its Translation tab and loads every language SurveyJS ships (`survey-core/i18n`), so an author adds any language and translates every text of the survey there.

**The runtime's own messages.** A section text (the `label_*` / `alert_*` fields) is drawn as HTML only through the host's sanitizer (`api.sanitizeHtml(html, 'inline')`, `stateMessageHtml` in `runtime/stateMessage.ts` prepares it, `MessageHtml` draws it); without the host the text loses its markup and `MessageHtml` draws nothing, and the web part bundles no sanitizer. A message the section leaves empty and that needs a default ("Survey unavailable", the submit failure, "started elsewhere", the PDF button, configuration and load errors) is a plugin text (`plugin.json` `texts`, `runtime.*`, see [Texts](../reference/manifest.md#texts)) read in the visitor's language through `runtimeText(key, english, params)` in `runtime/SurveyRuntime.tsx`: the host's `api.text`, else the English default when the host answers with the key. The app does the same with the `mobile.*` texts ([mobile architecture](mobile-architecture.md)).

**Custom questions.** The video, GPX, voice recording (microphone) and rich-text questions live in `frontend/src/custom-questions/`. They mount inside the question's content area (SurveyJS keeps the title and padding) and draw their buttons as SurveyJS `sd-action` buttons. Their labels and hints (`recordText`, `stopText`, `chooseFileText`, the video's `requiredWatchMessage`, ...) are localizable question properties registered by `addAuthorTexts()` in `texts.ts` with English defaults: the author translates them in the Translation tab, and an empty text shows the English default. Status and error lines are English. The same code runs in the app's WebView.

### Admin screens

The host gives a plugin page one path segment, so `SurveyAdminPage` keeps its place in the query string (`admin/adminUrl.ts`): no `id` is the survey list, `?id=<id>&view=design|answers|versions|usage|settings` is one survey's tab. Opening a survey and going back are history entries (browser back and forward work); a tab change replaces the entry. Links from before wave 8 (`view=designer|dashboard|responses`) land on the matching tab.

| Screen | File | What it does |
| --- | --- | --- |
| Survey list | `SurveyListPage.tsx` | Search, state filter (active, archived, all), table with answer count (links to the core Data screen), row actions view, edit, duplicate, archive, delete |
| Design | `SurveyDesignerPage.tsx` | The SurveyJS Creator, built once per survey: saving or publishing does not rebuild it. Read-only without the update right. A save names the draft it started from; a 409 offers "load the saved version" or "overwrite". Warns before leaving the page with unsaved changes |
| Answers | `SurveyAnswersPage.tsx` | Counts, charts (`survey-analytics`, drawn with Chart.js; photo, GPX and voice answers are listed with a link, thumbnail, track preview or player by `dashboard/answerMedia.ts`), and one response drawn as the survey (`SurveyResponseView.tsx`) with its PDF. Needs the grant on the survey's data table |
| Versions | `SurveyVersionsPage.tsx` | Version history (no definition hash shown), compare two versions in editor terms (`VersionComparison.tsx`, `versionChanges.ts`); restore only with the publish right |
| Usage | `SurveyUsagePage.tsx` | Where the survey is placed, from the host's where-used list (`HostUsageList.tsx`, `api.ui.ResourceUsageList`) |
| Settings | `SurveySettingsPage.tsx` | Name and survey ID |

The plugin lists no responses and exports nothing: that is the core Data screen (`/admin/data?tableIds=<data table id>`), linked from the list and the survey header.

**Rights in the screen.** A plugin cannot read the user's permissions, so the list and detail replies carry them: `canCreate` on the list, and per survey `rights: {update, publish, delete}` and `dataTableId` (null before the first response or without the grant on the table). `SurveyAccessService::rightsFor()` reads the caller's permissions (`UserPermissionService`) and their grants in one query, without an audit row per check; an action needs its route permission and the matching grant bit (publishing: the update grant). The screen only hides what will be refused; every call is still checked on the server.

**Look.** A plugin may import only `@tpfwb/shared/plugin-sdk` from the host, not its components. `admin/ui/AdminUi.tsx` and `admin/ui/admin-ui.css` rebuild the host's `PageHeader`, `ModalWrapper`, `EmptyState` and admin table with the same Mantine props; keep them in step with the host.

To work on the look, run `npm --prefix frontend run dev:theme` and open `http://localhost:5175`. The page shows every question type next to real Mantine controls and needs no TPF Workbench host. URL parameters fix a state: `scheme=light|dark`, `primary=<mantine colour>`, `page=<number>`, `single=1`, `errors=1`, `view=creator`. `frontend/tests/mantineAdapter.test.ts` fails when a SurveyJS or Mantine update renames a variable the adapter uses.

## Survey versioning workflow

A survey definition is the SurveyJS JSON describing pages, questions,
themes, and survey-level settings. The plugin keeps two parallel
copies of that JSON per survey row:

- **Draft** — `surveys.draft_definition` (nullable). Written by every
  Designer `Save draft` call. Hashed with SHA-256 into
  `draft_definition_sha256` so saves can detect concurrent edits
  (`expectedDraftHash` request body field) without a row lock.
- **Published definition** -- a live copy on the survey
  (`surveys.published_definition`, `surveys.published_version`); the
  `surveyjs` style on every page renders it, so a live read never reads
  the journal (rule 6b).

Every published version is in the core revision journal
(`PluginRevisionJournalInterface`, C8), written and read only by
`SurveyHistory`. Its number is the `<n>` of `res:surveyjs_survey:<id>@v<n>`.
A participant who started on an older version gets it from there.

### Publish

`SurveyService::publishDraft()` is transactional:

1. Record the definition in the journal; the host gives the next number.
   A definition equal to the newest version keeps that number.
2. Copy definition and number onto the survey.
3. After the commit the admin route calls `SurveyAccessService::changed()`,
   so editors refresh from the host `res:surveyjs_survey:<id>` tag.

### Restore a version

`SurveyService::restoreVersion()` copies the chosen version onto the
survey and resets the draft to it. It records no new version, as for a
page, so responses keep the number they were given with. The Versions tab
marks `published_version` as current (not the newest) and offers Restore
on every other version.

### Versions from before 0.4.0

None are kept. Before 1.0 no data is migrated (concepts rule 8.4):
`Version20261203135233` drops `survey_versions` without copying it, so a
survey published before 0.4.0 has no version until it is published again.

### Delete and restore a survey

Deleting marks the survey (`surveys.deleted_at`), its answer table and its
journal entry deleted in one transaction; nothing is removed (rule 5.6c).
The access rights stay: the plugin tells the host `changed()`, not
`deleted()`, which would remove them. `POST /admin/.../surveys/{id}/restore`
brings all three back; it needs `surveyjs.survey.delete` and the delete
grant. `surveys.deleted_data_table_id` names the table deleted with the
survey, so exactly that one returns. If a live table took its name
meanwhile, the restore is refused (`409 answers_name_taken`). The delete and
the restore each take a number in the journal, so the next version number
may skip.

### Change detection (Designer "N unpublished changes" badge)

`frontend/src/admin/definitionDiff.ts` implements a structural diff
between two SurveyJS definitions, used by:

- The Designer header to enable/disable the `Publish` button and
  render the change-count badge.
- The Versions tab used the same engine for its structural diff; its
  comparison now has its own editor-terms model (`versionChanges.ts`,
  `VersionComparison.tsx`), which compares questions by name, shows
  property changes with the Creator's names and compares translations per
  language.

Comparison rules:

- Pages and questions are matched by `name` when present, otherwise
  by array position.
- A pure reorder reports one `moved` entry per element instead of
  flagging every neighbour as `modified`.
- Top-level survey settings (everything outside `pages`) are compared
  with a stable JSON hash and reported once with old/new snapshots.

The diff engines run entirely client-side.

### API endpoints

| Method | Path                                                   | Purpose                          |
|--------|--------------------------------------------------------|----------------------------------|
| `GET`  | `/admin/.../surveys/{id}/versions`                     | List version summaries.          |
| `GET`  | `/admin/.../surveys/{id}/versions/{versionId}`         | Single version with definition.  |
| `POST` | `/admin/.../surveys/{id}/versions`                     | Publish a new version.           |
| `POST` | `/admin/.../surveys/{id}/versions/{versionId}/restore` | Make that version current again. |
| `PUT`  | `/admin/.../surveys/{id}/draft`                        | Save a draft (with optimistic lock). |
| `POST` | `/admin/.../surveys/{id}/restore`                      | Bring a deleted survey back.     |

`{versionId}` is the version number. The survey list (`GET /admin/.../surveys`) also returns `deletedItems`, the deleted surveys the caller may restore.

The single-version GET endpoint is used by the Versions comparison
modal to load two definitions on demand without inflating the list
response. A future enhancement (response count per revision) belongs
on the list endpoint, since it would be expensive to compute every
time the comparison modal opens.

## Mobile package

The mobile package (`@tpfwb/pl-survey_js-mobile`, `readonly: false`) contributes the interactive `surveyjs` style. A React Native shell hosts the official SurveyJS runtime (`survey-core` + `survey-react-ui`, the web's custom questions) in an isolated WebView and talks to it over a typed bridge (protocol 3). The native host performs every authenticated call (load, progress, upload, submit); the WebView never sees the token. The survey follows the page's language and the app's light/dark mode. Details: [mobile-architecture.md](mobile-architecture.md). A missing or incompatible mobile package falls back to the host's `OpenOnWebFallback`.

## Realtime topics

Two topics scoped under `tpfwb/plugin/tpfwb-pl-survey_js/`:

- `surveys/{surveyId}/editing` — transient `presence` (SSE event `plugin`, inner event `presence`), consumed by the Design tab. Granted for every survey the user may edit. Draft and version changes arrive as host `changed` tags `res:surveyjs_survey:<id>`.
- `surveys/{surveyId}/responses` — response saves report the same `res:` tag. The Answers tab reloads when that tag names the open survey. Granted for every survey the user sees in the admin list.

Two things must hold for presence to reach a screen (checked 2026-11-23):

1. **Grant.** The host subscribes a user's stream only to topics a `PluginRealtimePermissionEvent` listener allows (deny by default). `SurveyJsRealtimeGrantSubscriber` allows them with the admin list's rules. The topic registry (`SurveyJsRealtimeTopicSubscriber`) only lists them; it grants nothing.
2. **Event name.** `usePluginRealtime` listens on the host stream for SSE event `plugin` on `pluginTopicPath`, and keeps the payload whose `IPluginEvent.event` is `presence`. `SurveyJsRealtimePublisher` publishes presence with options event `presence`; the host wraps it as `plugin`.

The Design tab loads a draft saved elsewhere when it has no unsaved edits; with unsaved edits it keeps them, warns, and offers the saved version (saving still asks before overwriting). No polling. The Answers tab fetches a snapshot once and reloads on each matching `res:` tag.

Local development: if the hub listens on IPv4 only and the frontend reaches Symfony as `localhost`, the backend hands out the hub as `localhost:3001`, which Node may not reach (IPv6 first), and no event arrives. Set `SYMFONY_INTERNAL_URL=http://127.0.0.1/<backend path>` in the frontend's `.env.local`.

## Data flow on submission

1. The host frontend renders the `surveyjs` style for a public page.
2. The style fetches `/cms-api/v1/plugins/tpfwb-pl-survey_js/published/{key}?page_id=…&section_id=…` and renders the SurveyJS model. Every public call names the page and the section it is drawn on (the host passes `page` to plugin styles), with `language_id`, `preview` and `route[...]`. `SurveySectionResolver` lets the core check the caller may use that section (`PublicSectionAccessService`, H4) and reads every setting from the published section into `SurveySectionSettings`; nothing that limits a participant comes from the request. The survey's `{{variables}}` are filled with the section's variables (H1). The reply is never cached. The state's `viewer` is `user:<public id>` for a signed-in person or `guest`; the browser keeps unsent answers under that key, so after logout the next person does not get them.
3. On submit, the style POSTs to `/cms-api/v1/plugins/tpfwb-pl-survey_js/published/{key}/submit` (same query); it sends which response it is (response id, edit mode, page reached, language) and, when the host `pagePrompt()` answers a job public id, that id as `prompt`. The server applies login needed, open hours and once per user or window, the window in the participant's timezone. A `prompt` that is not a UUID v4 is `400`. The plugin never checks the job; the host stores `prompt_ref` only when `saveFor` is allowed to keep it.
4. `SurveysPublicController::submit()` calls `SurveyResponseService::submit()` which:
   - checks the once-per-user and schedule limits,
   - normalizes + sanitizes the answers (`SurveyAnswerNormalizer` + `SurveyJsHtmlSanitizer`),
   - saves the response through `SurveyResponseStore` as one row of the data table `tpfwb_surveyjs_<survey id>` with trigger `finished` (the participant's own unfinished row when they saved progress before), passing `prompt` to `saveFor`,
   - calls `SurveyAccessService::changed($survey, true)` so Answers reloads from the `res:` tag.
   The success answer's `recordId` is the record's public id (a UUID), never the integer primary key. Host row keys `public_id` and `owner_public_id` are system fields on `SurveyResponseRecord`, not survey answers.
5. An open Answers tab receives the host `changed` notice and reloads — no polling, no manual refresh. Edit of a submitted response uses `GET .../published/{key}/edit?record_id=<record public id>`; an integer `record_id` is 404. Admin routes keep integer ids.

### One row per response

| Moment | Row |
|--------|-----|
| First progress save (page change, autosave) | new row, trigger `started` |
| Later progress saves | same row, trigger `updated` (the page reached never goes back) |
| Submit | same row, trigger `finished`; progress sent later for it is ignored |
| Edit of a submitted response (`editMode`) | same row, stays `finished` |
| Discard, or delete in the core Data screen | core soft delete, trigger `deleted` (history kept) |

Besides the answers each row carries reserved columns: `response_id`, `survey_revision`, `guest_key`, `claim_token`, `language`, `page_no`. A question may not use these names, nor the core's row columns; publishing refuses them (HTTP `422`).

A signed-in participant owns their row (`id_users`, written with `saveFor`). A guest's row has no owner (written with `saveWithoutOwner`, which the core refuses while a user is signed in); it carries the **guest key**, a random 128-bit id the browser and the app both send as the header `X-SurveyJs-Guest-Key` (the app keeps it in the plugin's device storage, C29; never in the URL; the manifest declares the header in `security.requestHeaders`) (the host BFF drops cookies the backend sets, so the older `_tpfwb_sjs_vid` cookie only works for clients that call the backend directly). The row stores only the key's SHA-256 hash. An app without a secure random source sends no key at first; the server makes one and hands it back in `state.guestKey`. A row keeps the guest key only when a guest wrote it, so the next person on a shared browser cannot match a signed-in participant's response. A guest who signs in keeps their unfinished response, and it becomes theirs when they save it (the record writer lets a signed-in user take over a row without an owner). Every write names the survey version it was answered on (`res:surveyjs_survey:<id>@v<revision>`, C19), so a signed-in participant keeps the version they started on.

**Link codes and the claim token.** With `auto_session_key` or `update_based_on` the code in the link only names the unfinished row (`SurveyClaim`). On a guest's first save the server makes a 256-bit claim token, stores its hash in `claim_token` and returns `claim: {key, token}`. The browser keeps the token in `localStorage`, the app in the plugin's device storage, under `key` (a hash that does not show the code), and sends it as the header `X-SurveyJs-Claim-Token` (never in the URL; the manifest declares it in `security.requestHeaders`, so the host lets it through CORS). Reading, continuing, submitting, discarding and a signed-in takeover need the code and the token; everybody else gets `409 response_started_elsewhere` and the text `label_started_elsewhere`. A row a user owns opens only for that user. A row without owner, guest key and token (an imported one) opens for nobody by its code: a take-over names only a record found through a secret the visitor holds (plugins.md). A signed-in participant gets the version the row was started on; a new row starts on the current version. Until a token has been used once, the same guest key may get a new one, so a lost reply to the first save locks nobody out.

Uploaded files are core form files of the response's row, stored through the files door (C32) under the row owner's folder or the visitors' in the form files directory (a kept volume) with the core's type, content and size checks. The answer names each file by its key, the reserved column `uploaded_files` names every upload, and the plugin marks these columns as file columns (C31), so the core delivers, zips and erases them. An answer may only name keys of its own response (`belongsToRecord`). The server takes files only for a response saved at least once, so the web and the app save the answers so far before each upload. In the app the WebView reads the file and the native shell sends it with `host.upload` (C27). Participants open a file through a signed link (`SignedFileUrlService`), handed out only with an answer they may read. The required setting `file_url_secret` and the optional `file_url_ttl_seconds` sign and time it; without the secret there are no links and none is accepted.

## Replies and requests

Every reply is the standard TPF Workbench envelope (`status`, `message`, `error`, `logged_in`, `meta`, `data`), built by `Http\SurveyJsReplies` with the core's `ApiResponseFormatter`. An error answer carries a code in `error` (`[a-z][a-z0-9_]*`, for example `not_found`, `body_not_json`, `request_invalid`, `too_many_uploads`, `section_other_survey`) and the text a person reads in `message`: `SurveyJsReplies::failure($error, $message, $status, $reason)` for the plugin's own refusals (English texts), `SurveyJsReplies::refused($serviceException, $status)` for a caught `ServiceException`, whose catalogue key (`meta.message_key`) the host resolves in the caller's language. A refusal's machine-readable reason stays in `data.reason` (for example `already_submitted_once`, `not_active`, `authentication_required`) and is also its code. Clients show `message`, never `error`. Every write request is checked against a JSON Schema in `backend/src/Resources/schemas/requests/` before the action runs; a body that breaks it gets 400 with the field errors.

## Storage-key contract (host issue #56)

The host stores form/survey data by an **immutable `field_key`** (the column
identity in `data_cols`) separate from a **mutable `display_name`** (the human
label). SurveyJS maps onto that contract as follows:

- **`question.name` → `field_key`.** `SurveyAnswerNormalizer` emits each cell
  keyed by the question name; a matrix, multiple-text or dynamic-panel answer
  stays whole in one cell as JSON (splitting it into `question.row` columns gave
  keys the core refuses). The host treats that key as an **opaque immutable
  literal**. `SurveyResponseStore` passes those keys straight to the record
  writer (C20), so old and new responses stay comparable across versions.
- **`question.title` → `display_name`.** The normalizer also emits the question
  **title** as the column label, which `SurveyResponseStore` passes to the record
  writer as `columnLabels` (plugin API 0.3.0). Changing a title is therefore a
  **label-only** change — it never changes the storage key and never forks a
  column.
- **Renaming/removing an answered `question.name` is blocked at publish.**
  `SurveyService::publishDraft()` rejects publishing a new version (HTTP `409`
  via `SurveysAdminController::publishVersion()`) when the draft renames or
  removes a `question.name` that **already has stored responses** in a published
  version. The admin must instead rename the **title** (a safe display change) or
  add a **new** question with a new name. This is what keeps survey response data
  from fragmenting when authors edit a live survey.

## File layout

```
tpfwb-pl-survey_js/
├── plugin.json
├── AGENTS.md
├── README.md
├── CHANGELOG.md
├── docs/developer/architecture.md  (this file)
├── backend/
│   ├── src/HumdekSurveyJsBundle.php
│   ├── src/Entity/Survey.php
│   ├── src/Repository/SurveyRepository.php
│   ├── src/Service/{SurveyService, SurveyAccessService, SurveySectionResolver,
│   │                SurveyResponseStore, SurveyResponseRecord, SurveyResponseService,
│   │                SurveyResponseDraftService, SurveyDashboardService, SurveyPdfService,
│   │                SurveyAnswerNormalizer, SurveyJsHtmlSanitizer, SurveyJsRealtimePublisher,
│   │                SurveyJsApi, SurveyJsHealthCheck, SurveyJsLicense, SurveyParticipantVersion,
│   │                SurveyFileAnswers, SignedFileUrlService, …}.php
│   ├── src/Http/{SurveyJsRequestContext, SurveyJsReplies}.php
│   ├── stubs/host-events.php   (PHPStan stubs of the host's plugin API, for the plugin-only CI)
│   ├── src/Controller/Api/V1/{SurveysAdmin, SurveysPublic, SurveysLicense}Controller.php
│   ├── src/EventSubscriber/{SurveyJsStyleRegistry, SurveyJsLookupRegistry, SurveyJsRealtimeTopic,
│   │                        SurveyJsRealtimeGrant, SurveyJsDataAccessResources}Subscriber.php
│   ├── src/Resources/{config/services.php, schemas/requests/*.json}
│   ├── src/Migrations/{Version20260522063620, Version20261117132938}.php
│   └── tests/
├── frontend/
│   ├── package.json
│   └── src/{index.ts, external.d.ts,
│            api/{surveys, surveys-admin}.ts,
│            styles/{SurveyJsStyle, GpxMapStyle}.tsx,
│            runtime/SurveyRuntime.tsx, …,
│            admin/{SurveyAdminPage, SurveyListPage, SurveyDetailPage, SurveyDesignerPage,
│                   SurveyAnswersPage, SurveyResponseView, SurveyVersionsPage,
│                   SurveySettingsPage}.tsx,
│            admin/{adminUrl, surveyListFilter, dataScreenUrl, definitionDiff}.ts,
│            admin/dashboard/SurveyAnalyticsPanel.tsx,
│            admin/ui/{AdminUi.tsx, admin-ui.css},
│            custom-questions/…,
│            theme/{mantine-adapter.css, surveyDefaults.ts}}
└── mobile/
    ├── package.json
    ├── tsconfig.json
    └── src/{index.ts, api/surveys.ts, bridge/messages.ts, runtime/{controller, lifecycle}.ts,
             styles/{SurveyJsStyle.tsx, section.ts, transport/…},
             webview/{index.html, htmlAsset.ts, generated/runtimeHtml.ts,
                      runtime/{SurveyWebviewApp.tsx, bridge.ts, hostCalls.ts, safeHtml.ts, …}}}
       (see mobile-architecture.md)
```
