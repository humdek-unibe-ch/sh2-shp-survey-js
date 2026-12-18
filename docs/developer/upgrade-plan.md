# SurveyJS plugin: upgrade plan

- **Audience:** everyone who decides, builds or reviews the SurveyJS 3 upgrade.
- **Status:** all questions are decided; waves 1 and 5 to 9 are built on the branch (unreleased). Temporary: archived once the upgrade is released.
- **Applies to:** `tpfwb-pl-survey_js` 0.3.4 and its upgrade to SurveyJS 3. Also touches `tpfwb-backend`, `tpfwb-shared` and `tpfwb-frontend`, and the mobile app (`tpfwb-mobile`).
- **Last verified:** 2026-12-17 (stored-data refresh is a host `res:` tag, not a contentful Mercure event); 2026-12-07 (install migration without catalogue seeding, from the code and a fresh install of 0.5.0); 2026-12-01 (survey language, light/dark mode, question texts); 2026-11-30 (plugin API 0.3.0, wave 9 uploads); 2026-11-19 (wave 8); 2026-11-17 from the code of 0.3.4, one test submission on a local instance, and core `main` at 0.1.44.
- **Source of truth:** the code for what is wrong today; [concept.md](concept.md) for where the upgrade goes; `concepts.md`, `rules.md`, `plugins.md` and `findings.md` in the `tpfwb-concepts` repository for the rules.

## 1. Goal

1. Move the plugin from SurveyJS 2.5.25 to SurveyJS 3 (3.2.5 on npm on 2026-11-16).
2. Give surveys the Mantine look of the site.
3. Make the plugin follow `rules.md` and `plugins.md`. It is the reference plugin and breaks several rules today.

Web first, mobile after. Point 3 is the largest part.

## 2. Decisions (2026-11-16, survey access 2026-11-17 and 2026-11-18)

| Topic | Decision |
| --- | --- |
| Theme | Web always uses the site's Mantine theme, for now. Field `survey-js-theme` dropped. Mobile close to HeroUI |
| `dynamic_replacement` | Dropped. Authors write `{{variables}}` in the survey; all variables of the section work |
| `close_modal_at_end` | Becomes `close_modal_on_save`, works like the core form |
| `update_based_on`, `auto_session_key` | Added to TPF Workbench, work as in SelfHelp 1 |
| `allow_anonymous` | Stays. Off means a login is needed, even on an open page |
| Map style | Finished in this upgrade; reads `sample_points` as in SelfHelp 1 |
| Renames | `survey-js` to `survey_js`, `gpxMap` to `gpx-map`, in place by migration (section 4) |
| Answers | One home: the data store. `survey_answer_links` dropped |
| Unfinished surveys | A data row marked `started`, then `updated`, as in SelfHelp 1. `survey_response_drafts` dropped |
| `survey_runs` | Dropped. Version, guest key and language are reserved columns in the response row; start, changes and finish come from core data history and the row's trigger |
| Survey access | Surveys get their own resource type `survey` in core data access (H6). Permissions `surveyjs.survey.read`, `.create`, `.update`, `.publish`, `.delete`; every admin endpoint checks the permission and the grant on that survey |
| Opening the screens | `surveyjs.survey.read` opens the SurveyJS admin page and menu entry, like `admin.page.read` for pages; the host opens a plugin page only for users holding the permission it declares (decided 2026-11-18, to be added to `rules.md`) |
| Role permissions win | Creating a survey gives the creator's roles the grant, not the permissions: editing or deleting even one's own survey needs `update` / `delete` (decided 2026-11-18) |
| View with other rights | On the role screen, ticking create, update or delete on an item also ticks view, and unticking view clears the rest; for every resource type, not only surveys (decided 2026-11-18) |
| New survey | The creator's roles that hold `surveyjs.survey.create` get all four rights on it, the same rule as pages (F14) and assets (6e). A non-admin cannot leave a survey with no managing role. Sharing a survey means granting it to another role |
| Publishing | The publish permission plus the update grant on the survey |
| Answers' access | When the survey's data table is created, the roles that can edit the survey also get a grant on the table (F15). After that the two grants are independent: a role can see the answers without editing the survey, or the other way round |
| Placing a survey | Needs the update right on the page plus a view grant on the survey, checked on save and on import. Editors may only choose surveys they have access to (confirmed 2026-11-18) |
| Response screens and exports | The plugin keeps the charts dashboard, one response drawn as the survey, and the PDF. It drops its response list and its CSV, Excel and JSON exports; the core data screens do this. Excel export is added to the core, for every data table (H5). Viewing, exporting and deleting answers use core data access, so the permissions `surveyjs.surveys.view-responses`, `export-*` and `delete-responses` are dropped |
| Core catalogue rows | Follow rule 7.8: the host installer writes the plugin's styles, fields and permissions from the manifest (H3), built first as its own task |
| Core additions | H1 to H7 (section 5) |
| Licence | The SurveyJS licence covers the developers, not the instances or their users. No question to SurveyJS needed |
| Rules | The upgrade and all new TPF Workbench work follow `concepts.md`, `rules.md`, `plugins.md` |

