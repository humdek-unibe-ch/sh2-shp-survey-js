/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * Public SurveyJS runtime, rewritten for parity with the legacy
 * `sh-shp-survey_js` plugin.
 *
 * Responsibilities:
 *   - fetch `/published/{key}` for the page and section it is drawn on
 *     (definition with the section's variables filled in, the section's
 *     settings as `runtimeConfig`, lockout and window state). Every call
 *     names page and section; the server reads the settings and enforces
 *     the limits, the client sends none (rule 7.7),
 *   - render one of the "lifecycle" UI states (loading, locked,
 *     edit-blocked, ready, submitting, done, timed-out, error),
 *   - hydrate from server-side draft / localStorage on mount when
 *     `restartOnRefresh` is false,
 *   - persist per-page progress to localStorage + `PUT /progress`
 *     every `autoSaveIntervalSeconds` seconds and on page change,
 *   - enforce client-side `timeoutMinutes` countdown,
 *   - copy URL params to `survey.setVariable('extra_param_<key>', v)`,
 *   - register a Save-as-PDF nav button when the feature flag +
 *     SurveyJS commercial license are configured,
 *   - send which response a submit is (responseId, edit mode, progress),
 *   - wire the file question pipeline (upload / download / clear)
 *     through the plugin's secure file endpoints,
 *   - render "already submitted" / "not yet active" Markdown labels
 *     from the section's style fields.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Box,
    Button,
    Group,
    Loader,
    Stack,
    Text,
} from '@mantine/core';

import {
    type IDraftPayload,
    type IPublishedSurvey,
    type ISurveySectionRef,
    REASON_STARTED_ELSEWHERE,
    RUNTIME_LICENSE_HEADER,
    deleteDraft,
    fetchDraft,
    fetchEditableResponse,
    fetchPublishedSurvey,
    saveDraft,
    submitSurveyAnswers,
    uploadSurveyFile,
} from '../api/surveys';
import {
    captureSurveyMeta,
    type ISurveyMeta,
} from './surveyMeta';
import { LocalDraftStore } from './localDraftStore';
import { CountdownTimer, type ITimerHandle } from './countdownTimer';
import { stateMessageHtml } from './stateMessage';
import { renderGpxMap } from '../custom-questions/gpxMap';
import { registerCustomQuestionRuntime } from '../custom-questions/runtimeBridge';
import { registerCustomQuestions } from '../custom-questions/register';
import { getPluginApi } from './pluginApi';
import { getWebHostServices } from '@tpfwb/shared/plugin-sdk';

import { applyMantineSurveyDefaults } from '../theme/surveyDefaults';
import { surveyLocaleOf } from './surveyLocale';
import { customQuestionOptions } from '../custom-questions/customQuestionFlags';

type TPluginStyleSection = {
    id: number;
    fields?: Record<string, unknown>;
    style_name?: string;
    [key: string]: unknown;
};

/** The page the section is drawn on (`IPluginStyleProps.page` of the plugin SDK). */
interface ISurveyHostPage {
    id: number | null;
    languageId: number | null;
    /** The language the page is shown in (`de-CH`); a host before plugin API 0.3.0 leaves it out. */
    locale?: string | null;
    preview: boolean;
    routeParams: Record<string, string>;
}

export interface ISurveyJsStyleProps {
    style?: TPluginStyleSection;
    section?: TPluginStyleSection;
    values?: Record<string, unknown>;
    styleProps?: Record<string, string>;
    cssClass?: string;
    page?: ISurveyHostPage;
    /** The popup the page is shown in (`IPluginStyleProps.pageModal`). */
    pageModal?: { inModal: boolean; closeModal: () => void };
}

interface ISurveyRuntimeBridge {
    Survey: React.ComponentType<{ model: unknown }>;
    Model: new (definition: unknown) => import('survey-core').ISurveyModel;
    setLicenseKey: (key: string) => void;
    Serializer: {
        addProperty: (className: string, descriptor: Record<string, unknown>) => void;
        getProperty: (className: string, name: string) => unknown;
        findProperty: (className: string, name: string) => { defaultValue: unknown } | null;
    };
}

