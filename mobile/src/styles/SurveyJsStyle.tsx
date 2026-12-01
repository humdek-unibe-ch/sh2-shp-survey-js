/*
SPDX-FileCopyrightText: 2026 Humdek, University of Bern
SPDX-License-Identifier: MPL-2.0
*/
/**
 * `surveyjs` mobile style — native host shell.
 *
 * Hosts the OFFICIAL SurveyJS web runtime (`survey-core` + `survey-react-ui`)
 * inside an isolated, self-contained WebView (react-native-webview on native,
 * an iframe on the Expo web export) and drives it with the typed postMessage
 * bridge. This shell:
 *   - owns ALL authenticated backend access via `@selfhelp/shared`
 *     `MobileHostServices` (token + 401-refresh + session-expiry live in the
 *     host; the WebView never sees the token);
 *   - answers the runtime's intents (`LOAD_SURVEY` / `SAVE_PROGRESS` /
 *     `DISCARD_PROGRESS` / `SUBMIT_SURVEY` / `UPLOAD_FILE`) by calling
 *     `/published`, `/progress`, `/submit`, `/files` and
 *     returning the result (`SURVEY_LOADED` / `PROGRESS_SAVED` /
 *     `SUBMIT_RESULT` / `UPLOAD_RESULT` / `SESSION_EXPIRED`);
 *   - asks the app for the microphone or camera (`REQUEST_PERMISSION`,
 *     `OPEN_APP_SETTINGS`) and keeps the guest key on the device, through the
 *     optional host services of renderer 0.4.0 (C27 to C29), feature-detected;
 *   - sizes the WebView from `RESIZE`, handles `REQUEST_REDIRECT`, and renders
 *     the loading / error / retry / session-expired chrome around it.
 *
 * The survey UI (questions, validation, completion) is owned entirely by
 * SurveyJS inside the WebView. This shell only renders the outer chrome.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';

import { getMobileHostServices } from '@selfhelp/shared/plugin-sdk';
import type { IMobileHostServices } from '@selfhelp/shared/plugin-sdk';

import {
    SurveyHostError,
    type ISurveySectionRef,
    discardProgress,
    fetchDraft,
    loadPublishedSurvey,
    restoreGuestKey,
    saveProgress,
    submitSurvey,
    uploadSurveyFile,
} from '../api/surveys';
import {
    BRIDGE_SOURCE,
    isWebviewToHostMessage,
    type TBridgePermissionState,
    type TColorScheme,
    type THostToWebviewMessage,
    type TWebviewToHostMessage,
} from '../bridge/messages';
import { runtimeHtmlFor } from '../webview/htmlAsset';
import type { IWebViewTransportProps } from './transport/contract';
import { sectionText } from '../runtime/lifecycle';
import { surveyLocaleOf } from '../../../frontend/src/runtime/surveyLocale';
import {
    buildTextsFromSection,
    extractSurveyId,
    type ISectionLike,
    type ISurveyTexts,
} from './section';

/** The typed page the host passes (`IPluginStylePage` of plugin API 0.3); an older app passes only `values`. */
interface ISurveyHostPage {
    id: number | null;
    locale?: string | null;
    colorScheme?: TColorScheme;
}

/**
 * The parts of the app's UI adapters (`host.ui`, C35) the native frame uses.
 * The published `@selfhelp/shared` this package compiles against predates the
 * member, so it is typed here; an app without it passes nothing.
 */
export interface ISurveyHostUi {
    MobileCard: React.ComponentType<{ children?: React.ReactNode; className?: string }>;
    MobileText: React.ComponentType<{
        children?: React.ReactNode;
        emphasis?: 'title' | 'body' | 'muted';
        className?: string;
    }>;
    MobileButton: React.ComponentType<{
        label?: string;
        onPress?: () => void;
        variant?: 'primary' | 'secondary';
        size?: 'sm' | 'md' | 'lg';
        accessibilityLabel?: string;
    }>;
}

/**
 * The host's UI adapters when it hands the three the frame needs, else null so
 * the frame keeps its plain React Native rendering (an older app). Exported for
 * the tests.
 */