## 3. What is wrong today

| # | Problem | Rule | Finding |
| --- | --- | --- | --- |
| 1 | The browser sends the survey's limits and the backend believes it. No page or section check. The licence key is returned to any caller that asks for PDF | 4.10, 7.7 | F109 |
| 2 | Deleting a user leaves their runs, answer copies, drafts and files | 2.11, 7.6 | F93 |
| 3 | The migration writes core catalogue tables | 7.8 | F112 |
| 4 | Naming (`gpxMap`, `survey-js`), self-declared `official` trust | 2, 7.4a | F114 |
| 5 | A service refers to three host interfaces that do not exist | | F111 |
| 6 | Guest answers are stored as user `1` (`CoreDataTableWriter`: `$userId ?? 1`). The core's `DataService` calls exactly this a security bug | 2.3, 2.7 | new |
| 7 | Every answer is stored twice; dashboard, exports and PDF read the plugin's copy | 1.5, 7.3 | new |
| 8 | Uploaded files go to `var/plugin-data/`, which is not one of the kept volumes: lost on update, not in backups, unless `SURVEYJS_UPLOAD_DIR` moves it. Read from the code default and the volume list in `concepts.md`; compose file not checked | 9.1 | new |
| 9 | Responses are not in the standard envelope; requests have no schema | 1.4 | new |
| 10 | The daily time window is computed in UTC, not in the participant's timezone | concepts: timezones | new |
| 11 | `close_modal_at_end` and the map style do nothing: the value is passed around and never acted on; the map reads a field that is never created | | new |
| 12 | Own response list and exports next to the core's data screens | 1.5 | new |
| 13 | A matrix answer is split into one column per row, named `<question>.<row value>`. A row value with a space (`I sleep well`, the default when rows are plain text) gives a key the core refuses, so the whole submit fails with 400. Found 2026-11-17; fixed in wave 5, where a complex answer becomes JSON in one cell | 1.3 | new |

Rows marked "new" are tracked by this plan and fixed by its waves; they are not proposed for `findings.md`.

Proposed for `findings.md`, a core problem this plan does not fix: after a development install, the backend's compiled container did not contain the plugin's services until `cache:clear` was run. Seen once, not reproduced.

**Core work this plan must follow.** Core changes from the form-list and CMS-app tasks, merged into `main` on 2026-11-17 (core 0.1.44, `@tpfwb/shared` 1.24.0), that the plugin runs on:

- Every save of a data record keeps a revision in `data_revisions`, and an interactive change must name the version it saw (`expected_version`); an older one is refused with `409` (rule 2.13, F143). A survey that autosaves into its data row creates a revision on each autosave and must carry the row's version: check both before wave 5, they may decide how often progress is saved.
- One query engine reads the data store for every reader (`DataQueryEngine`, F20 to F22). The plugin's dashboard and per-response view read through it.
- A record's file is served through the page and section that show it (F165). Survey files follow the same model.
- Form routes refuse keys a form does not declare (F157). The plugin writes through `DataService`, not the form routes; confirm it is not affected.

## 4. Renaming without breaking anything

Sections point at their style and field values by id, not by name, so a rename changes metadata, not content. What can still break, and how it is prevented:

