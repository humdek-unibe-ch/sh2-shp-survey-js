/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Public accessor for the self-contained SurveyJS WebView runtime HTML.
 *
 * The native RN shell loads this string into `react-native-webview`
 * (`source={{ html }}`) on native and into a `srcdoc` iframe on web export.
 * The string is the Vite single-file bundle (SurveyJS JS + CSS inlined, no
 * CDN/network for the runtime itself). See `generated/runtimeHtml.ts`.
 */

import { SURVEYJS_WEBVIEW_HTML } from './generated/runtimeHtml';

export { SURVEYJS_WEBVIEW_HTML };

/** The image rule of the built page's CSP (`index.html`), which {@link runtimeHtmlFor} widens. */
export const BUILT_IMG_SRC = 'img-src data: blob:;';

/**
 * The runtime page for one backend. Its CSP also lets images and media load
 * from https (survey images, the video question) and from the backend (the
 * signed links of uploaded files, also on a plain-http dev server). Scripts,
 * styles and requests stay closed. An API base that is not a plain
 * `http(s)://host[:port]` adds nothing.
 */
export function runtimeHtmlFor(apiBaseUrl: string | null): string {
    const origin = /^(https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?)(?:\/|$)/.exec(apiBaseUrl ?? '')?.[1];
    const sources = origin ? `blob: https: ${origin}` : 'blob: https:';
    return SURVEYJS_WEBVIEW_HTML.replace(BUILT_IMG_SRC, `img-src data: ${sources}; media-src ${sources};`);
}