export function hostUi(host: IMobileHostServices | null): ISurveyHostUi | null {
    const ui = (host as { ui?: Partial<ISurveyHostUi> } | null)?.ui;
    return ui?.MobileCard && ui.MobileText && ui.MobileButton ? (ui as ISurveyHostUi) : null;
}

export interface ISurveyJsStyleProps {
    section: ISectionLike;
    values?: Record<string, unknown>;
    page?: ISurveyHostPage;
}

type TShellState =
    | { kind: 'running' }
    | { kind: 'login-required' }
    | { kind: 'session-expired' }
    | { kind: 'error'; message: string };

/**
 * URLs the WebView itself may load — everything else is blocked. This is the
 * navigation guard wired into the native transport's
 * `onShouldStartLoadWithRequest`, so it is the enforcement point for "no
 * arbitrary navigation / block unknown external URLs". Only the self-contained
 * runtime document load is allowed (`source={{ html }}` resolves to
 * `about:blank` on native, `about:srcdoc` in the web-export iframe; `data:` is
 * permitted for inline assets the runtime may reference). Real redirects never
 * happen via WebView navigation — the runtime emits `REQUEST_REDIRECT` and the
 * native host performs the navigation. Exported for the WebView security tests.
 */
export function isAllowedWebViewUrl(url: string): boolean {
    return url === '' || url === 'about:blank' || url.startsWith('data:') || url.startsWith('about:srcdoc');
}

/** How a survey's in-content redirect (`REQUEST_REDIRECT`) is performed. */
export type TRedirectAction =
    | { kind: 'host'; target: string; external: boolean }
    | { kind: 'external'; target: string }
    | { kind: 'web-assign'; target: string }
    | { kind: 'unsupported'; target: string };

/**
 * Decide how to honour a survey redirect. Pure + exported so the routing is
 * unit-tested without rendering the WebView shell.
 *
 * Priority is host-owned navigation (renderer >= 0.3.0): the host owns the
 * router, so it routes an internal CMS target through the app's navigation stack
 * and leaves the app only for an explicit external URL — correct in BOTH the
 * native app and the web-export live preview, where the plugin doing its own
 * `location.assign` would navigate (and break) the embedded preview iframe
 * instead of the app. Feature-detected, so on a host that predates `navigate` we
 * degrade: external URLs still open, web falls back to a same-window assign
 * (the legacy "weird preview redirect"), and an internal target on a native
 * legacy host is unsupported (the completion screen stays visible).
 */
export function chooseRedirectAction(
    hasHostNavigate: boolean,
    isWeb: boolean,
    target: string,
    external: boolean,
): TRedirectAction {
    if (hasHostNavigate) return { kind: 'host', target, external };
    if (external) return { kind: 'external', target };
    if (isWeb) return { kind: 'web-assign', target };
    return { kind: 'unsupported', target };
}

/**
 * A refused load that asks for a login. The host marks every 401 it could not
 * refresh as an expired session, also for a participant who never signed in;
 * without a token that is a survey for signed-in users, not an expiry.
 * Exported for the tests.
 */
export function needsLogin(err: SurveyHostError, host: Pick<IMobileHostServices, 'getAccessToken'> | null): boolean {
    if (host === null || host.getAccessToken() !== null) return false;
    return err.status === 401 || err.reason === 'authentication_required';
}

/** The host's upload limit per request (plugins.md section 2, C27); the server may allow less. */
export const HOST_UPLOAD_MAX_BYTES = 25 * 1024 * 1024;

/**
 * The answer to the runtime's permission request. Only the app asks the
 * system (C28); an app without the service cannot, except the web preview,
 * where the browser asks itself. Exported for the tests.
 */
export async function permissionFor(
    host: Pick<IMobileHostServices, 'requestPermission'>,
    kind: 'microphone' | 'camera',
    isWeb: boolean,
): Promise<TBridgePermissionState> {
    if (host.requestPermission) return host.requestPermission(kind);
    return isWeb ? 'granted' : 'unavailable';
}

