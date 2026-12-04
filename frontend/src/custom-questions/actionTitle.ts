/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/** The label element the SurveyJS `sd-action` styles colour, as on the survey's own buttons. */
export function actionTitle(...content: Array<Node | string>): HTMLSpanElement {
    const title = document.createElement('span');
    title.className = 'sd-action__title';
    title.append(...content);
    return title;
}