- **Old code reading new names.** The web part, the mobile part and the backend read fields by name. All three move to the new names in the same plugin release, and the migration runs in that release.
- **Mobile apps already built.** A phone app carries the plugin version it was built with. An app built with the old plugin would no longer find its fields after the migration. Mobile is released with the new names before or together with the backend migration, or the mobile part reads both names for one release.
- **Proof.** The migration is run on a copy of an instance with existing survey sections; every section still shows its survey with its settings, before and after a page publish.

## 5. What the core has to add

| # | Addition | Needed for | Size | Status |
| --- | --- | --- | --- | --- |
| H1 | A service a plugin calls to replace variables as a given section on a given page would | Variables in a survey | Medium | approved |
| H2 | A way for a plugin's web part to close the popup its page is shown in (shared SDK) | `close_modal_on_save` | Small | approved |
| H3 | The installer writes a plugin's styles, fields, field types, style groups, permissions and lookups from the manifest (rule 7.8, F112). Its own task, built first | Problem 3 | Large | approved |
| H4 | A service a plugin calls to check "may this caller see page P, and is section S on it", returning the published section's fields. First check whether something like it exists | Problem 1 | Small to medium | approved |
| H5 | Excel export in the core data screens, next to CSV and JSON, for every data table | Problem 12 | Small to medium | approved |
| H6 | Plugins register their own data-access resource types. The `resourceTypes` lookup is closed to plugins today (`LookupPolicyRegistry`: `CLOSED`); it opens for types declared in `plugin.json`, written by the host installer and tagged with the plugin id, never by a plugin migration. `DataAccessSecurityService` and `role_data_access` accept them, the "Permissions for role" screen shows them next to pages, data tables, assets and groups, and purging the plugin removes their grants | Survey access | Small to medium | approved 2026-11-17 |
| H7 | `SectionFieldBindingEvent`: when a section field is saved, a plugin may refuse the value (dispatched by `SectionTableBindingGuard`) | Placing a survey | Small | built; the rule it serves is decided, the hook itself is a new extension point (plugins.md, rule 7.1) |

## 6. Why these decisions

**Response screens.** Once answers live only in the data store, the core data screens show survey answers like any form's, with no plugin code. The plugin keeps only what the core cannot do: charts, a response drawn as the survey, and its PDF. Result: one list and one export for all data, whatever collected it. Excel was the one thing the core lacked, so it is added to the core and every data table gets it.

**Core catalogue rows.** Rule 7.8 and `plugins.md` section 3 (decided 2026-11-12, F112): everything a plugin adds to core catalogue tables is declared in the manifest and written by the host installer; a plugin migration touches only its own tables. This upgrade adds and renames fields, so it falls under the rule. H3 is built first, as its own task, so the plugin's field changes are written once, the right way.

## 7. Waves

The work ships in waves, not as one large change. Each wave:

- is one reviewable change per repository, with its own tests and documents;
- leaves every repository working and releasable when it is merged;
- updates the version pins (`supports.core`, `compatibility.tpfwb`) when it couples plugin and core.

| Wave | What | Repositories | Depends on |
| --- | --- | --- | --- |
| 1 | SurveyJS 3 and the Mantine adapter: package update, `elementIdPrefix`, adapter stylesheet, a test page with every question type in light and dark | plugin (web) | nothing; can start now |
| 2 | H3: the installer writes a plugin's styles, fields, permissions and lookups from the manifest. Its own task | backend | nothing |
| 3 | H4 access check, H1 variable replacement, H6 plugin resource types in data access | backend, frontend | 2 for H6 (the installer writes the type from the manifest) |
| 4 | H2 close the popup, H5 Excel export | shared, frontend, backend | nothing |
| 5 | Answers in one home: unfinished surveys as data rows, guests without owner, version, guest key and language as row columns, `survey_answer_links`, `survey_response_drafts` and `survey_runs` dropped, files in `var/form-files` | plugin (backend, web) | nothing (core data history is in `main` since 2026-11-17) |
| 6 | Access and limits on the server: calls name page and section, settings read from the section, timezone, schemas and envelope, variables in the survey; the four survey permissions and grants, rights for the creator's roles, data-table grant on create, the grant check when placing a survey on a page, old response permissions dropped | plugin (backend, web) | 3, 5 |
| 7 | Fields and styles: declared in the manifest, renamed in place, `update_based_on`, `auto_session_key`, `close_modal_on_save`, `gpx-map` reading `sample_points` | plugin (all parts) | 2, 4, 6 |
| 8 | Admin screens: Creator on SurveyJS 3, dashboard on Chart.js, response list and exports removed; older developer documents rewritten | plugin (web) | 1, 4, 5 |
| 9 | Mobile | plugin (mobile), mobile app | 7 |