function loadTransport(): React.ComponentType<IWebViewTransportProps> {
    // Lazy-require the matching transport so the native module
    // (react-native-webview) is never evaluated on web, and the DOM iframe is
    // never evaluated on native. `require` is provided by the RN runtime.
    if (Platform.OS === 'web') {
        return (require('./transport/SurveyWebViewWeb') as {
            SurveyWebViewWeb: React.ComponentType<IWebViewTransportProps>;
        }).SurveyWebViewWeb;
    }
    return (require('./transport/SurveyWebViewNative') as {
        SurveyWebViewNative: React.ComponentType<IWebViewTransportProps>;
    }).SurveyWebViewNative;
}

function extractDraftData(payload: Record<string, unknown>): Record<string, unknown> {
    const data = payload.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        return data as Record<string, unknown>;
    }
    return {};
}

export function SurveyJsStyle({ section, values, page }: ISurveyJsStyleProps): React.ReactElement | null {
    const surveyKey = useMemo(() => extractSurveyId(section), [section]);
    // Every call names its page and section (rule 7.7). The host passes the typed
    // page (id, language, light/dark mode); an older app only the `values`.
    const pageId = page?.id ?? Number(values?.page_id);
    const sectionId = Number(section?.id);
    const ref = useMemo<ISurveySectionRef | null>(
        () => (pageId > 0 && sectionId > 0 ? { pageId, sectionId } : null),
        [pageId, sectionId],
    );
    const texts = useMemo(() => buildTextsFromSection(section), [section]);
    const surveyLocale = surveyLocaleOf(page ? page.locale : values?.language);
    const surveyLocaleRef = useRef(surveyLocale);
    surveyLocaleRef.current = surveyLocale;
    const colorScheme: TColorScheme = (page?.colorScheme ?? values?.color_scheme) === 'dark' ? 'dark' : 'light';
    const colorSchemeRef = useRef(colorScheme);
    colorSchemeRef.current = colorScheme;
    const host = useMemo<IMobileHostServices | null>(() => getMobileHostServices(), []);
    const ui = useMemo(() => hostUi(host), [host]);
    const html = useMemo(() => runtimeHtmlFor(host?.apiBaseUrl() ?? null), [host]);

    const [state, setState] = useState<TShellState>({ kind: 'running' });
    const [height, setHeight] = useState<number>(320);
    const [reloadKey, setReloadKey] = useState<number>(0);

    const postRef = useRef<((json: string) => void) | null>(null);

    const post = useCallback((message: THostToWebviewMessage): void => {
        postRef.current?.(JSON.stringify(message));
    }, []);

    // A language switch reaches a running survey without reloading it.
    useEffect(() => {
        if (surveyLocale) post({ source: BRIDGE_SOURCE, type: 'SET_LOCALE', locale: surveyLocale });
    }, [surveyLocale, post]);

    useEffect(() => {
        post({ source: BRIDGE_SOURCE, type: 'SET_THEME', theme: colorScheme });
    }, [colorScheme, post]);

    const handleRedirect = useCallback((target: string, external: boolean): void => {
        const action = chooseRedirectAction(
            host !== null && typeof host.navigate === 'function',
            Platform.OS === 'web',
            target,
            external,
        );
        switch (action.kind) {
            case 'host':
                // Preferred path (renderer >= 0.3.0): the host owns the router, so
                // it routes an internal CMS target through the app's navigation
                // stack and leaves the app only for an explicit external URL —
                // correct in BOTH the native app and the web-export live preview.
                if (host && host.navigate) host.navigate(action.target, action.external);
                return;
            case 'external':
                void Linking.openURL(action.target);
                return;
            case 'web-assign': {
                // Legacy fallback on web when the host predates `navigate`: a raw
                // same-window assign. In the live preview this navigates the
                // embedded iframe (the "weird redirect"); only reached on a host
                // older than renderer 0.3.0.
                const location = (globalThis as { location?: { assign?: (t: string) => void } }).location;
                if (location && typeof location.assign === 'function') location.assign(action.target);
                return;
            }
            case 'unsupported':
                // Internal CMS-keyword navigation on native needs the host router,
                // which a host older than renderer 0.3.0 did not expose.
                console.warn(
                    `[surveyjs] internal redirect "${action.target}" is not supported on this host; staying on completion.`,
                );
                return;
        }
    }, [host]);

    const onIntent = useCallback(
        async (message: TWebviewToHostMessage): Promise<void> => {
            if (!host || !surveyKey || !ref) return;
            switch (message.type) {
                case 'READY':
                    post({
                        source: BRIDGE_SOURCE,
                        type: 'INIT',
                        surveyKey,
                        texts,
                        theme: colorSchemeRef.current,
                        locale: surveyLocaleRef.current,
                        apiBaseUrl: host.apiBaseUrl(),
                        uploadMaxBytes: host.upload ? HOST_UPLOAD_MAX_BYTES : 0,
                    });
                    return;
                case 'LOAD_SURVEY':
                    try {
                        await restoreGuestKey(host);
                        const published = await loadPublishedSurvey(host, surveyKey, ref);
                        let draft: { responseId: string; pageNo: number; data: Record<string, unknown> } | null =
                            null;
                        const { runtimeConfig, state: runState } = published;
                        if (!runtimeConfig.restartOnRefresh && !runState.lockoutReason && !runState.notActive) {
                            try {
                                const d = await fetchDraft(host, surveyKey, ref, published.state.draft?.responseId);
                                if (d) {
                                    draft = {
                                        responseId: d.responseId,
                                        pageNo: d.pageNo,
                                        data: extractDraftData(d.payload),
                                    };
                                }
                            } catch {
                                /* draft is best-effort; fall through with none */
                            }
                        }
                        post({
                            source: BRIDGE_SOURCE,
                            type: 'SURVEY_LOADED',
                            definition: published.definition,
                            extraParams: published.extraParams,
                            runtimeConfig: published.runtimeConfig,
                            state: published.state,
                            draft,
                        });
                    } catch (err) {
                        handleHostError(err);
                    }
                    return;
                case 'SAVE_PROGRESS':
                    try {
                        const saved = await saveProgress(host, surveyKey, ref, {
                            responseId: message.responseId,
                            pageNo: message.pageNo,
                            payload: { data: message.data, triggerType: 'updated', locale: message.locale ?? null },
                        });
                        post({ source: BRIDGE_SOURCE, type: 'PROGRESS_SAVED', ok: true, responseId: saved.responseId });
                    } catch (err) {
                        if (err instanceof SurveyHostError && err.sessionExpired) {
                            post({ source: BRIDGE_SOURCE, type: 'SESSION_EXPIRED' });
                            setState({ kind: 'session-expired' });
                            return;
                        }
                        post({ source: BRIDGE_SOURCE, type: 'PROGRESS_SAVED', ok: false });
                    }
                    return;
                case 'SUBMIT_SURVEY':
                    try {
                        const result = await submitSurvey(host, surveyKey, ref, message.data, message.submission);
                        post({
                            source: BRIDGE_SOURCE,
                            type: 'SUBMIT_RESULT',
                            ok: true,
                            responseId: result.responseId,
                            submittedAt: result.submittedAt,
                        });
                    } catch (err) {
                        if (err instanceof SurveyHostError && err.sessionExpired) {
                            post({ source: BRIDGE_SOURCE, type: 'SESSION_EXPIRED' });
                            setState({ kind: 'session-expired' });
                            return;
                        }
                        const reason = err instanceof SurveyHostError ? err.reason : undefined;
                        post({
                            source: BRIDGE_SOURCE,
                            type: 'SUBMIT_RESULT',
                            ok: false,
                            reason,
                            message: err instanceof Error ? err.message : 'Submission failed.',
                        });
                    }
                    return;
                case 'DISCARD_PROGRESS':
                    // Best effort: the time limit ran out; a leftover draft is dropped by the next run.
                    await discardProgress(host, surveyKey, ref, message.responseId).catch(() => undefined);
                    return;
                case 'UPLOAD_FILE': {
                    const { requestId } = message;
                    if (!host.upload) {
                        post({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId, ok: false, message: 'File uploads need a newer version of the app.' });
                        return;
                    }
                    try {
                        // The server takes files only for a response saved at least once.
                        await saveProgress(host, surveyKey, ref, {
                            responseId: message.responseId,
                            pageNo: message.pageNo,
                            payload: { data: message.data, triggerType: 'updated', locale: message.locale ?? null },
                        });
                        const file = await uploadSurveyFile({ upload: host.upload.bind(host) }, surveyKey, ref, message);
                        post({ source: BRIDGE_SOURCE, type: 'UPLOAD_RESULT', requestId, ok: true, file });
                    } catch (err) {
                        if (err instanceof SurveyHostError && err.sessionExpired) {
                            post({ source: BRIDGE_SOURCE, type: 'SESSION_EXPIRED' });
                            setState({ kind: 'session-expired' });
                            return;
                        }
                        post({
                            source: BRIDGE_SOURCE,
                            type: 'UPLOAD_RESULT',
                            requestId,
                            ok: false,
                            message: err instanceof Error ? err.message : 'The file could not be uploaded.',
                        });
                    }
                    return;
                }
                case 'REQUEST_PERMISSION': {
                    const state = await permissionFor(host, message.kind, Platform.OS === 'web').catch(
                        (): TBridgePermissionState => 'denied',
                    );
                    post({ source: BRIDGE_SOURCE, type: 'PERMISSION_RESULT', requestId: message.requestId, state });
                    return;
                }
                case 'OPEN_APP_SETTINGS':
                    host.openAppSettings?.();
                    return;
                case 'RESIZE':
                    if (message.height >= 0) setHeight(Math.ceil(message.height));
                    return;
                case 'REQUEST_REDIRECT':
                    handleRedirect(message.target, message.external);
                    return;
                case 'RUNTIME_ERROR':
                    setState({ kind: 'error', message: message.message });
                    return;
                case 'UNSUPPORTED':
                    console.warn(`[surveyjs] unsupported feature in WebView runtime: ${message.feature}`);
                    return;
                default:
                    return;
            }

            function handleHostError(err: unknown): void {
                if (err instanceof SurveyHostError && needsLogin(err, host)) {
                    setState({ kind: 'login-required' });
                    return;
                }
                if (err instanceof SurveyHostError && err.sessionExpired) {
                    setState({ kind: 'session-expired' });
                    return;
                }
                setState({
                    kind: 'error',
                    message: err instanceof Error ? err.message : '',
                });
            }
        },
        [host, surveyKey, ref, texts, post, handleRedirect],
    );

    const onMessage = useCallback(
        (raw: unknown): void => {
            let parsed: unknown = raw;
            if (typeof raw === 'string') {
                try {
                    parsed = JSON.parse(raw);
                } catch {
                    return;
                }
            }
            if (isWebviewToHostMessage(parsed)) {
                void onIntent(parsed);
            }
        },
        [onIntent],
    );

    const setPost = useCallback((fn: (json: string) => void): void => {
        postRef.current = fn;
    }, []);

    const retry = useCallback((): void => {
        setState({ kind: 'running' });
        setHeight(320);
        setReloadKey((key) => key + 1);
    }, []);

    if (!surveyKey) {
        return (
            <Notice ui={ui} tone="warning" text="The SurveyJS section is missing a selected survey." />
        );
    }
    if (!host) {
        return (
            <Notice
                ui={ui}
                tone="warning"
                text={frameText(texts.appUpdateRequired, 'SurveyJS needs a newer SelfHelp mobile app. Please update the app to take this survey.')}
            />
        );
    }
    if (state.kind === 'login-required') {
        // The section's text; an empty one shows nothing.
        const text = sectionText(texts.loginRequired);
        return text === null ? null : <Notice ui={ui} tone="neutral" text={text} />;
    }
    if (state.kind === 'session-expired') {
        return (
            <Notice
                ui={ui}
                tone="neutral"
                text={frameText(texts.sessionExpired, 'Your session has expired. Please sign in again to continue.')}
            />
        );
    }
    if (state.kind === 'error') {
        return (
            <SurveyErrorBox
                ui={ui}
                title={frameText(texts.loadError, 'Survey unavailable')}
                message={state.message}
                retryLabel={frameText(texts.retry, 'Retry')}
                onRetry={retry}
            />
        );
    }

    const Transport = loadTransport();
    return (
        <View>
            <Transport
                key={reloadKey}
                html={html}
                height={height}
                onMessage={onMessage}
                setPost={setPost}
                isAllowedUrl={isAllowedWebViewUrl}
            />
        </View>
    );
}

