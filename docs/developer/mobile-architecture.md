<!--
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
-->

# SurveyJS Mobile Architecture (WebView)

Audience: Plugin developers and technical operators.
Status: active.
Applies to: `@tpfwb/pl-survey_js-mobile` >= 0.1.0 (mobile renderer contract `MOBILE_RENDERER_VERSION` 0.4.0 for uploads, permissions, device storage, navigate and ui — required, not degraded; bridge protocol 3).
Last verified: 2026-12-17 (submit sends `pagePrompt()` as `prompt`; `@tpfwb/shared` 0.1.3); 2026-12-12 (rebrand package version 0.1.0); 2026-12-10 (plugin texts through the optional `host.text`, `INIT` texts without English in the WebView; task `2026-12-04-text-store` part 7); 2026-12-08 (architecture cleanup part 4: ESLint exception list empty; `stripHtmlToText` from plugin-sdk); 2026-12-08 (structure checks: ESLint layer rules, task `2026-12-07-structure-checks`); 2026-12-05 (no host degrade paths; required host features); 2026-12-04 (guest secrets only as declared headers); 2026-12-03 (guest key and claim token); the rest 2026-12-01.
Source of truth: `mobile/src/`, the WebView runtime bundle, `@tpfwb/shared` `plugin-sdk`, and the host `tpfwb-mobile`.

The mobile renderer hosts the **official SurveyJS web runtime**
(`survey-core` + `survey-react-ui` — the same library the web frontend
uses) inside an **isolated, self-contained WebView**, driven by a typed
`postMessage` bridge. There is no native reimplementation of the survey
UI, so mobile has full parity with web (same JSON, question types,
validation, conditional logic, completion, redirect).

The core rule: **the WebView renders SurveyJS and owns the UI
lifecycle, but it does NOT own authenticated network access.** The
native host performs every protected API call (load / progress /
discard / submit) with token + 401-refresh + session-expiry handling. The WebView
never sees the access token.

## Structure rules (lint)

Rule 7.22 / 7.13: host packages come only from `@tpfwb/shared/plugin-sdk`; requests go only through the host services bridge — no `fetch` and no `axios` anywhere under `mobile/src/` (tests excluded). Config: `mobile/eslint.config.mjs`. Gate: `npm run lint -- --max-warnings=0` in `mobile/` (also a blocking step of `validate-plugin` after Type-check). Generated WebView HTML (`src/webview/generated/**`) is ignored. Exception list empty (F578 fixed in task `2026-12-08-architecture-cleanup` part 4: `lifecycle.ts` imports `stripHtmlToText` from `@tpfwb/shared/plugin-sdk`). A new break is fixed, not exempted.

## Components

```mermaid
flowchart TD
  subgraph host["tpfwb-mobile (native host)"]
    PR["PageRenderer + BasicStyle"] --> Shell["SurveyJsStyle.tsx (RN shell)"]
    HostSvc["MobileHostServices<br/>(services/pluginHostServices.ts)<br/>apiBaseUrl + token + 401 refresh"] --> Shell
    Shell --> WV["react-native-webview (native)<br/>iframe (web export)"]
  end
  subgraph wv["Self-contained WebView runtime (HTML, no CDN)"]
    Ctl["controller.ts (DOM-free brain)"] --> UI["survey-core + survey-react-ui"]
    Ctl --> Bridge["typed postMessage bridge"]
  end
  Shell -- "INIT (section texts/locale, no token)" --> Bridge
  Bridge -- "LOAD_SURVEY / SAVE_PROGRESS / DISCARD_PROGRESS / SUBMIT_SURVEY / RESIZE / REQUEST_REDIRECT" --> Shell
  Shell -- "host.request -> /published, /progress, /submit" --> BE[("TPF Workbench backend")]
  Shell -- "SURVEY_LOADED / PROGRESS_SAVED / SUBMIT_RESULT / SESSION_EXPIRED" --> Bridge
  Shell -- "redirect to CMS keyword" --> Router["expo-router"]
```

