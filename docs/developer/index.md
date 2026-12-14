# SurveyJS Plugin Developer Documentation

Audience: Plugin developers and technical operators.
Status: active.
Applies to: `tpfwb-pl-survey_js`.
Last verified: 2026-12-08 (structure checks named; task `2026-12-07-structure-checks`).
Source of truth: `backend/src/`, `frontend/src/`, `mobile/src/`, and `plugin.json`.

Engineering documentation for the SurveyJS plugin. See [../README.md](../README.md) for the full docs map.

Structure checks (blocking in `validate-plugin`): `composer deptrac` (backend layers + host plugin API only); `npm run lint -- --max-warnings=0` in `frontend/` and `mobile/` (SDK-only host imports; web `fetch` only in `src/api/`; mobile no direct network). Details in [architecture.md](architecture.md) (“Structure rules and checks”) and [mobile-architecture.md](mobile-architecture.md) (“Structure rules (lint)”).

- [concept.md](concept.md) - How the plugin works and why: who owns what, the life of a survey, what is stored where, the section fields, access, variables and the look. Draft for review; describes the design the SurveyJS 3 upgrade builds.
- [upgrade-plan.md](upgrade-plan.md) - Plan for the SurveyJS 3 upgrade: decisions, what is wrong today, core additions and the waves of work. Temporary; archived once the upgrade is done.
- [architecture.md](architecture.md) - Internals, services, schema, data flow, security, and structure checks.
- [mobile-architecture.md](mobile-architecture.md) - Mobile WebView renderer: self-contained SurveyJS runtime, typed host-services bridge, native-owned auth, security model, version axes, and mobile lint rules.
- [qa-scenarios.md](qa-scenarios.md) - Manual QA scenarios for validating behavior.

For the exact manifest contract (capabilities, permissions, routes, owned tables), see [../reference/manifest.md](../reference/manifest.md).