type LifecycleState =
    | { kind: 'loading' }
    | { kind: 'error'; message: string }
    | { kind: 'not-active' }
    | { kind: 'login-required' }
    | { kind: 'locked'; reason?: string }
    | { kind: 'started-elsewhere' }
    | { kind: 'ready' }
    | { kind: 'submitting' }
    | { kind: 'submitted' }
    | { kind: 'submit-failed' }
    | { kind: 'timed-out' };

/** The section's texts for each step; an empty field shows nothing (the error texts have a default). */
interface ISurveyTexts {
    loading: string | null;
    loginRequired: string | null;
    notActive: string | null;
    done: string | null;
    timeout: string | null;
    submitting: string | null;
    successTitle: string | null;
    success: string | null;
    errorTitle: string | null;
    error: string | null;
    newResponse: string | null;
    loadError: string | null;
    startedElsewhere: string | null;
}

async function loadRuntime(): Promise<ISurveyRuntimeBridge> {
    const [core, ui, locales] = await Promise.all([
        import('survey-core'),
        import('survey-react-ui'),
        import('./surveyLocales'),
    ]);
    locales.registerSurveyLocales(core.setupLocale);
    return {
        Survey: ui.Survey as unknown as React.ComponentType<{ model: unknown }>,
        Model: core.Model as unknown as new (definition: unknown) => import('survey-core').ISurveyModel,
        setLicenseKey: core.setLicenseKey as (key: string) => void,
        Serializer: core.Serializer,
    };
}

