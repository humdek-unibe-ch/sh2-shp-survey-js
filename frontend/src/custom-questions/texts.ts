/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
import type { Serializer as SerializerType } from 'survey-core';

type TLanguageTexts = { en: string } & Partial<Record<'de' | 'fr' | 'it', string>>;

/**
 * The texts the custom questions show, with the built-in translations used
 * when the author leaves a text empty. The keys that are question properties
 * (`AUTHOR_TEXTS`) are localizable in the Creator like any title; the others
 * are system messages and only follow the survey language.
 */
export const CUSTOM_QUESTION_TEXTS = {
    recordText: { en: 'Record', de: 'Aufnehmen', fr: 'Enregistrer', it: 'Registra' },
    recordAgainText: { en: 'Record again', de: 'Erneut aufnehmen', fr: 'Enregistrer à nouveau', it: 'Registra di nuovo' },
    stopText: { en: 'Stop', de: 'Stopp', fr: 'Arrêter', it: 'Ferma' },
    readyText: { en: 'Ready to record.', de: 'Bereit zur Aufnahme.', fr: 'Prêt à enregistrer.', it: 'Pronto per registrare.' },
    chooseFileText: { en: 'Choose a GPX file', de: 'GPX-Datei wählen', fr: 'Choisir un fichier GPX', it: 'Scegli un file GPX' },
    chooseAnotherFileText: { en: 'Choose another file', de: 'Andere Datei wählen', fr: 'Choisir un autre fichier', it: 'Scegli un altro file' },
    noFileText: { en: 'No file chosen', de: 'Keine Datei gewählt', fr: 'Aucun fichier choisi', it: 'Nessun file scelto' },
    requiredWatchMessage: {
        en: 'Please watch the entire mandatory video segment before continuing.',
        de: 'Bitte schauen Sie das gesamte vorgeschriebene Videosegment, bevor Sie fortfahren.',
        fr: 'Veuillez regarder le segment vidéo obligatoire avant de continuer.',
        it: "Guarda l'intero segmento video obbligatorio prima di continuare.",
    },
    recording: { en: 'Recording… {time}', de: 'Aufnahme läuft… {time}', fr: 'Enregistrement… {time}', it: 'Registrazione… {time}' },
    saving: { en: 'Saving the recording…', de: 'Aufnahme wird gespeichert…', fr: "Enregistrement de l'audio…", it: 'Salvataggio della registrazione…' },
    recorded: { en: 'Recorded ({time}).', de: 'Aufgenommen ({time}).', fr: 'Enregistré ({time}).', it: 'Registrato ({time}).' },
    uploading: { en: 'Uploading…', de: 'Wird hochgeladen…', fr: 'Envoi…', it: 'Caricamento…' },
    uploadFailed: { en: 'Upload failed: {reason}', de: 'Hochladen fehlgeschlagen: {reason}', fr: "Échec de l'envoi : {reason}", it: 'Caricamento non riuscito: {reason}' },
    parseFailed: { en: 'This is not a readable GPX file: {reason}', de: 'Diese GPX-Datei ist nicht lesbar: {reason}', fr: "Ce fichier GPX n'est pas lisible : {reason}", it: 'Questo file GPX non è leggibile: {reason}' },
    trackSummary: {
        en: '{points} GPS points · sampled {sampled} · {distance}',
        de: '{points} GPS-Punkte · {sampled} ausgewählt · {distance}',
        fr: '{points} points GPS · {sampled} retenus · {distance}',
        it: '{points} punti GPS · {sampled} campionati · {distance}',
    },
    recordingUnavailable: { en: 'Recording is not available here.', de: 'Aufnehmen ist hier nicht möglich.', fr: "L'enregistrement n'est pas disponible ici.", it: 'La registrazione non è disponibile qui.' },
    microphoneError: { en: 'The microphone could not be used: {reason}', de: 'Das Mikrofon konnte nicht verwendet werden: {reason}', fr: "Le microphone n'a pas pu être utilisé : {reason}", it: 'Non è stato possibile usare il microfono: {reason}' },
    microphoneDenied: { en: 'Recording needs access to the microphone.', de: 'Für die Aufnahme braucht es Zugriff auf das Mikrofon.', fr: "L'enregistrement nécessite l'accès au microphone.", it: "La registrazione richiede l'accesso al microfono." },
    microphoneBlocked: {
        en: 'Allow the microphone for this app in the settings, then record again.',
        de: 'Erlauben Sie das Mikrofon für diese App in den Einstellungen und nehmen Sie dann erneut auf.',
        fr: "Autorisez le microphone pour cette application dans les réglages, puis enregistrez à nouveau.",
        it: "Consenti il microfono per questa app nelle impostazioni, poi registra di nuovo.",
    },
    appTooOld: { en: 'Recording needs a newer version of the app.', de: 'Für die Aufnahme braucht es eine neuere Version der App.', fr: "L'enregistrement nécessite une version plus récente de l'application.", it: "La registrazione richiede una versione più recente dell'app." },
    appNotReady: { en: 'The app is not ready yet. Please try again.', de: 'Die App ist noch nicht bereit. Bitte versuchen Sie es erneut.', fr: "L'application n'est pas encore prête. Veuillez réessayer.", it: "L'app non è ancora pronta. Riprova." },
    noVideoUrl: { en: 'No video URL configured.', de: 'Keine Video-URL hinterlegt.', fr: 'Aucune URL de vidéo configurée.', it: 'Nessun URL video configurato.' },
} satisfies Record<string, TLanguageTexts>;

