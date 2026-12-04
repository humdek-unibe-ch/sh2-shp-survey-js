/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * A section text as safe HTML inside the app's WebView, like the web runtime
 * shows it (`frontend/src/runtime/stateMessage.ts`). The app has no host
 * sanitizer, so the runtime bundles DOMPurify with the rules of the host's
 * `inline` profile (`sanitizeHtmlForParsing`; plugins.md: HTML inside the
 * plugin's own WebView). Markdown goes through the web's own renderer.
 *
 * Built only by the WebView Vite bundle (DOMPurify needs a DOM).
 */

import DOMPurify from 'dompurify';

import { renderMarkdown } from '../../../../frontend/src/runtime/markdown';

const ALLOWED_TAGS = ['p', 'div', 'span', 'strong', 'em', 'b', 'i', 'u', 'br', 'a', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const ALLOWED_ATTR = ['href', 'target', 'rel'];

/** The text as safe HTML, or null when the section leaves it empty (editor output like `<p></p>` counts as empty). */
export function sectionHtml(label: string | null | undefined): string | null {
    const value = label?.trim() ?? '';
    if (value === '') return null;
    const isHtml = value.startsWith('<') && value.endsWith('>');
    const safe = DOMPurify.sanitize(isHtml ? value : renderMarkdown(value), { ALLOWED_TAGS, ALLOWED_ATTR });
    const text = safe.replace(/<br\s*\/?>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').trim();
    return text === '' ? null : safe;
}