export function SurveyRuntime({
    style,
    section,
    styleProps,
    cssClass,
    page,
    pageModal,
}: ISurveyJsStyleProps): React.ReactElement | null {
    const runtimeSection = section ?? style;
    // The survey's id; `survey_js` / `survey-js` (holding the key) in pages published before 0.4.0. The server takes either.
    const surveyIdentifier = useMemo(
        () => extractFieldString(runtimeSection, 'survey_id')
            ?? extractFieldString(runtimeSection, 'survey_js')
            ?? extractFieldString(runtimeSection, 'survey-js'),
        [runtimeSection],
    );
    const texts = useMemo<ISurveyTexts>(() => {
        const text = (key: string): string | null => extractFieldString(runtimeSection, key);
        return {
            loading: text('label_loading'),
            loginRequired: text('label_login_required'),
            notActive: text('label_survey_not_active'),
            done: text('label_survey_done'),
            timeout: text('label_survey_timeout'),
            submitting: text('label_submitting'),
            successTitle: text('alert_success_title'),
            success: text('alert_success'),
            errorTitle: text('alert_error_title'),
            error: text('alert_error'),
            newResponse: text('btn_new_response_label'),
            loadError: text('label_load_error'),
            startedElsewhere: text('label_started_elsewhere'),
        };
    }, [runtimeSection]);
    const sectionId = runtimeSection?.id;
    const pageId = page?.id ?? null;
    const languageId = page?.languageId ?? null;
    const surveyLocale = surveyLocaleOf(page?.locale);
    const preview = page?.preview ?? false;
    const routeParams = page?.routeParams;
    const sectionRef = useMemo<ISurveySectionRef | null>(
        () => (pageId !== null && sectionId !== undefined
            ? { pageId, sectionId, languageId, preview, routeParams: routeParams ?? {} }
            : null),
        [pageId, sectionId, languageId, preview, routeParams],
    );

    const [bridge, setBridge] = useState<ISurveyRuntimeBridge | null>(null);
    const [published, setPublished] = useState<IPublishedSurvey | null>(null);
    const [lifecycle, setLifecycle] = useState<LifecycleState>({ kind: 'loading' });
    const [model, setModel] = useState<import('survey-core').ISurveyModel | null>(null);
    // Bumped by "new response" to build a fresh survey (timers, response id, hydration).
    const [runKey, setRunKey] = useState(0);

    const draftStoreRef = useRef<LocalDraftStore | null>(null);
    const metaRef = useRef<ISurveyMeta | null>(null);
    const responseIdRef = useRef<string | null>(null);
    const timerRef = useRef<ITimerHandle | null>(null);
    const submittingRef = useRef(false);
    const editModeResponseIdRef = useRef<string | null>(null);
    // Read at submit time, so a new popup object does not rebuild the survey.
    const pageModalRef = useRef(pageModal);
    pageModalRef.current = pageModal;

    // Step 1: load the SurveyJS runtime bundle (lazy) and register
    // the plugin's custom question types in the same module.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const b = await loadRuntime();
                if (cancelled) return;
                ensureRuntimeProperties(b);
                await registerCustomQuestions(customQuestionOptions(getPluginApi()));
                if (cancelled) return;
                setBridge(b);
            } catch (err) {
                if (!cancelled) {
                    setLifecycle({
                        kind: 'error',
                        message: runtimeText('runtime.load_failed', 'SurveyJS runtime failed to load: {{detail}}', { detail: (err as Error).message }),
                    });
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    // Step 2: fetch the published definition + runtimeConfig.
    useEffect(() => {
        if (!surveyIdentifier || !sectionRef) return;
        let cancelled = false;
        fetchPublishedSurvey(surveyIdentifier, sectionRef)
            .then((data) => {
                if (cancelled) return;
                if (data.runtimeConfig.autoSessionKey) {
                    ensureSessionKeyInUrl();
                }
                setPublished(data);
                draftStoreRef.current = new LocalDraftStore(`tpfwb-pl-survey_js:${data.surveyId}`, data.state.viewer);

                const editModeResponseId = readQueryParam('record_id') ?? readQueryParam('responseId');
                editModeResponseIdRef.current = editModeResponseId;

                if (data.state.lockoutReason && !editModeResponseId) {
                    setLifecycle({
                        kind: 'locked',
                        reason: data.state.lockoutReason.reason,
                    });
                    return;
                }
                if (data.state.notActive) {
                    setLifecycle({
                        kind: 'not-active',
                    });
                    return;
                }
                setLifecycle({ kind: 'ready' });
            })
            .catch((err: Error & { reason?: string }) => {
                if (cancelled) return;
                if (err.reason === 'authentication_required') {
                    setLifecycle({ kind: 'login-required' });
                    return;
                }
                setLifecycle({
                    kind: 'error',
                    message: runtimeText('runtime.not_available', 'Survey not available: {{detail}}', { detail: err.message }),
                });
            });
        return () => {
            cancelled = true;
        };
    }, [surveyIdentifier, sectionRef]);

    // Step 3: build the SurveyJS model once both bridge and definition arrived.
    useEffect(() => {
        if (!bridge || !published || !sectionRef || lifecycle.kind !== 'ready') return;
        const config = published.runtimeConfig;
        const section: ISurveySectionRef = sectionRef;
        let disposed = false;

        const nextModel = new bridge.Model(published.definition);
        // The survey speaks the page's language: its translations and SurveyJS's own buttons.
        if (surveyLocale) nextModel.locale = surveyLocale;
        // The look comes from `theme/mantine-adapter.css`; no theme is
        // applied here. The prefix keeps HTML ids unique when a page
        // shows more than one survey.
        nextModel.elementIdPrefix = `surveyjs-${sectionId ?? published.surveyId}-`;

        for (const [key, value] of Object.entries(published.extraParams)) {
            nextModel.setVariable(key, value);
        }

        registerCustomQuestionRuntime(nextModel, {
            surveyKey: published.surveyId,
            responseIdProvider: () => responseIdRef.current ?? '',
            uploadFile: async (questionName, file) => {
                const responseId = ensureResponseId();
                // The server takes files only for a response saved at least once.
                await persistProgress(nextModel, 'updated');
                return uploadSurveyFile(published.surveyId, sectionRef, {
                    responseId,
                    questionName,
                    file,
                });
            },
            renderGpxMap,
        });

        if (config.savePdf) {
            const licenseKey = readRuntimeLicenseKey();
            if (licenseKey) {
                bridge.setLicenseKey(licenseKey);
            }
            registerSavePdfButton(nextModel, bridge);
        }

        // Step 4: hydrate (server draft / local cache / edit-mode response).
        void hydrateModel(nextModel, {
            published,
            sectionRef,
            draftStore: draftStoreRef.current,
            editModeResponseId: editModeResponseIdRef.current,
            assignResponseId(value) {
                responseIdRef.current = value;
            },
            editUnavailable() {
                // The link's response could not be opened: this is a new answer, not an edit.
                editModeResponseIdRef.current = null;
            },
            captureMeta(value) {
                metaRef.current = value;
            },
            startedElsewhere,
        });

        // Step 5: autosave + page change persistence.
        const autosaveIntervalMs = published.runtimeConfig.autoSaveIntervalSeconds * 1000;
        let autosaveTimer: ReturnType<typeof setInterval> | null = null;
        if (autosaveIntervalMs > 0) {
            autosaveTimer = setInterval(() => {
                void persistProgress(nextModel, 'updated');
            }, autosaveIntervalMs);
        }
        nextModel.onCurrentPageChanged.add(() => {
            void persistProgress(nextModel, 'updated');
        });
        nextModel.onValueChanged.add(() => {
            // local cache only — server-side save is the autosave interval.
            const responseId = ensureResponseId();
            const meta = metaRef.current;
            draftStoreRef.current?.save({
                responseId,
                pageNo: nextModel.currentPageNo,
                data: nextModel.data,
                meta,
            });
        });

        // Step 6: timeout enforcement.
        if (published.runtimeConfig.timeoutMinutes > 0) {
            timerRef.current = new CountdownTimer({
                durationMs: published.runtimeConfig.timeoutMinutes * 60 * 1000,
                onExpire: () => {
                    if (disposed || submittingRef.current) return;
                    setLifecycle({
                        kind: 'timed-out',
                    });
                    if (draftStoreRef.current && responseIdRef.current) {
                        draftStoreRef.current.clear(responseIdRef.current);
                    }
                    void deleteDraft(published.surveyId, sectionRef, responseIdRef.current ?? undefined).catch(() => {});
                },
            });
            timerRef.current.start();
        }

        // Step 7: completion.
        nextModel.onComplete.add((sender) => {
            submittingRef.current = true;
            setLifecycle({ kind: 'submitting' });
            void submitSurveyAnswers(published.surveyId, sectionRef, sender.data, {
                responseId: responseIdRef.current ?? undefined,
                editMode: editModeResponseIdRef.current !== null,
                progress: { pageNo: sender.currentPageNo, meta: metaRef.current, locale: sender.locale },
            }, getWebHostServices()?.pagePrompt?.() ?? null)
                .then((result) => {
                    if (disposed) return;
                    submittingRef.current = false;
                    // Answered: no more autosaves, and the time limit no longer applies.
                    if (autosaveTimer) clearInterval(autosaveTimer);
                    autosaveTimer = null;
                    timerRef.current?.cancel();
                    timerRef.current = null;
                    responseIdRef.current = result.responseId;
                    if (draftStoreRef.current) {
                        draftStoreRef.current.clearAll();
                    }
                    // Right after a submit the success message shows; the "done" label is for coming back.
                    setLifecycle({ kind: 'submitted' });
                    const popup = pageModalRef.current;
                    if (config.closeModalOnSave && popup?.inModal) {
                        popup.closeModal();
                    } else if (config.redirectAtEnd && typeof window !== 'undefined') {
                        window.location.assign(config.redirectAtEnd);
                    }
                })
                .catch((err) => {
                    submittingRef.current = false;
                    if (disposed) return;
                    const reason = (err as { reason?: string }).reason ?? '';
                    if (reason === REASON_STARTED_ELSEWHERE) {
                        startedElsewhere();
                        return;
                    }
                    if (reason === 'not_active') {
                        setLifecycle({ kind: 'not-active' });
                        return;
                    }
                    if (reason === 'already_submitted_once' || reason === 'already_submitted_in_window') {
                        setLifecycle({
                            kind: 'locked',
                            reason,
                        });
                        return;
                    }
                    console.error('SurveyJS submission failed', err);
                    setLifecycle({ kind: 'submit-failed' });
                });
        });

        setModel(nextModel);

        return () => {
            disposed = true;
            if (autosaveTimer) clearInterval(autosaveTimer);
            timerRef.current?.cancel();
            timerRef.current = null;
        };

        /** The link's response is someone else's: nothing more is saved from here. */
        function startedElsewhere(): void {
            if (disposed) return;
            if (autosaveTimer) clearInterval(autosaveTimer);
            autosaveTimer = null;
            timerRef.current?.cancel();
            timerRef.current = null;
            setLifecycle({ kind: 'started-elsewhere' });
        }

        function ensureResponseId(): string {
            if (responseIdRef.current === null) {
                responseIdRef.current = `R_${cryptoRandomHex(8)}`;
            }
            return responseIdRef.current;
        }

        async function persistProgress(survey: import('survey-core').ISurveyModel, triggerType: string): Promise<void> {
            if (!published) return;
            const responseId = ensureResponseId();
            const meta = metaRef.current;
            const localPayload = {
                responseId,
                pageNo: survey.currentPageNo,
                data: survey.data,
                meta,
            };
            draftStoreRef.current?.save(localPayload);
            try {
                await saveDraft(published.surveyId, section, {
                    responseId,
                    pageNo: survey.currentPageNo,
                    payload: {
                        data: survey.data,
                        meta,
                        triggerType,
                        locale: survey.locale,
                    },
                });
            } catch (err) {
                if ((err as { reason?: string }).reason === REASON_STARTED_ELSEWHERE) {
                    startedElsewhere();
                    return;
                }
                // Network failures are non-fatal: localStorage already
                // holds the answer; the next autosave will retry.
            }
        }
    }, [bridge, published, sectionId, sectionRef, runKey, surveyLocale]);

    const startOver = useCallback(() => {
        if (!published) return;
        if (draftStoreRef.current && responseIdRef.current) {
            draftStoreRef.current.clear(responseIdRef.current);
        }
        responseIdRef.current = null;
        editModeResponseIdRef.current = null;
        metaRef.current = captureSurveyMeta();
        setModel(null);
        setLifecycle({ kind: 'ready' });
        setRunKey((key) => key + 1);
    }, [published]);

    if (!surveyIdentifier) {
        return (
            <StateFrame>
                <Alert color="yellow" title={runtimeText('runtime.config_error_title', 'Configuration error')}>
                    {runtimeText('runtime.survey_missing', 'The SurveyJS style is missing a selected survey on this section.')}
                </Alert>
            </StateFrame>
        );
    }

    if (lifecycle.kind === 'error') {
        return <SurveyUnavailable loadError={texts.loadError} message={lifecycle.message} />;
    }

    // These lifecycle states intentionally render before the generic
    // loading guard because they do not build a SurveyJS model at all.
    if (lifecycle.kind === 'not-active') {
        return renderInfoBlock(texts.notActive, 'gray');
    }

    if (lifecycle.kind === 'login-required') {
        return renderInfoBlock(texts.loginRequired, 'blue');
    }

    if (lifecycle.kind === 'locked') {
        return renderInfoBlock(texts.done, 'blue');
    }

    if (lifecycle.kind === 'started-elsewhere') {
        return renderInfoBlock(
            stateMessageHtml(texts.startedElsewhere) !== null ? texts.startedElsewhere : runtimeText('runtime.started_elsewhere', STARTED_ELSEWHERE_TEXT),
            'orange',
        );
    }

    if (lifecycle.kind === 'timed-out') {
        return renderInfoBlock(texts.timeout, 'orange');
    }

    if (lifecycle.kind === 'submit-failed') {
        return (
            <StateFrame>
                <Alert color="red" role="alert" title={texts.errorTitle ?? runtimeText('runtime.submit_failed_title', 'Your answers could not be sent')}>
                    <MessageHtml
                        html={stateMessageHtml(texts.error)
                            ?? runtimeText('runtime.submit_failed_text', 'Please try again later. Your answers so far are kept on this device.')}
                    />
                </Alert>
            </StateFrame>
        );
    }

    if (lifecycle.kind === 'loading' || !bridge || !published || !model) {
        return renderBusy(texts.loading);
    }

    if (lifecycle.kind === 'submitting') {
        return renderBusy(texts.submitting);
    }

    if (lifecycle.kind === 'submitted') {
        const message = stateMessageHtml(texts.success);
        const config = published.runtimeConfig;
        // Once per user or schedule: the server would refuse a new response.
        const newResponse = config.oncePerUser || config.oncePerSchedule ? null : texts.newResponse;
        if (!texts.successTitle && !message && !newResponse) {
            return null;
        }
        return (
            <StateFrame>
                <Stack>
                    {(texts.successTitle || message) && (
                        <Alert color="green" role="status" title={texts.successTitle ?? undefined}>
                            {message && <MessageHtml html={message} />}
                        </Alert>
                    )}
                    {newResponse && (
                        <Group>
                            <Button variant="default" onClick={startOver}>
                                {newResponse}
                            </Button>
                        </Group>
                    )}
                </Stack>
            </StateFrame>
        );
    }

    const Survey = bridge.Survey;
    return (
        <Box
            className={['surveyjs-runtime-host', cssClass].filter(Boolean).join(' ')}
            {...styleProps}
        >
            <Survey model={model} />
        </Box>
    );
}

/**
 * Spacing around a message shown instead of the survey (loading, done,
 * closed, error). The width comes from the page tree, as for the survey.
 */
function StateFrame({ children }: { children: React.ReactNode }): React.ReactElement {
    return <Box py="md">{children}</Box>;
}

/** CMS or user HTML, drawn only through the host sanitizer (SDK rule); without the host nothing is drawn. */
export function MessageHtml({ html }: { html: string }): React.ReactElement {
    const sanitize = getPluginApi()?.sanitizeHtml;
    return <Box dangerouslySetInnerHTML={{ __html: sanitize ? sanitize(html, 'inline') : '' }} />;
}

/** The load error: the section's title, else the plugin's text; the reason below it. */
export function SurveyUnavailable({ loadError, message }: { loadError: string | null; message: string }): React.ReactElement {
    const title = stateMessageHtml(loadError);
    return (
        <StateFrame>
            <Alert color="red" role="alert" title={title ? <MessageHtml html={title} /> : runtimeText('runtime.unavailable', 'Survey unavailable')}>
                {message}
            </Alert>
        </StateFrame>
    );
}

/**
 * The plugin's text `key` (manifest `texts`) in the visitor's language from the
 * host; `english` (its shipped default) when there is no host or the host does
 * not know the text yet (it answers with the key).
 */
export function runtimeText(key: string, english: string, params?: Readonly<Record<string, string | number>>): string {
    const api = getPluginApi();
    const value = typeof api?.text === 'function' ? api.text(key, params) : '';
    if (value !== '' && value !== key) {
        return value;
    }
    return params === undefined
        ? english
        : english.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** A step's message instead of the survey; nothing when the section leaves its text empty. */
function renderInfoBlock(label: string | null, color: string): React.ReactElement | null {
    const html = stateMessageHtml(label);
    if (html === null) {
        return null;
    }
    return (
        <StateFrame>
            <Alert color={color} role="status">
                <MessageHtml html={html} />
            </Alert>
        </StateFrame>
    );
}

/** The spinner, with the section's text next to it when there is one. */
function renderBusy(label: string | null): React.ReactElement {
    return (
        <StateFrame>
            <Stack align="center" gap="xs" role="status" aria-busy="true">
                <Loader size="md" aria-label={label ?? runtimeText('runtime.loading', 'Loading')} />
                {label && <Text>{label}</Text>}
            </Stack>
        </StateFrame>
    );
}


/** Shown when the section leaves `label_started_elsewhere` empty: the participant must know why there is no survey. */
const STARTED_ELSEWHERE_TEXT = 'This survey was already started on another device or by someone else. To continue, open it where it was started.';

interface IHydrateArgs {
    published: IPublishedSurvey;
    sectionRef: ISurveySectionRef;
    draftStore: LocalDraftStore | null;
    editModeResponseId: string | null;
    assignResponseId: (value: string) => void;
    /** The edit link's response could not be opened; the survey starts as a new answer. */
    editUnavailable: () => void;
    captureMeta: (value: ISurveyMeta) => void;
    /** The link's response was started on another device or by someone else. */
    startedElsewhere: () => void;
}

async function hydrateModel(model: import('survey-core').ISurveyModel, args: IHydrateArgs): Promise<void> {
    const { published, sectionRef, draftStore, editModeResponseId, assignResponseId, editUnavailable, captureMeta, startedElsewhere } = args;
    captureMeta(captureSurveyMeta());

    if (editModeResponseId) {
        const editable = await fetchEditableResponse(published.surveyId, sectionRef, editModeResponseId).catch(() => null);
        if (editable) {
            assignResponseId(editable.responseId);
            model.data = { ...editable.answers };
            return;
        }
        editUnavailable();
    }

    if (published.runtimeConfig.restartOnRefresh) {
        const fresh = `R_${cryptoRandomHex(8)}`;
        assignResponseId(fresh);
        return;
    }

    // server-side draft has priority over local cache for cross-device resume.
    let restored: { responseId: string; pageNo: number; data: Record<string, unknown> } | null = null;
    try {
        const draft: IDraftPayload | null = await fetchDraft(
            published.surveyId,
            sectionRef,
            published.state.draft?.responseId,
        );
        if (draft) {
            restored = {
                responseId: draft.responseId,
                pageNo: draft.pageNo,
                data: extractDraftData(draft.payload),
            };
        }
    } catch (err) {
        if ((err as { reason?: string }).reason === REASON_STARTED_ELSEWHERE) {
            startedElsewhere();
            return;
        }
        // ignore — we still attempt the local cache below.
    }

    // With keyed rows the response is the one the link names, never this
    // browser's latest: on a shared device that could be someone else's.
    if (!restored && !published.state.completedResponseId && !published.runtimeConfig.keyedRows && draftStore !== null) {
        const local = draftStore.loadLatest();
        if (local) {
            restored = { responseId: local.responseId, pageNo: local.pageNo, data: local.data };
        }
    }

    if (restored) {
        assignResponseId(restored.responseId);
        model.data = { ...restored.data };
        if (Number.isInteger(restored.pageNo) && restored.pageNo >= 0) {
            model.currentPageNo = restored.pageNo;
        }
    } else {
        assignResponseId(`R_${cryptoRandomHex(8)}`);
    }
}

function extractDraftData(payload: Record<string, unknown>): Record<string, unknown> {
    const data = payload.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        return data as Record<string, unknown>;
    }
    return {};
}

function readRuntimeLicenseKey(): string {
    if (typeof window === 'undefined') return '';
    return (window as Window & { __SURVEYJS_LICENSE_KEY?: string }).__SURVEYJS_LICENSE_KEY ?? '';
}

/**
 * `auto_session_key`: a guest on a shared invite link gets a private `sid` in
 * the link on first open, so guests on the same link never resume each other.
 * It only names the response; the claim token opens it (`api/claims.ts`). A
 * link that already has one keeps it.
 */
function ensureSessionKeyInUrl(): void {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('sid')) return;
    url.searchParams.set('sid', cryptoRandomHex(16));
    window.history.replaceState(window.history.state, '', url.toString());
}

