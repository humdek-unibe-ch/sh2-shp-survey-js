<!--
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
-->

# SurveyJS Plugin — Mobile Guide

Audience: Non-technical users, admins, and operators.
Status: active.
Applies to: TPF Workbench SurveyJS plugin (`tpfwb-pl-survey_js`), mobile renderer `@tpfwb/pl-survey_js-mobile` >= 0.4.0.
Last verified: 2026-12-05.
Source of truth: Observable product behaviour of the current build (`mobile/src/`, the WebView runtime, and the host mobile shell).

This guide explains what the SurveyJS plugin does on the TPF Workbench
mobile app and the CMS **mobile preview**, and how to configure it.

## What ships today

The mobile renderer hosts the **same official SurveyJS runtime the
web frontend uses** (`survey-core` + `survey-react-ui`) inside a
self-contained WebView. There is **no separate native survey UI** —
mobile renders the exact same survey JSON, so behaviour matches web.

| Capability                              | Web (Mantine) | Mobile (WebView) |
|-----------------------------------------|---------------|------------------|
| View a published survey                 | ✅            | ✅               |
| Fill in answers (all question types)    | ✅            | ✅               |
| Client-side validation                  | ✅            | ✅               |
| Conditional logic / multi-page          | ✅            | ✅               |
| **Submit answers** (real response)      | ✅            | ✅               |
| Autosave / resume a draft               | ✅            | ✅ (a guest only until the app closes) |
| Completion screen + redirect            | ✅            | ✅               |
| Once-per-user / scheduled windows       | ✅            | ✅               |
| Submit from CMS **mobile preview**      | ✅            | ✅               |
| Follows the page language (translations) | ✅           | ✅               |
| Follows light / dark mode               | ✅ (the site theme) | ✅ (the app setting) |
| Survey Creator (admin tool)             | ✅            | ❌ (web-only)    |
| Side-by-side version compare            | ✅            | ❌ (web-only)    |
| GDPR erasure UI                         | ✅            | ❌ (web-only)    |

The submit path is identical to web: a mobile submission stores a
**real** survey response (the backend has no "preview" mode), so the
CMS mobile preview persists answers exactly like the live app.

## How a survey reaches a mobile screen

```text
Admin (web)  →  create + publish a survey  →  surveys / core revision journal
                                                │
Frontend page hosts a `surveyjs` section  ──────┤
                                                │
Mobile app pulls the same page              ←───┘
   via the host page API, spots the `surveyjs`
   style, and renders the plugin's mobile shell.
```

The mobile renderer:

1. Reads the same section field (`survey_id` = the survey) the web
   renderer reads.
2. Loads the self-contained WebView runtime (the official SurveyJS
   library, bundled inside the package — **no CDN, no network for the
   runtime itself**).
3. The WebView asks the native app to load the survey definition,
   save progress, upload files and submit. **The native app performs
   every authenticated request** (it owns the access token and token
   refresh); the WebView never sees your token.
4. Shows SurveyJS validation, completion, and the configured redirect
   exactly as on the web.

## Language and light or dark mode

The survey shows its texts in the language of the page: the participant's
language in the app, and it changes when the participant switches the app
language. The texts come from the translations the author entered in the
Survey Creator (Translation tab); a text without a translation shows the
survey's default text. The survey's own buttons and messages (Next, Complete,
"required") come in German, French and Italian. The buttons and hints of the
GPX, video and voice recording questions are translated the same way in the
Creator.

The survey follows the app's light or dark mode, also while it is open. The
app's accent colour stays; only the surfaces and the text change.

## What the operator configures

Mobile reads the **same CMS style fields** as web — there is nothing
mobile-specific to set. The runtime honours:

| Section field / runtime option | Mobile behaviour                                   |
|--------------------------------|----------------------------------------------------|
| `survey_id` (survey)           | Selects which published survey to render.           |
| Redirect at end                | Navigates to the CMS keyword after completion.      |
| Autosave interval              | Saves a draft so a participant can resume.           |
| Once per user / once per schedule | Server-enforced; mobile shows the locked state.  |
| Start / end time (schedule)    | Server-enforced; mobile shows the "not active" text. |
| Time limit                     | Ends the survey and shows the "time is up" text.     |
| Texts (loading, done, not active, time up, sending, success, error, new response) | The same texts as on web, in the page language, with their formatting (bold, lists, links). An empty text shows nothing. A link opens like the redirect at the end. |
| Allow anonymous                | A guest who closes the app finds their unfinished survey again when they come back (until they sign out). |

## Supported / unsupported question types

Because mobile runs the official SurveyJS library, **every standard
SurveyJS question type works** (text, comment, radio/checkbox/dropdown,
boolean, rating, ranking, matrix family, image picker, expression,
HTML, panels, dynamic panels, conditional logic, etc.).

The plugin's custom question types and a few platform features have
documented limitations inside a WebView:

| Question type / feature       | Mobile (WebView) status                                  |
|-------------------------------|----------------------------------------------------------|
| All standard SurveyJS types   | ✅ Full parity with web.                                  |
| File upload                   | ✅ Files are uploaded as on web (at most 25 MB per file in the app; the survey may allow less). Needs app version 0.4.0 or newer; an older app shows a clear update message. |
| Video, GPX                    | ✅ As on web; a GPX answer shows its distance and points, without the map. |
| Voice recording (microphone)  | ✅ The app asks for the microphone the first time. If the participant said no for good, the app opens its settings to turn it on. Needs app version 0.4.0 or newer. |
| Rich text                     | ⚠️ A plain text box in the app (no formatting buttons); the answer is kept as on web. |
| PDF export of a response      | ❌ Web-only (admin/operator feature).                     |

Unsupported items degrade **inside the same survey** with a clear
message; they never bounce the participant out to a browser. "Open on
web" only appears when the mobile renderer package is **missing or
incompatible** with the installed plugin — never for an individual
question type.

## Troubleshooting

### "The survey shows 'Open on web' instead of rendering"

The installed plugin version needs a compatible mobile renderer in the
app build. Rebuild the mobile app / preview image after the plugin is
updated, or check that `compatibility.mobile` in the plugin matches the
app's mobile renderer version (see the developer
[mobile architecture](../developer/mobile-architecture.md) doc).

### "The survey renders blank"

- Confirm the survey has a current published version.
- Confirm the device can reach the backend — the **native app** loads
  the definition and submits; if the app is signed out you will see a
  "session expired" prompt with a retry.

### "My session expired mid-survey"

Long surveys are safe: token refresh lives in the native app, not the
WebView. If your session truly expires, the shell shows a session
notice and lets you retry after re-authenticating; your in-progress
answers are kept by autosave when enabled.

## Related

- [User guide](./user-guide.md)
- [Mobile architecture (developer)](../developer/mobile-architecture.md)
- [Plugin architecture](../developer/architecture.md)
- [Publishing guide](../operations/publish.md)
