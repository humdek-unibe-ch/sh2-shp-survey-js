/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Isolated SurveyJS WebView runtime (browser side).
 *
 * Renders the OFFICIAL SurveyJS React UI (`survey-react-ui` + `survey-core`)
 * — the same library the web frontend uses — so mobile gets full parity
 * (same JSON, question types, validation, conditional logic, completion).
 * It owns the UI lifecycle but NOT the network: it emits typed intents over
 * the bridge and the native host performs every authenticated call and
 * returns the result.
 *
 * The plugin's own question types (rich text, video, GPX, voice recording)
 * and file answers use the web runtime's code (`frontend/src/custom-questions`);
 * files go to the server through the host (`UPLOAD_FILE`), and a recording
 * starts only after the app was asked for the microphone (`REQUEST_PERMISSION`).
 *
 * The steps around the survey (loading, done, closed, time up, sent, failed)
 * show the section's texts, as on web: messages as sanitized HTML, titles and
 * loading labels as plain text. An empty text shows nothing, only the error
 * texts have a default.
 *
 * Built ONLY by the WebView Vite bundle (`vite.webview.config.ts`) into a
 * single self-contained HTML (survey-core + survey-react-ui JS/CSS inlined,
 * no CDN). Excluded from the package `tsc`.
 */

import { useEffect, useRef, useState } from 'react';
import { ComponentCollection, Model, Serializer, settings, setupLocale } from 'survey-core';
import { DefaultDark, DefaultLight } from 'survey-core/themes';
import { registerSurveyLocales } from '../../../../frontend/src/runtime/surveyLocales';
import { Survey } from 'survey-react-ui';

import { registerGpxQuestion } from '../../../../frontend/src/custom-questions/gpx';
import { registerMicrophoneQuestion } from '../../../../frontend/src/custom-questions/microphone';
import type { TRecordingRefusal } from '../../../../frontend/src/custom-questions/texts';
import { registerRichTextQuestion } from '../../../../frontend/src/custom-questions/richText';
import { registerCustomQuestionRuntime } from '../../../../frontend/src/custom-questions/runtimeBridge';
import { registerVideoQuestion } from '../../../../frontend/src/custom-questions/video';
import '../../../../frontend/src/custom-questions/custom-questions.css';
import type { IRuntimeConfig } from '../../api/surveys';
import { BRIDGE_SOURCE, BRIDGE_PROTOCOL_VERSION } from '../../bridge/messages';
import type { TColorScheme, THostToWebviewMessage } from '../../bridge/messages';
import {
    createSurveyRuntimeController,
    isExternalRedirect,
    type ISurveyRuntimeController,
    type TRuntimeLifecycle,
} from '../../runtime/controller';
import { COMMENT_SUFFIX, appFileUrl, sectionText } from '../../runtime/lifecycle';
import type { ISurveyTexts } from '../../styles/section';
import { createRuntimeBridge, type IRuntimeBridge } from './bridge';
import { createHostCalls, type IHostCalls } from './hostCalls';
import { sectionHtml } from './safeHtml';

settings.commentSuffix = COMMENT_SUFFIX;
registerSurveyLocales(setupLocale);

/**
 * Follows the app's light or dark mode with SurveyJS's own default theme in
 * that mode. Its brand colours are left out, so the app's blue (`runtime.css`,
 * the HeroUI look) stays and only surfaces and text change.
 */
function withoutBrand<T extends { cssVariables: Record<string, string> }>(theme: T): T {
    return {
        ...theme,
        cssVariables: Object.fromEntries(Object.entries(theme.cssVariables).filter(([name]) => !name.includes('-brand-'))),
    };
}

const SCHEME_THEMES = { light: withoutBrand(DefaultLight), dark: withoutBrand(DefaultDark) };

function applyColorScheme(model: Model | null, scheme: TColorScheme): void {
    document.documentElement.dataset.colorScheme = scheme;
    model?.applyTheme(SCHEME_THEMES[scheme]);
}

// The plugin's question types, as the web registers them (without the host's
// rich text editor: a rich text question is a plain text box here).
registerRichTextQuestion({ componentCollection: ComponentCollection, richTextEditor: null });
registerVideoQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
registerGpxQuestion({ componentCollection: ComponentCollection, serializer: Serializer });
registerMicrophoneQuestion({ componentCollection: ComponentCollection, serializer: Serializer });