/**
 * The error state of the frame: the message and a Retry button. With the app's
 * adapters it is a themed card (light and dark); without them the plain box.
 * Exported for the tests.
 */
export function SurveyErrorBox({
    ui,
    title,
    message,
    retryLabel,
    onRetry,
}: {
    ui: ISurveyHostUi | null;
    title: string;
    message: string;
    retryLabel: string;
    onRetry: () => void;
}): React.ReactElement {
    if (ui) {
        return (
            <ui.MobileCard className="border border-danger">
                <View accessibilityRole="alert" style={{ gap: 8 }}>
                    <ui.MobileText emphasis="title" className="text-danger">{title}</ui.MobileText>
                    <ui.MobileText emphasis="muted">{message}</ui.MobileText>
                    <View style={{ alignSelf: 'flex-start' }}>
                        <ui.MobileButton label={retryLabel} variant="secondary" size="sm" onPress={onRetry} accessibilityLabel={retryLabel} />
                    </View>
                </View>
            </ui.MobileCard>
        );
    }
    return (
        <View accessibilityRole="alert" style={{ padding: 12, borderWidth: 1, borderColor: '#fa5252', borderRadius: 6, gap: 8 }}>
            <Text style={{ color: '#c92a2a', fontWeight: '600' }}>{title}</Text>
            <Text style={{ color: '#c92a2a' }}>{message}</Text>
            <Pressable
                onPress={onRetry}
                accessibilityRole="button"
                accessibilityLabel={retryLabel}
                style={{ alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#e9ecef', borderRadius: 6 }}
            >
                <Text style={{ color: '#212529', fontWeight: '600' }}>{retryLabel}</Text>
            </Pressable>
        </View>
    );
}

/** A frame text from the section (markup removed), else the English default: the participant must see something here. */
export function frameText(label: string | null, fallback: string): string {
    return sectionText(label) ?? fallback;
}

/** A short message shown instead of the survey. Exported for the tests. */
export function Notice({
    ui,
    tone,
    text,
}: {
    ui: ISurveyHostUi | null;
    tone: 'warning' | 'neutral';
    text: string;
}): React.ReactElement {
    if (ui) {
        return (
            <ui.MobileCard className={tone === 'warning' ? 'border border-warning' : undefined}>
                <ui.MobileText emphasis={tone === 'warning' ? 'body' : 'muted'}>{text}</ui.MobileText>
            </ui.MobileCard>
        );
    }
    const palette =
        tone === 'warning'
            ? { border: '#fab005', color: '#856404' }
            : { border: '#dee2e6', color: '#495057' };
    return (
        <View style={{ padding: 12, borderWidth: 1, borderColor: palette.border, borderRadius: 6 }}>
            <Text style={{ color: palette.color }}>{text}</Text>
        </View>
    );
}

/** The loading text: the section's `label_loading` when set (markup removed), else the default. */
export function loadingLabel(texts: Pick<ISurveyTexts, 'loading'>): string {
    return sectionText(texts.loading) ?? 'Loading survey…';
}

/** Re-exported so the host can show a spinner consistently if it wants. */
export function SurveyJsLoading({
    ui = null,
    label = 'Loading survey…',
}: {
    ui?: ISurveyHostUi | null;
    label?: string;
}): React.ReactElement {
    return (
        <View style={{ paddingVertical: 16, alignItems: 'center' }}>
            <ActivityIndicator />
            {ui ? (
                <ui.MobileText emphasis="muted">{label}</ui.MobileText>
            ) : (
                <Text style={{ marginTop: 8, color: '#495057' }}>{label}</Text>
            )}
        </View>
    );
}