Waves 1 to 8 are built on the branch `feature/surveyjs-3-mantine` (the core parts on `feature/surveyjs-3-upgrade` in backend, frontend and shared), not yet reviewed or released. Wave 9 is built on its own branch, `feature/surveyjs-3-upgrade-mobile`, to be reviewed.

Waves 1, 2, 4 and 5 do not depend on each other; H6 in wave 3 needs wave 2. Dropping `survey_response_drafts` in wave 5 discards surveys that are half filled at that moment; deploy it when no study is running, or tell participants.

### Live checks and fixes (2026-11-18)

- **Checked live** (Chrome, impersonating a role): survey permissions and grants (delete, publish, restore, creator gets the grant), answers behind the data table grant, placing a survey, once per user, once per window, not active, one row per response, upload folder, edit mode, `update_based_on`, redirect at end, `close_modal_on_save` in a page popup, Save PDF, an action on `finished` (job queued, then removed), deleting a user removes answers and files, `gpx-map`, a page published before the rename, and the same page published again.
- **Fixed:** a plugin admin page opened by link without its permission (core); `surveyjs.survey.read`; default texts for empty state labels; a false "License not configured"; the role screen ticks view with other rights (core); `update_based_on` naming a column the core reserves (`record`, `user`, …) failed silently and is now ignored; Leaflet's stylesheet was never loaded, so every `gpx-map` broke the page layout (also on `main`); deleting a survey kept its data table and left its files on disk without their rows, and now deletes both (with the delete grant on the table).
- **Texts (2026-11-19):** every text the participant sees is a translatable section field; empty shows nothing, only the error texts have a default.
- **Mobile (done 2026-11-27, see wave 9):** the mobile part never uploaded files (the host sends JSON only), so there was no file id to change; a file question now refuses the file with a message until the plugin SDK can upload. It shows the section's texts.
- **Uploads as core files (2026-11-19, checked live):** signed in and as a guest, upload, a refused type, submit with a key of another response (dropped), answers with links, a tampered link (403), the Data screen file columns and the core delivery and zip, and deleting the survey (table and files of both gone).
- **Core role problems found while testing** are in `tpfwb-concepts/findings.md` (F208 to F218). The SurveyJS roles popup that lists only the caller's surveys (F215) is reverted until F210 is fixed.

### Wave 8 as built (2026-11-19)