| Layer | File | Responsibility |
|-------|------|----------------|
| RN shell | `mobile/src/styles/SurveyJsStyle.tsx` | Hosts the WebView, answers bridge intents by calling host services, renders loading / error / retry / session-expired chrome, sizes the WebView, handles redirect. |
| Native transport | `mobile/src/styles/transport/SurveyWebViewNative.tsx` | `react-native-webview` on iOS/Android; loads the HTML via `source={{ html }}`. |
| Web transport | `mobile/src/styles/transport/SurveyWebViewWeb.tsx` | Sandboxed `<iframe srcDoc>` on the Expo web export. |
| Transport contract | `mobile/src/styles/transport/contract.ts` | Shared `IWebViewTransportProps`; the shell picks a transport by `Platform.OS` and lazy-`require`s it. |
| API client | `mobile/src/api/surveys.ts` | Wraps `/published`, `/progress` (read, save, discard), `/submit` over `IMobileHostServices.request` (no direct `fetch`, no token). |
| Runtime brain | `mobile/src/runtime/controller.ts` | DOM-free SurveyJS lifecycle controller with the server's `runtimeConfig`: saves progress on page change and every autosave interval, ends the run at the time limit, stops both after a submit; emits intents, reacts to host results. Unit-tested headless against real `survey-core`. |
| Lifecycle helpers | `mobile/src/runtime/lifecycle.ts` | Pure helpers: response id, the `_Comment` suffix, a section text as plain text. |
| WebView app | `mobile/src/webview/runtime/SurveyWebviewApp.tsx` | Browser-side React app that mounts `survey-react-ui`, wires the bridge + controller, and shows the section's texts for each step (loading, done, not active, time up, sending, sent, failed, new response). |
| WebView HTML | `mobile/src/webview/generated/runtimeHtml.ts` | GENERATED single self-contained HTML (SurveyJS JS + CSS inlined). Built by `npm run build:webview`. |
| Host services | `tpfwb-mobile/services/pluginHostServices.ts` | The host's `IMobileHostServices` implementation backed by the app's axios `getApiClient()` (baseURL + bearer token + single 401-refresh retry). Registered at boot in `providers/NativeBootstrap.tsx`. |

## Typed bridge protocol

Both sides validate **every** inbound message against the expected
shape and drop anything else (no `eval`, no trusting arbitrary data).

- WebView → host (intents + UI signals): `READY`, `LOAD_SURVEY`,
  `SAVE_PROGRESS`, `DISCARD_PROGRESS` (the time limit ran out),
  `SUBMIT_SURVEY` (the answers and which response it is, no limits),
  `UPLOAD_FILE` (a file as base64 with the answers so far), `REQUEST_PERMISSION`
  (microphone or camera), `OPEN_APP_SETTINGS`, `RESIZE`, `REQUEST_REDIRECT`,
  `RUNTIME_ERROR`, `UNSUPPORTED`.