function readQueryParam(name: string): string | null {
    if (typeof window === 'undefined') return null;
    const value = new URL(window.location.href).searchParams.get(name);
    return value !== null && value !== '' ? value : null;
}

function cryptoRandomHex(byteLength: number): string {
    const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function ensureRuntimeProperties(bridge: ISurveyRuntimeBridge): void {
    applyMantineSurveyDefaults(bridge.Serializer);
    if (bridge.Serializer.getProperty('page', 'resetOnBack')) return;
    bridge.Serializer.addProperty('page', {
        name: 'resetOnBack:boolean',
        default: false,
        category: 'general',
    });
}

function registerSavePdfButton(
    model: import('survey-core').ISurveyModel,
    bridge: Pick<ISurveyRuntimeBridge, 'setLicenseKey'>,
): void {
    if (typeof window === 'undefined') return;
    // We always wire the button: if the SurveyJS commercial PDF
    // package isn't installed, `exportSurveyAsPdf` falls back to the
    // browser print dialog, which lets the user "Save as PDF" too.
    model.addNavigationItem({
        id: 'tpfwb-save-pdf',
        title: runtimeText('runtime.save_pdf', 'Save as PDF'),
        action: () => {
            void exportSurveyAsPdf(model, bridge, readRuntimeLicenseKey());
        },
    });
}

async function exportSurveyAsPdf(
    model: import('survey-core').ISurveyModel,
    bridge: Pick<ISurveyRuntimeBridge, 'setLicenseKey'>,
    licenseKey: string,
): Promise<void> {
    try {
        if (licenseKey) {
            bridge.setLicenseKey(licenseKey);
        }
        // `survey-pdf` is an optional commercial dependency. We
        // dynamically import it so non-PDF deployments don't pay
        // for the bundle. When it isn't installed we fall back to
        // the browser's built-in print dialog, which still lets the
        // user save a PDF copy via "Save as PDF" in the print
        // destination picker — keeping the button useful for every
        // operator instead of throwing.
        const mod = (await import('survey-pdf')) as unknown as {
            SurveyPDF: new (definition: unknown, options: unknown) => {
                data: Record<string, unknown>;
                save: (filename: string) => void;
            };
        };
        const survey = model as unknown as { jsonObj?: unknown; toJSON?: () => unknown };
        const definition = survey.jsonObj ?? survey.toJSON?.();
        const pdf = new mod.SurveyPDF(definition, undefined);
        pdf.data = (model as { data: Record<string, unknown> }).data;
        pdf.save(`survey-${Date.now()}.pdf`);
    } catch {
        if (typeof window !== 'undefined' && typeof window.print === 'function') {
            window.print();
        }
    }
}

function extractFieldString(section: TPluginStyleSection | undefined, key: string): string | null {
    const value = section?.fields?.[key] ?? section?.[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (
        value &&
        typeof value === 'object' &&
        'content' in (value as Record<string, unknown>) &&
        (typeof (value as { content?: unknown }).content === 'string' ||
            typeof (value as { content?: unknown }).content === 'number')
    ) {
        const content = (value as { content: string | number }).content;
        return String(content).trim() || null;
    }
    return null;
}

/** Style entry name used by `definePlugin({ styles })`. */
export const SurveyJsStyle = SurveyRuntime;

// Re-export the runtime license header constant so an integration test
// can assert the runtime forwards the host's license key as expected.
export { RUNTIME_LICENSE_HEADER };