- **Screens.** The survey list is its own screen (search, state filter, the host's table look, row actions view, edit, duplicate, archive, delete); a survey opens on its tabs Design, Answers, Versions, Settings. The place is kept in the query string with real history entries, so back and forward work; links from before (`view=designer|dashboard|responses`) still land.
- **Rights in the screen** (the open point "read-only users still see New Survey"). A plugin cannot read the user's permissions, so the list reply is `{items, canCreate}` and every survey carries `rights: {update, publish, delete}` and `dataTableId`. `SurveyAccessService::rightsFor()` combines the route permissions (`UserPermissionService`, the request's user entity has no loaded roles) with the grant masks in one query and without an audit row per check. The screen only hides; every call is still checked.
- **Creator.** Built once per survey; saving and publishing no longer rebuild it (undo and scroll kept). Read-only without the update right; a 409 on save or publish offers "load the saved version" or "overwrite"; leaving with unsaved changes asks first. The Design tab stays mounted while other tabs are open. Already on SurveyJS 3.2.5 since wave 1.
- **Answers.** The plugin's response list, its delete route and the dashboard's Tabulator table are removed (routes `surveyjs_admin_responses`, `surveyjs_admin_response_delete`, event `response_deleted`, the summary's `recent`); the core Data screen does this and is linked. The Answers tab keeps counts, the charts (`survey-analytics` 3 draws with Chart.js by default, so no change was needed) and one response drawn as the survey, opened by record or response ID, with its PDF. Tabulator left the bundle (`plugin.esm.js` 132 to 113 kB, `plugin.css` 1037 to 993 kB).
- **Look.** A plugin may not import host components, so `admin/ui/` copies the host's `PageHeader`, `ModalWrapper`, `EmptyState` and admin table styles. Proposed for `findings.md`: an admin UI kit in the plugin SDK, so plugin screens follow the host's look without copies.
- **Docs.** `architecture.md`, `qa-scenarios.md`, the user guide and the manifest reference rewritten for the screens; the user guide's sections on key slugs, themes and a `surveyjsAnswers` style that does not exist are gone.
- **Found in the live test (2026-11-19, fixed).** The admin list query left archived surveys out, so archiving made a survey vanish; it now returns them and the section picker hides them (except the one a section uses). A hidden tab's effects re-run when it shows again (Mantine 9 keeps hidden panels like React `Activity`), which rebuilt an empty Creator after switching tabs; the Creator is now built once per survey and edit right. Restore never made a new version (it points the current version back); the Versions tab marked the newest as current and the docs said otherwise; both corrected.
- **Full test (2026-11-23).** Every screen tested again in Chrome, including errors, deep links, dark mode, empty states, the publish guard and the archive cycle. Found and fixed: a refused publish of a renamed answered question showed the draft-conflict choices, and the draft the publish call had saved left the editor with a stale draft hash (the next save then clashed with itself); refusals now carry `data.reason` and the editor reloads the survey after a non-conflict refusal. Smaller fixes: old links rewritten in the address bar, readable not-found and not-shared messages, "Enter a name." on blank names, no response lookup without responses, "Show active" after unarchiving, the archive note clears on the next action. Seen only in the automated browser: modals take 1 to 2 seconds to open and close, also the host's own `ModalWrapper`, so clicks right after are lost; most likely Chrome slowing timers in an unfocused window, to be checked by hand.
- **Not done here.** Duplicate is still composed in the browser (create with the definition), now as a draft. Mercure delivery to the Answers tab was not checked live.

### Wave 9 as built (2026-11-18)

- Plugin mobile part only; the mobile app needed no change: its page renderer already seeds `page_id` into the values every style gets. SurveyJS 3.2.5 in the WebView with HeroUI-like tokens; calls name page and section and send a per-run `guest_key` as query parameters (the backend accepts `guest_key` next to the web header); no config echo; envelope reasons; `survey_js` with the old name as fallback.
- **Checked:** mobile unit tests, the build, and the generated WebView page booted headless and driven through its bridge (a SurveyJS 3 survey renders, no errors). **Not checked:** the app on a device or simulator, or the CMS mobile preview.
- **Open:** `language_id` and route parameters are not sent (labels fall back to the stored text); guest resume lasts one app run; the WebView page background is SurveyJS's default.
- **Brought up to date (2026-11-27)** with waves 8 and the pre-PR review, after merging `feature/surveyjs-3-mantine` into the mobile branch. The client reads only the survey key and the texts from the section; every setting comes from the server's `runtimeConfig` and "not active" from `state.notActive` (the client window check and the limits in `enforce` are gone; the submit sends `submission`: response id, edit mode, progress). `_Comment` comment suffix. All 11 participant texts as on web, plain text (`stripHtmlToText`), empty shows nothing, error texts have a default. Autosave interval and the time limit run in the WebView and stop after a submit; the time limit drops the progress (`DISCARD_PROGRESS`, `DELETE /progress`). After a submit the success texts show, also with once per user; **new response** starts a fresh survey (hidden with once per user or schedule). A login-required load shows `label_login_required`. Bridge protocol 2. Shared `^1.30.0`.
- **Checked (2026-11-27):** mobile typecheck, 44 unit tests, the build, and the built WebView page driven headless through its bridge (Other comment saved as `colour_Comment`, file refused with the message and no base64 in the answers, submit without limits, success texts and new response, not active, already answered, once per user, empty texts, failed submit). **Not checked:** the app on a device or simulator, the CMS mobile preview.
- **Checked in the app (2026-11-27, Expo web on `localhost:8081`, signed in):** survey 2 loads with page, section and guest key, resumes the saved page, the file question shows the message with no file in the answer, "Other" stored as `radiogroup_Comment` (data row 206), submit 201, the frame follows the content. Found and fixed: the participant routes lacked `"public": true` (rule 4.9), so guests got 401 on web and mobile; a never-signed-in guest saw "session expired"; the frame never shrank. The dev database got the flag through the host's route sync (`PluginApiRouteSynchronizer::sync`; `tpfwb:plugin:update` refuses the same version) and a cache clear.
- **Waiting for the plugin SDK (Stefan, 2026-11-27):** uploads through the app, section HTML with formatting (`parseInlineRich`), and app storage for the guest key. The microphone permission is already declared by the app. The plugin's own question types (rich text, GPX, video, microphone) are not registered in the WebView and do not show in the app.
- **SDK adopted (2026-11-30):** the backend moved to the plugin API 0.3.0 (Stefan's brief of 2026-11-25 plus the doors added for this plugin on `feature/plugin-api-records-files-tables` in the backend, `feature/plugin-api-0.3.0` in shared; host hooks C20 additions, C31 to C33). In the app: uploads through `host.upload` after a progress save, the plugin's question types registered in the WebView with the web's code (GPX without the map, rich text as a plain box), a recording asks the app for the microphone first, the section messages as HTML (bundled DOMPurify with the host's inline rules), the guest key in the plugin's device storage. Bridge protocol 3. Open: recording in a native WebView needs a device run (F329; the page loads from a string, so `getUserMedia` may be missing on a platform).
- **Language, light/dark mode and question texts (2026-12-01).** The host passes the typed `page` to plugin styles on web and in the app (`IPluginStylePage` of the shared SDK: `locale` the language code, `colorScheme` `light`/`dark`). The survey takes its language from `page.locale` (the app falls back to `values.language` on an older host) and switches when the participant does (`SET_LOCALE`); SurveyJS's own words ship for de/fr/it. The app survey follows the app's light/dark mode (`INIT.theme`, `SET_THEME`, SurveyJS default themes without brand colours). The Creator shows the Translation tab with every language SurveyJS ships. The custom questions mount inside the question content with `sd-action` buttons; their texts are localizable properties with English defaults, translated in the Creator (the built-in de/fr/it texts of the video message are gone). Feature flags: the admin's global switch reaches the web manifest; the app ignores flags.
- **Release order:** wave 6 makes the backend refuse calls without page and section, and wave 7 renames the field. Mobile apps built with the old plugin stop loading surveys after the backend update; release the mobile part (and rebuild the apps) together with it.

### Wave 7 as built (2026-11-17)

- **Manifest catalogue.** `plugin.json` declares `styleGroups`, `fieldTypes` (`select-survey-js`), `fields` and `styles[].fields`; the installer (H3) adopted the unowned style group and field type. `close_modal_on_save`, `own_entries_only` and `redirect_at_end` are core fields the style links. The install migration no longer seeds any catalogue row (removed in 0.5.0, task `2026-12-04-sh1-leftovers`): on a fresh install the installer writes every style, field and link from the manifest; it only creates the plugin's own tables.
- **Renames and published versions (critical, found while building).** A published page version stores field names and the style name, so section 4's "a rename changes metadata, not content" does not hold for published pages. Until a page is published again it names `survey-js` and `gpxMap`. The backend resolver, the H7 subscriber and the runtime read the old field name as a fallback, and the web part keeps a `gpxMap` renderer; these can go one release after everyone republished. Mobile reads `survey-js` until wave 9.
- **Not removed by the installer:** fields that leave the manifest (`survey-js-theme`, `dynamic_replacement`, `close_modal_at_end`) stay as unlinked rows until purge; the installer deletes stale permissions but not stale fields. The field type `select-survey-js-theme` was never owned and stays.
- **Row key.** `update_based_on` and `auto_session_key` follow SelfHelp 1 (`SURVEY_USAGE.md`): the key comes from the link (`extra_param_<name>`, `sid`), is stored as a cell, and finds the unfinished row whoever started it; knowing the key is ownership, as in SelfHelp 1. Tested live in preview with `auto_session_key`.

### Wave 6c as built (2026-11-17)

- `SurveyJsApi` writes every reply as the core envelope (core `ApiResponseFormatter`) into the response the controller holds, so the guest cookie and the licence header stay; a refusal's reason is `data.reason`. Write requests are checked with `justinrainbow/json-schema` against the plugin's own schemas (`Resources/schemas/requests/`), since the core validator reads only the core's schema folder. Response schemas are not written yet.

### Wave 6b as built (2026-11-17)

- **Permissions and grants.** `SurveyAccessService` checks the grant on a survey (resource type `surveyjs_survey`, declared in the manifest's `lookups`, H6) after the route permission; the list is filtered by read grants; creating grants the creator's roles that hold `create` (admin excluded); deleting revokes the survey's grants. `SurveyJsDataAccessResourcesSubscriber` lists the surveys on the role screen.
- **Answers.** Dashboard, responses, PDF, response delete and staff file access check the grant on the survey's data table. When `SurveyResponseStore` creates the table, the roles with the update grant on the survey get full rights on it (F15).
- **Placing.** Needed a core hook: H7, `SectionFieldBindingEvent`, dispatched by `SectionTableBindingGuard` on section save and import. `SurveyJsSectionBindingSubscriber` refuses a survey the editor may not see. H7 is not in section 5 above; added during the build.
- **Known limits.** A plugin route may only use the plugin's own permissions, so a role that may read a survey's data table but holds no survey permission uses the core data screens, not the plugin dashboard. The grants were run live with a non-admin account on 2026-11-18 (see "Live checks and fixes").

### Wave 6a as built (2026-11-17)

- **Calls name page and section.** The host passes `page` (`id`, `languageId`, `preview`, `routeParams`) to plugin styles through `PluginStyleHost` (frontend, shared SDK `IPluginStylePage`); the runtime sends them as query parameters on every public call. `SurveySectionResolver` runs the core check (H4) and reads the settings; the timezone is the participant's, else the CMS default. Variables come from H1; `dynamic_replacement`, the client config header and the `choices` endpoint are gone.
- **Still on the client:** the `timeout` countdown. Its value now comes from the section, but the server cannot check it yet: a row's timestamp is its last change, and the start of a response is only in core data history. Open point.
- **Files (2026-11-19):** uploads are core form files of the response's row (F219). Staff open them in the core Data screen; participants and guests through a short signed link the plugin hands out with their answer (not yet through page and section, F165).

### Wave 5 as built (2026-11-17)

- **Store.** `SurveyResponseStore` is the only code that touches responses: one row per response in `tpfwb_surveyjs_<survey id>`, trigger `started` (first progress save), `updated` (later saves), `finished` (submit). Reserved columns: `response_id`, `survey_revision`, `guest_key`, `language`, `page_no`; publishing refuses a question with one of these names or a core row column (`422`).
- **Version check (rule 2.13).** The plugin writes as a trusted system writer (`RecordWriteContext` with no expected version), like other plugin writes: the participant never edits a row by number, only through the plugin, which finds the row itself. Every save still keeps a revision; progress is saved on page change and on the optional autosave interval, so the number of revisions follows those settings.
- **Guest key.** The visitor cookie never reached a browser: the BFF drops cookies the backend sets. The web runtime now keeps a random 128-bit guest key in `localStorage` and sends it as `X-SurveyJs-Guest-Key`; the backend still accepts the signed cookie from clients that call it directly. A row keeps the guest key only when a guest wrote it. Open point for review: this is a plugin-side choice, a core way for plugins to keep a guest identity (for example a BFF-managed cookie) would replace it.
- **Exports.** The plugin's CSV, Excel and JSON export routes and buttons are removed in this wave already (they read the dropped tables); the response list, detail, PDF and delete stay and read the store until wave 8. The `export-*` and response permissions stay until wave 6.
- **Lost on upgrade.** Unfinished drafts, and the revision and visitor id of earlier responses (a plugin migration may not write core tables). Earlier guest responses (stored with user 1) no longer count for guest limits. Files uploaded before are not carried over: uploads are now core form files of the response (2026-11-19).
- **Not tested here.** Mercure delivery of the host `res:` notice and of `presence` (no hub in the local check). The route rows of the removed export routes stay in a dev database until the next plugin update re-syncs routes.