type TSurveyLoaded = Extract<THostToWebviewMessage, { type: 'SURVEY_LOADED' }>;

export function SurveyWebviewApp(): React.ReactElement {
    const [lifecycle, setLifecycle] = useState<TRuntimeLifecycle>('booting');
    const [model, setModel] = useState<Model | null>(null);
    // The survey a light/dark switch restyles; the message handler outlives renders.
    const modelRef = useRef<Model | null>(null);
    modelRef.current = model;
    const [statusText, setStatusText] = useState<string | null>(null);
    const [texts, setTexts] = useState<ISurveyTexts | null>(null);
    const [runtimeConfig, setRuntimeConfig] = useState<IRuntimeConfig | null>(null);

    const bridgeRef = useRef<IRuntimeBridge | null>(null);
    const controllerRef = useRef<ISurveyRuntimeController | null>(null);
    const hostCallsRef = useRef<IHostCalls | null>(null);
    const apiBaseUrlRef = useRef<string | null>(null);
    const surveyKeyRef = useRef<string>('');
    const localeRef = useRef<string | null>(null);
    const colorSchemeRef = useRef<TColorScheme>('light');
    const loadedRef = useRef<TSurveyLoaded | null>(null);
    const textsRef = useRef<ISurveyTexts | null>(null);

    useEffect(() => {
        const bridge = createRuntimeBridge((message) => handleHostMessage(message));
        bridgeRef.current = bridge;
        setLifecycle('loading');
        bridge.post({ source: BRIDGE_SOURCE, type: 'READY', protocolVersion: BRIDGE_PROTOCOL_VERSION });
        return () => {
            controllerRef.current?.dispose();
            bridge.dispose();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Report the content's height to the native host so it can size the WebView.
    // Measured on `#root`: the document is never shorter than the WebView, so
    // its height could only grow and a short step after a long survey would
    // keep the survey's height.
    useEffect(() => {
        const root = document.getElementById('root');
        if (!root) return undefined;
        const report = (): void => {
            const height = Math.ceil(root.getBoundingClientRect().height);
            bridgeRef.current?.post({ source: BRIDGE_SOURCE, type: 'RESIZE', height });
        };
        report();
        const observer = new ResizeObserver(report);
        observer.observe(root);
        return () => observer.disconnect();
    }, [lifecycle, model]);

    function handleHostMessage(message: THostToWebviewMessage): void {
        switch (message.type) {
            case 'INIT':
                textsRef.current = message.texts;
                setTexts(message.texts);
                localeRef.current = message.locale;
                colorSchemeRef.current = message.theme ?? 'light';
                applyColorScheme(null, colorSchemeRef.current);
                apiBaseUrlRef.current = message.apiBaseUrl;
                surveyKeyRef.current = message.surveyKey;
                if (bridgeRef.current) hostCallsRef.current = createHostCalls(bridgeRef.current.post, message.uploadMaxBytes);
                bridgeRef.current?.post({ source: BRIDGE_SOURCE, type: 'LOAD_SURVEY', surveyKey: message.surveyKey });
                return;
            case 'SURVEY_LOADED':
                loadedRef.current = message;
                setRuntimeConfig(message.runtimeConfig);
                if (message.state.lockoutReason) {
                    setLifecycle('locked');
                    return;
                }
                if (message.state.notActive) {
                    setLifecycle('not-active');
                    return;
                }
                if (message.startedElsewhere) {
                    setLifecycle('started-elsewhere');
                    return;
                }
                buildModel(message, message.draft);
                return;
            case 'SET_LOCALE':
                // Kept for a rebuild ("new response"); the controller switches the running survey.
                localeRef.current = message.locale;
                controllerRef.current?.handleHostMessage(message);
                return;
            case 'SET_THEME':
                colorSchemeRef.current = message.theme;
                applyColorScheme(modelRef.current, message.theme);
                return;
            default:
                if (hostCallsRef.current?.handle(message)) return;
                controllerRef.current?.handleHostMessage(message);
                return;
        }
    }

    function buildModel(message: TSurveyLoaded, draft: TSurveyLoaded['draft']): void {
        if (!bridgeRef.current) return;
        controllerRef.current?.dispose();

        const nextModel = new Model(message.definition);
        for (const [key, value] of Object.entries(message.extraParams)) {
            nextModel.setVariable(key, value);
        }
        if (localeRef.current) nextModel.locale = localeRef.current;
        applyColorScheme(nextModel, colorSchemeRef.current);

        let initialResponseId: string | null = null;
        if (draft) {
            nextModel.data = { ...draft.data };
            if (Number.isInteger(draft.pageNo) && draft.pageNo >= 0) {
                nextModel.currentPageNo = draft.pageNo;
            }
            initialResponseId = draft.responseId;
        }

        const controller = createSurveyRuntimeController({
            config: message.runtimeConfig,
            post: bridgeRef.current.post,
            initialResponseId,
            onLifecycle: (next, detail) => {
                setStatusText(detail?.message ?? null);
                setLifecycle(next);
            },
        });
        controllerRef.current = controller;
        wireFiles(nextModel, controller);
        controller.attachModel(nextModel);
        setModel(nextModel);
    }

    /**
     * File answers and the plugin's question types upload through the host,
     * which first saves the answers so far (the server takes files only for a
     * saved response). The answer keeps the file's key, never its content.
     */
    function wireFiles(nextModel: Model, controller: ISurveyRuntimeController): void {
        registerCustomQuestionRuntime(nextModel, {
            surveyKey: surveyKeyRef.current,
            responseIdProvider: () => controller.ensureResponseId(),
            uploadFile: (questionName, file) => {
                const calls = hostCallsRef.current;
                if (!calls) return Promise.reject(new Error(textsRef.current?.appNotReady ?? ''));
                const progress = {
                    responseId: controller.ensureResponseId(),
                    pageNo: nextModel.currentPageNo,
                    data: nextModel.data as Record<string, unknown>,
                    locale: nextModel.locale,
                };
                // `body.message` is where the shared code reads the server's text.
                return calls.upload(progress, questionName, file).catch((error: unknown) => {
                    const message = error instanceof Error && error.message !== '' ? error.message : textsRef.current?.uploadFailed ?? '';
                    throw Object.assign(new Error(message), { body: { message } });
                });
            },
            beforeRecording: askForMicrophone,
            fileUrl: (url) => appFileUrl(apiBaseUrlRef.current, url),
        });
    }

    /** Only the app asks the system; a blocked microphone sends the participant to the app's settings. */
    async function askForMicrophone(): Promise<TRecordingRefusal | null> {
        const calls = hostCallsRef.current;
        if (!calls) return 'appNotReady';
        const state = await calls.permission('microphone');
        switch (state) {
            case 'granted':
                return null;
            case 'blocked':
                calls.openSettings();
                return 'blocked';
            case 'unavailable':
                return 'appTooOld';
            default:
                return 'denied';
        }
    }

    /** A link in a section text goes through the host, like a redirect; the WebView itself never navigates. */
    function followLink(event: React.MouseEvent<HTMLElement>): void {
        const link = (event.target as HTMLElement).closest('a');
        const target = link?.getAttribute('href');
        if (!target) return;
        event.preventDefault();
        bridgeRef.current?.post({ source: BRIDGE_SOURCE, type: 'REQUEST_REDIRECT', target, external: isExternalRedirect(target) });
    }

    /** "New response": a fresh survey, with a new response id and no draft. */
    function startOver(): void {
        const loaded = loadedRef.current;
        if (!loaded) return;
        setStatusText(null);
        buildModel(loaded, null);
    }

    if (lifecycle === 'ready' && model) {
        return <Survey model={model} />;
    }

    return (
        <StatusView
            lifecycle={lifecycle}
            statusText={statusText}
            texts={texts}
            canStartOver={runtimeConfig !== null && !runtimeConfig.oncePerUser && !runtimeConfig.oncePerSchedule}
            onStartOver={startOver}
            onLinkClick={followLink}
        />
    );
}

interface IStatusViewProps {
    lifecycle: TRuntimeLifecycle;
    statusText: string | null;
    texts: ISurveyTexts | null;
    canStartOver: boolean;
    onStartOver: () => void;
    onLinkClick: (event: React.MouseEvent<HTMLElement>) => void;
}

function StatusView({ lifecycle, statusText, texts, canStartOver, onStartOver, onLinkClick }: IStatusViewProps): React.ReactElement | null {
    const text = (value: string | null | undefined): string | null => sectionText(value ?? null);
    switch (lifecycle) {
        case 'booting':
        case 'loading':
            return <Busy label={text(texts?.loading)} hiddenLabel={texts?.loadingLabel ?? ''} />;
        case 'submitting':
            return <Busy label={text(texts?.submitting)} hiddenLabel={texts?.sendingLabel ?? ''} />;
        case 'submitted': {
            const title = text(texts?.successTitle);
            const message = sectionHtml(texts?.success);
            const newResponse = canStartOver ? text(texts?.newResponse) : null;
            if (!title && !message && !newResponse) return null;
            return (
                <div className="tpfwb-survey-status" role="status" aria-live="polite">
                    {(title || message) && (
                        <div className="tpfwb-survey-status--success">
                            {title && <div className="tpfwb-survey-status__title">{title}</div>}
                            {message && <MessageHtml html={message} onLinkClick={onLinkClick} />}
                        </div>
                    )}
                    {newResponse && (
                        <button type="button" className="tpfwb-survey-button" onClick={onStartOver}>
                            {newResponse}
                        </button>
                    )}
                </div>
            );
        }
        case 'submit-failed':
            return (
                <div className="tpfwb-survey-status tpfwb-survey-status--error" role="alert">
                    <div className="tpfwb-survey-status__title">
                        {text(texts?.errorTitle)}
                    </div>
                    <MessageHtml html={sectionHtml(texts?.error) ?? sectionHtml(texts?.submitFailedText) ?? ''} onLinkClick={onLinkClick} />
                </div>
            );
        case 'locked':
            return <Message html={sectionHtml(texts?.done)} onLinkClick={onLinkClick} />;
        case 'started-elsewhere':
            return <Message html={sectionHtml(texts?.startedElsewhere)} onLinkClick={onLinkClick} />;
        case 'not-active':
            return <Message html={sectionHtml(texts?.notActive)} onLinkClick={onLinkClick} />;
        case 'timed-out':
            return <Message html={sectionHtml(texts?.timeout)} onLinkClick={onLinkClick} />;
        case 'session-expired':
            return <PlainMessage text={texts?.sessionExpiredReopen ?? ''} />;
        case 'error':
            return <PlainMessage text={statusText ?? texts?.notDisplayed ?? ''} />;
        default:
            return null;
    }
}

/**
 * Sanitized section HTML (`sectionHtml`). Its links go through the host: the
 * click is caught here, on the way up from the link, so a link opened from the
 * keyboard (Enter fires a click) goes the same way.
 */
function MessageHtml({ html, onLinkClick }: { html: string; onLinkClick: (event: React.MouseEvent<HTMLElement>) => void }): React.ReactElement {
    return <div onClick={onLinkClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A step's message instead of the survey; nothing when the section leaves its text empty. */
function Message({ html, onLinkClick }: { html: string | null; onLinkClick: (event: React.MouseEvent<HTMLElement>) => void }): React.ReactElement | null {
    if (html === null) return null;
    return (
        <div className="tpfwb-survey-status" role="status" aria-live="polite">
            <MessageHtml html={html} onLinkClick={onLinkClick} />
        </div>
    );
}

/** One of the runtime's own messages (not a section text). */
function PlainMessage({ text }: { text: string }): React.ReactElement {
    return (
        <div className="tpfwb-survey-status" role="status" aria-live="polite">
            {text}
        </div>
    );
}

/** The spinner, with the section's text under it when there is one. */
function Busy({ label, hiddenLabel }: { label: string | null; hiddenLabel: string }): React.ReactElement {
    return (
        <div className="tpfwb-survey-status" role="status" aria-live="polite" aria-busy="true">
            <span className="tpfwb-survey-spinner" aria-hidden="true" />
            {label ? <div>{label}</div> : <span className="tpfwb-visually-hidden">{hiddenLabel}</span>}
        </div>
    );
}
