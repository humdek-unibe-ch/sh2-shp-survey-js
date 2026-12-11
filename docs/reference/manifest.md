# Plugin Manifest Reference

Audience: Plugin developers and integrators.
Status: active.
Applies to: `sh2-shp-survey-js`.
Last verified: 2026-12-10 (`compatibility.selfhelp` `>=0.3.0`, fix 2); 2026-12-10 (plugin API 0.6.0: `texts`, error codes; task `2026-12-04-text-store` part 7); 2026-12-05 (plugin API 0.5.0, route `permissions` only, no host degrade); 2026-12-04 (required `file_url_secret` / `visitor_secret`; request headers); 2026-12-03.
Source of truth: `plugin.json` (validated against the host `plugin-manifest.schema.json`), `backend/src/Entity/`, and `backend/src/Controller/`.

This page summarizes the plugin's declared contract. `plugin.json` is authoritative; when this page and the manifest disagree, the manifest wins.

## Identity and compatibility

| Field | Value |
| --- | --- |
| `id` | `sh2-shp-survey-js` |
| `name` | SurveyJS |
| `version` | 0.6.0 |
| `pluginApiVersion` | 0.6.0 (the backend uses only the host plugin API: record writer, data tables, record files, caller, resource service, public-section helpers, `ServiceException`; 0.4.0 added `security.requestHeaders`; 0.5.0 is the breaking manifest shape: route `permissions` only, no `compatibility.core` / `compatibility.pluginApi` aliases; 0.6.0 adds `texts`, see [Texts](#texts)). The web host loads it only with `@selfhelp/shared` 1.38.0 or newer |
| `compatibility.selfhelp` | `>=0.3.0` (an open floor: core 0.3.0 is the first core with plugin API 0.6.0, the plugin texts and the error contract, code in `error` and text in `message`; the plugin-API axis, not the core axis, is the breakage contract). |
| `compatibility` (runtime) | php `^8.4`, node `^22`, react `^19`, reactNative `^0.83`, expoSdk `^55`, mobile `>=0.4.0` (mobile renderer contract: navigate, ui, requestPermission, upload, plugin storage are required; a missing one is a visible error) |
| `archive.mode` | `connected` (PHP bundle installed by Composer from this repo; registry ships discovery metadata + frontend artifacts) |

It declares a conflict with the legacy `sh-shp-survey_js` plugin (replaced by this v2 plugin).

## Backend, frontend, mobile

- Backend bundle: `Humdek\SurveyJsBundle\HumdekSurveyJsBundle`; migrations namespace `Humdek\SurveyJsBundle\Migrations`; Composer package `humdek/sh2-shp-survey-js`.
- Frontend runtime: `dist/plugin.esm.js` + `dist/plugin.css` (format `esm`); dev entrypoint `http://localhost:5174/sh2-shp-survey-js/plugin.esm.js`.
- Mobile: `@selfhelp/sh2-shp-survey-js-mobile`, interactive WebView renderer (`readonly: false`); hosts the official SurveyJS runtime via a typed host-services bridge. Requires `compatibility.mobile` `>=0.4.0` (renderer 0.4.0: uploads, microphone permission, device storage, navigate, ui; a missing host feature is a visible error, not a silent fallback) and the host-provided `react-native-webview` peer. The WebView bridge is protocol 3.

## Texts

The plugin's own messages (the ones a section field does not set) are system texts declared in `plugin.json` `texts` (plugin API 0.6.0; host rule: `sh-selfhelp_backend/docs/plugins/developer-guide.md` [Texts and translatable settings](../../../../sh-selfhelp_backend/docs/plugins/developer-guide.md#texts-and-translatable-settings-plugin-api-060)). The host prefixes the plugin id (`runtime.unavailable` is `sh2-shp-survey-js.runtime.unavailable`); administrators translate them on the System texts and Translations screens. All are `format: text`.

- **`audience: web`, `runtime.*`** (10): the web runtime (`frontend/src/runtime/SurveyRuntime.tsx`) reads them through `api.text(key, params)`: `unavailable`, `submit_failed_title`, `submit_failed_text`, `loading`, `started_elsewhere`, `save_pdf`, `config_error_title`, `survey_missing`, `load_failed` and `not_available` (placeholder `detail`).
- **`audience: mobile`, `mobile.*`** (22): the app shell (`mobile/src/styles/SurveyJsStyle.tsx`) reads them through the optional `host.text` with the full key and posts them to the WebView in `INIT`: `unavailable`, `submit_failed_title`, `submit_failed_text`, `started_elsewhere`, `not_displayed`, `loading`, `sending`, `app_not_ready`, `upload_failed`, `submission_failed`, `session_expired`, `session_expired_reopen`, `retry`, `survey_missing`, `needs_page`, `needs_newer_app`, `needs_navigation`, `needs_navigation_to` (placeholder `target`), `needs_ui_adapters`, `needs_permissions`, `needs_uploads`, `needs_storage`.

A text the section sets (for example `label_load_error`, `btn_retry_label`, `label_started_elsewhere`) still wins. Without a host text (an older app, a text not loaded yet) the runtime shows the English `default`; `frontend/tests/runtimeTexts.test.tsx` and `mobile/__tests__/surveyTexts.test.ts` keep the code's English equal to the manifest.

## Security

- `trustLevel`: `official`. `signing.required`: `false`.
- Capabilities: `backendBundle`, `databaseMigrations`, `readDataTables`, `writeDataTables`, `lookupOwnGroup`, `lookupExtend`, `frontendStyles`, `mobileStyles`, `adminPages`, `realtimePublish`, `secretAccess`.
- CSP / external hosts: `img-src` allows `https://*.tile.openstreetmap.org` and `https://*.basemaps.cartocdn.com` for the GPX question's Leaflet preview. No `script-src 'unsafe-eval'` is required.
- Request headers (`requestHeaders`, plugin API 0.4.0): `X-SurveyJs-Guest-Key` and `X-SurveyJs-Claim-Token`. The host adds them to its CORS allow-list while the plugin is enabled, so the mobile app in a browser can send the guest secrets as headers; they never travel in the URL.

## Permissions

All default to the `admin` role:

| Key | Allows |
| --- | --- |
| `surveyjs.survey.read` | Open the SurveyJS admin screens (page and menu entry), like `admin.page.read` for pages. |
| `surveyjs.survey.create` | Create surveys. The creator's roles that hold it get all four rights on the new survey. |
| `surveyjs.survey.update` | Edit the surveys the role has the update grant on. |
| `surveyjs.survey.publish` | Publish or restore a version of a survey the role may update. |
| `surveyjs.survey.delete` | Delete the surveys the role has the delete grant on. |

A permission says what a role may do at all; the grant says on which surveys.
Surveys are the data-access resource type `surveyjs_survey` (declared under
`lookups`), granted per role on the "Permissions for role" screen like pages,
data tables and assets. The admin role may do everything and gets no grants.

Who may see, export or delete a survey's answers is the grant on its data
table (`sh2_surveyjs_<survey id>`), through the core data screens; the plugin's
dashboard, responses and PDF need one of the four permissions plus that grant.
When the data table is created, the roles that may edit the survey get a grant
on it; after that the two grants are independent.

Placing a survey on a page needs the update right on the page and a view grant
on the survey. The core checks the grant (C8) from the style's `resourceFields`
(`survey_id` maps to the resource type `surveyjs_survey`) on section save and
import; the plugin has no placing check of its own.

## Data access

- Owned tables: `surveys` (Doctrine entity `Survey`). Survey versions are in the core revision journal. Uploads are core form files. Responses are rows of the core data tables `sh2_surveyjs_<survey id>`.
- Owned data-table prefix: `sh2_surveyjs_`.
- Reads host tables: `data_tables`, `data_rows`, `data_cols`, `data_cells`, `lookups`, `languages`.
- Writes host tables: `data_tables`, `data_rows`, `data_cols`, `data_cells`.

Submissions land in the host `data_tables` / `data_rows` / `data_cols` / `data_cells` tables, normalized by `SurveyAnswerNormalizer`; HTML answers pass through `SurveyJsHtmlSanitizer` before storage.

## Realtime topics

| Topic | Required permission |
| --- | --- |
| `surveys/{surveyId}/responses` | `surveyjs.survey.read` |
| `surveys/{surveyId}/editing` | `surveyjs.survey.update` |

## Feature flags

| Flag | Default |
| --- | --- |
| `gpx` | off |
| `video` | off |
| `microphone` | off |
| `rich-text` | on |
| `pdf-export` | off |
| `dashboard` | on |
| `collab-editing` | on |

The web frontend reads the flags through the host (`isFeatureEnabled`; the admin's global switch in the Plugins screen decides). The mobile app ignores flags.

## Lookups

Plugin-owned lookup group `surveyJsTheme`: `default`, `modern`, `high-contrast`.
Entry `surveyjs_survey` in the core lookup `resourceTypes` (data access, H6).

## Styles and admin pages

- Section field `survey_id` (field type `select-survey-js`) holds the survey's id; `renamedFrom` (`survey_js`, `survey-js`) keeps older sections working.
- Styles: `surveyjs` (embeds a published survey) and `gpx-map` (draws a route from `sample_points`); declared in the manifest with their fields (`styleGroups`, `fieldTypes`, `fields`, `styles[].fields`), which the host installer writes (rule 7.8). Both are `frontendStyles` and cannot have children; grouped under the plugin's `Plugin: SurveyJS` style group.
- Admin page: slug `surveys`, label `SurveyJS`, permission `surveyjs.survey.read`, icon `tabler-clipboard-list`. The host opens the page only for users holding it.

## API routes

Admin routes are mounted under `/cms-api/v1/admin/plugins/sh2-shp-survey-js/...` and public routes under `/cms-api/v1/plugins/sh2-shp-survey-js/...`. See `plugin.json#apiRoutes` for the authoritative list (controllers, methods, requirements, and per-route permissions). The participant routes (`published`, `progress`, `submit`, `edit`, `files`) say `"public": true` and name no permission: the host refuses a route that does neither (rule 4.9), and the plugin's controller decides who may use the section (page ACL, the section's settings).

| Group | Base path | Permission |
| --- | --- | --- |
| List, read, versions | `/admin/.../surveys[/{id}]`, `/versions` (GET) | any `surveyjs.survey.*` + read grant |
| Presence | `/admin/.../surveys/{id}/presence` (POST) | `create`, `update`, `publish` or `delete` |
| Create | `/admin/.../surveys` (POST) | `surveyjs.survey.create` |
| Edit, draft | `/admin/.../surveys/{id}` (PUT), `/draft` | `surveyjs.survey.update` + update grant |
| Publish, restore | `/admin/.../surveys/{id}/versions` (POST), `/restore` | `surveyjs.survey.publish` + update grant |
| Delete | `/admin/.../surveys/{id}` (DELETE) | `surveyjs.survey.delete` + delete grant |
| Answers: counts, chart rows, one response, its PDF | `/admin/.../surveys/{id}/dashboard[/results]`, `/responses/{rid}[/pdf]` (GET) | any `surveyjs.survey.*` + read grant on the data table |
| License key | `/admin/.../license-key` | any `surveyjs.survey.*` |
| Public survey (published/submit/progress/edit/files) | `/plugins/.../published/{key}/...` | public; the core section check decides (page, section) |

The plugin has no route that lists, exports or deletes responses (removed in wave 8): that is the core Data screen, under the grant on the survey's data table.

The list reply is `{items, canCreate}`; every survey in it and the single-survey reply carry `rights: {update, publish, delete}` (route permission plus grant) and `dataTableId` (null before the first response or without the read grant on the table), so the admin screen shows only the actions that will succeed. An error answer carries a code in `error` and the text an admin reads in `message` (host rule, plugin API 0.6.0); a refusal with a reason uses it as its code. A refused save or publish says why in `data.reason`: `draft_conflict` (409, someone else saved the draft), `answered_question_renamed` (409, a question with answers renamed or removed; the draft is saved), `reserved_question_name` (422; the draft is saved).

No own health route and no manifest `health` block: `SurveyJsHealthCheck` is tagged `selfhelp.plugin.health_check`, and the host's report (`GET /admin/plugins/sh2-shp-survey-js/health`, the plugin's Health tab) runs it in process.

## Configuration

The secrets `file_url_secret` (signs download links of uploads) and `visitor_secret` (signs the visitor cookie) are required plugin settings (`"required": true`); the number `file_url_ttl_seconds` (default 3600) is optional. `SURVEYJS_FILE_URL_SECRET`, `SURVEYJS_VISITOR_SECRET` and `SURVEYJS_FILE_URL_TTL_SECONDS` override them. The secrets have no default and no fallback to the host's `APP_SECRET`: without the first, uploads have no links; without the second, no visitor cookie is used. The plugin page flags them until set; the health check also warns while one is missing.

The licence key is the plugin setting `license_key` (manifest `settings`, a secret the host stores and never sends back in full, C14). The environment variable `SURVEYJS_LICENSE_KEY` overrides it (`envOverride`). It is read only by the license-key endpoint, the PDF export and the health check; never logged or echoed to non-admins.

## Versioning

Follows SelfHelp plugin SemVer: `patch` ships no DB change/migration, `minor` always ships a migration, `major` is a breaking change.