export type TCustomQuestionText = keyof typeof CUSTOM_QUESTION_TEXTS;

/** Why the host refused a recording before it started; the question shows the matching text. */
export type TRecordingRefusal = 'denied' | 'blocked' | 'appTooOld' | 'appNotReady';

export const RECORDING_REFUSAL_TEXT: Record<TRecordingRefusal, TCustomQuestionText> = {
    denied: 'microphoneDenied',
    blocked: 'microphoneBlocked',
    appTooOld: 'appTooOld',
    appNotReady: 'appNotReady',
};

/** The texts an author can change per question and per language in the Creator. */
export const AUTHOR_TEXTS: Record<'video' | 'gpx' | 'microphone', TCustomQuestionText[]> = {
    video: ['requiredWatchMessage'],
    gpx: ['chooseFileText', 'chooseAnotherFileText', 'noFileText'],
    microphone: ['recordText', 'recordAgainText', 'stopText', 'readyText'],
};

export interface ITextSource {
    getLocalizableStringText?: (name: string) => string;
    getLocale?: () => string;
}

/** Registers a question type's author texts as localizable properties, shown empty with the built-in text as placeholder. */
export function addAuthorTexts(serializer: typeof SerializerType, className: 'video' | 'gpx' | 'microphone'): void {
    for (const name of AUTHOR_TEXTS[className]) {
        const existing = serializer.getProperty(className, name);
        if (existing) continue;
        serializer.addProperty(className, {
            name,
            isLocalizable: true,
            category: name === 'requiredWatchMessage' ? 'validation' : 'general',
            placeholder: CUSTOM_QUESTION_TEXTS[name].en,
        });
    }
}

/**
 * A text in the survey's language: the author's text for an author text,
 * otherwise the built-in translation (English when the language has none).
 * `{name}` placeholders are filled from `values`.
 */
export function customText(question: ITextSource, key: TCustomQuestionText, values: Record<string, string> = {}): string {
    const authored = question.getLocalizableStringText?.(key) ?? '';
    const builtIn: TLanguageTexts = CUSTOM_QUESTION_TEXTS[key];
    const language = (question.getLocale?.() || 'en').slice(0, 2) as keyof TLanguageTexts;
    const text = authored.trim() !== '' ? authored : builtIn[language] ?? builtIn.en;
    return text.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}