- host → WebView (results + inputs): `INIT` (the texts, built by
  `buildSurveyTexts` in `styles/section.ts`: the section's, a frame text the
  section leaves empty filled with the plugin's `mobile.*` text, and the
  runtime's own messages; the WebView keeps no English of its own), the
  locale, the app's light/dark mode, the backend URL for file links and the
  upload limit, **no token**),
  `SURVEY_LOADED` (definition, the server's `runtimeConfig`, state, draft),
  `PROGRESS_SAVED`, `SUBMIT_RESULT`, `UPLOAD_RESULT`, `PERMISSION_RESULT`,
  `SESSION_EXPIRED`, `SET_LOCALE`, `SET_THEME`. An upload and a permission
  request are paired with their answer by `requestId`.

`BRIDGE_PROTOCOL_VERSION` is 3 since 2026-11-30 (uploads, permissions; before:
2 since 2026-11-27, texts in `INIT`, settings in `SURVEY_LOADED`,
`submission` instead of `enforce`); both sides ship in the same package.

The host owns token + 401-refresh + session-expiry entirely; the
WebView neither sees the token nor performs a refresh.

## Auth / network decision

All protected calls go through the native host-services bridge
(`@tpfwb/shared` `set/getMobileHostServices`):

- `apiBaseUrl()` — current server base URL (from the host server store).
- `getAccessToken()` — read-only, for non-sensitive bootstrapping; the
  WebView never receives it.
- `request(req)` — performs the authenticated call and returns a typed
  `IMobileHostResponse` (`ok`, `status`, `data`, `reason`, `error`,
  `sessionExpired`). 401 → host refresh → retry; if refresh fails,
  `sessionExpired: true`. `error` is the envelope's `message` (the text a
  person reads; the envelope's `error` is a code).
- `text?(key, params)` — optional (an older app has none): a plugin text in
  the participant's language, by its full key
  (`tpfwb-pl-survey_js.mobile.<key>`); an unknown key comes back as the key.
  `hostText` in `styles/section.ts` then shows the English default of
  `MOBILE_TEXT_DEFAULTS`, which `__tests__/surveyTexts.test.ts` keeps equal
  to `plugin.json` ([Texts](../reference/manifest.md#texts)).

The host implementation reuses the app's axios client, so a plugin
request gets the same baseURL, `Authorization` bearer, `Accept-Language`,
`X-Client-Type: mobile`, and the single 401-refresh retry as every other
app call. Absolute URLs are rejected so a plugin cannot redirect a
token-bearing call off-origin.

`mobile/src/api/surveys.ts` maps each route:

- load → `GET /cms-api/v1/plugins/tpfwb-pl-survey_js/published/{key}?page_id=…&section_id=…` (guest key in a header in the app, in the query in a browser)
- progress → `GET` (draft), `PUT` (save), `DELETE` (discard) `.../published/{key}/progress`
- upload → `POST .../published/{key}/files` through `host.upload` (C27), after a progress save
- submit → `POST .../published/{key}/submit` (optional `prompt` from `host.pagePrompt()`)

### Section and guest key transport

Every call names the page and the section it is drawn on: `page_id` (the
typed `page` the host passes to the style, `page.id`; an older app seeds
it into the `values` instead, and the style falls back to `values.page_id`)
and `section_id`. The backend checks the caller may use that
section and reads every setting from the published section (rule 7.7); the
mobile part sends no limits and no config of its own. From the section the
client reads only the survey key and the participant texts; autosave, the time
limit, the redirect and "once per user" come from the server's
`runtimeConfig`, and "not active" from `state.notActive`.

`page_id` and `section_id` travel as query parameters. The guest secrets (the
guest key and, for a response opened by a link code, the claim token kept in
device storage) travel only as the headers `X-SurveyJs-Guest-Key` and
`X-SurveyJs-Claim-Token`, never in the URL, which ends up in logs; the server
reads them from nowhere else. A native request has no CORS preflight; for the
app in a browser (Expo web export, CMS mobile-preview iframe) the manifest
declares both headers in `security.requestHeaders` (plugin API 0.4.0), so the
host adds them to its CORS allow-list while the plugin is enabled. The core's
request log masks them.

The guest key is
a random 128-bit id kept in the plugin's device storage (`getPluginStorage`,
C29, per server and user, emptied on sign-out), like the web keeps it in the
browser, so a guest finds an unfinished survey again after the app was closed;
a signed-in participant is found by their account. It is not an auth token: it
only ties a guest to their own unfinished answers. An app without device
storage keeps it for the run.

Not sent yet: `language_id` (the host seeds only the locale code; labels fall
back to the stored text) and the page's route parameters.

Submission is identical to web — the backend
(`SurveysPublicController::submit()`) has **no preview/test/mobile
branch**, so a mobile (or mobile-preview) submit stores a real
response row (one row of the survey's data table, as for web). The submit
service never reads the request origin; `SurveyResponseServiceTest` covers
the submit path every client uses.

## Language and light/dark mode

The host passes the style a typed `page` (`IPluginStylePage` of the plugin API,
the same shape the web host passes) with `id`, `locale` (the language code,
`de-CH`) and `colorScheme` (`light` or `dark`, the app's own setting with Auto
resolved). An older app passes only `values` (`values.language`,
`values.color_scheme`), which the style reads as a fallback.

- **Language.** `INIT` carries the locale and `SET_LOCALE` follows a switch,
  so a running survey changes language without reloading. A survey shows its
  translations for that language, else its default texts. SurveyJS's own words
  (Next, Complete, the required-field message) come in German, French and
  Italian (`frontend/src/runtime/surveyLocales.ts`, shared with the web
  runtime); English ships with `survey-core`.
- **Light/dark.** `INIT.theme` and `SET_THEME` carry the mode. The WebView
  applies SurveyJS's own `DefaultLight` or `DefaultDark` theme with the brand
  colours removed (`withoutBrand`), so the app's blue from `runtime.css` (the
  HeroUI look) stays and only surfaces and text change. A host that does not
  say gets light.

## Answers, texts and uploads

- **Answer keys.** The WebView sets SurveyJS `settings.commentSuffix` to
  `_Comment`, as the web runtime does: every answer key is a column of the
  core data table, which takes only letters, digits, `_` and `.`.
- **Texts.** The participant texts are the web runtime's section fields:
  `label_loading`, `label_login_required`, `label_survey_not_active`,
  `label_survey_done`, `label_survey_timeout`, `label_submitting`,
  `alert_success_title`, `alert_success`, `alert_error_title`, `alert_error`,
  `btn_new_response_label`. An empty field shows nothing; only the error texts
  have a default. The messages (done, not active, time up, success, error)
  are HTML as on web: the app has no host sanitizer, so the WebView bundles
  DOMPurify with the rules of the host's `inline` profile
  (`webview/runtime/safeHtml.ts`; `plugins.md`: HTML inside the plugin's own
  WebView) and renders markdown with the web's `renderMarkdown`. Titles,
  loading labels and the native shell's own notices stay plain text
  (`stripHtmlToText`). A link in a message goes through the host like the
  redirect at the end; the WebView never navigates. "New response" is hidden
  with once per user or once per schedule, as on web.
- **Uploads.** A file answer never travels as base64 in the answer. The
  WebView reads the file and sends `UPLOAD_FILE` with the answers so far; the
  shell saves the progress (the server takes files only for a saved response)
  and sends the file with `host.upload` (C27, at most 25 MB, the host's limit,
  which the SDK does not export). The answer keeps the file's key; the server's
  signed links point at the web BFF, so the WebView maps them to the backend's
  own route (`appFileUrl`), and the page's CSP allows images and media from
  the backend and from https (`runtimeHtmlFor`). On an app without `upload`
  the question says the app needs updating.
- **Custom question types** (rich text, GPX, video, microphone) are registered
  in the WebView with the web's own code (`frontend/src/custom-questions`,
  imported at build time; it has only type imports, so no second
  `survey-core`, no Leaflet). The GPX answer shows no map in the app (Leaflet
  and online tiles stay web-only; open point F442 in `findings.md` of
  `tpfwb-concepts`). Rich text is a plain text box (the host's
  editor is web-only). The texts of these questions (record, stop, choose a
  file, the video's watch message, ...) are localizable question properties
  with English defaults; the author translates them in the Creator's
  Translation tab and the WebView shows them in the page's language. The app
  gives plugins no feature flags, so the WebView registers all four types: a published survey only holds a type the designer
  offered while its flag was on. A flag switched off later hides the type on
  web but not in the app. Before a recording the WebView asks the shell, which
  asks the app (`requestPermission`, C28); a blocked permission opens the app
  settings. The native WebView grants the page's own capture request
  (`mediaCapturePermissionGrantType="grant"`) because the app asked first.
  Recording in a native WebView still needs a device run (F329): the page is
  loaded from a string (`about:blank`), and whether `getUserMedia` is
  available there differs by platform.

## Self-contained runtime (no CDN)

`mobile/vite.webview.config.ts` bundles `mobile/src/webview` (React + `survey-react-ui`
+ `survey-core`, JS **and** CSS) and `mobile/scripts/wrap-webview-html.mjs`
inlines everything into one HTML string at
`mobile/src/webview/generated/runtimeHtml.ts`. `npm run build` runs
`build:webview` before `tsup`, so the published `dist` always carries the
real runtime. The built `runtimeHtml.ts` (about 2.8 MB) is committed, so
rebuild it with `npm run build:webview` after changing anything under
`mobile/src/webview/` and commit it with the change.

The HTML ships a strict CSP (`connect-src 'none'`) so the runtime
cannot reach the network — every authenticated call goes through the
native host. Only images and media may load from https and from the backend
(survey images, the video question, signed file links).

## WebView security model

Enforced in the shell + transports and covered by tests:

- only the bundled/allow-listed origin loads (`originWhitelist` scoped to
  `about:blank` on native; sandboxed `srcDoc` iframe on web);
- no arbitrary navigation — `onShouldStartLoadWithRequest` blocks every
  navigation the shell did not explicitly allow;
- unknown external URLs are blocked; the runtime never navigates itself —
  every in-content redirect (`REQUEST_REDIRECT`) is performed by the host via
  `IMobileHostServices.navigate` (renderer >= 0.3.0): an internal CMS target
  routes through the app router and an explicit external URL leaves the app,
  correct in BOTH the native app and the live-preview iframe. The decision is
  the pure, tested `chooseRedirectAction()`; a host without `navigate` is a
  visible error (no Linking or web-assign fallback);
- only typed bridge messages matching the expected shape are accepted;
  everything else is dropped (`__tests__/bridge/messages.test.ts`).

## Compatibility / versioning (dual axis)

- `@tpfwb/shared` `MOBILE_RENDERER_VERSION` = `0.4.0` (`0.2.0` added the typed
  host-services bridge; `0.3.0` the optional `IMobileHostServices.navigate`
  host-navigation capability; `0.4.0` uploads, permission requests and the
  plugins' device storage). The plugin sets `compatibility.mobile` to
  `>=0.4.0` in `plugin.json` and keeps `reactNative` / `expoSdk` ranges. The
  code requires `navigate`, `ui`, `upload`, `requestPermission` and
  `getPluginStorage`; a missing one is a visible error. Note the pre-1.0 caret
  pitfall: `^0.4.0` matches only `0.4.x`, so a later renderer would be
  excluded — use the open-ended `>=0.4.0`.
- Bump the version together in `plugin.json` (`version`,
  `mobile.version`, `backend.composer.version`), `composer.json`,
  `mobile/package.json`, and `mobile/src/index.ts#PLUGIN_VERSION`.
- The host preview snapshot (`tpfwb-mobile/web-preview/preview-plugins.json`)
  advertises `mobileRendererVersion: 0.4.0` and bundles the SurveyJS
  mobile package at the matching version.
- Fallbacks: a **missing/incompatible mobile package** → `OpenOnWebFallback`
  (the only legitimate open-on-web case). A **WebView load/runtime
  failure** → the HeroUI retry/error card. Unsupported question *types*
  stay inside the WebView with a documented degradation — never an
  open-on-web redirect.

## Tests

- Plugin package (vitest): typed bridge contract
  (`__tests__/bridge/messages.test.ts`), runtime controller driven by
  real `survey-core` (`__tests__/runtime/controller.test.ts`),
  host-services API client (`__tests__/api/hostApi.test.ts`), lifecycle /
  registration parity (`__tests__/renderer/`, `__tests__/parity/`).
- Backend (PHPUnit): mobile-origin submit stores a real run
  (`backend/tests/Service/SurveyResponseServiceTest.php`).
- Host (`tpfwb-mobile`, node:test): host shared bridge availability
  + curated preview snapshot
  (`__tests__/unit/pluginHostServices.test.mjs`).

## Related

- [Plugin architecture](architecture.md)
- [Mobile guide (user)](../user/mobile-guide.md)
- [Publishing guide](../operations/publish.md)
