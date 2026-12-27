// DEPRECATED — `Widget` is now a thin wrapper over `Workspace` pinned to the
// single-cell layout (`layout: false`), kept one deprecation cycle so existing hosts
// migrate on their own schedule. It will be removed in a future release; new code
// should construct the workspace directly:
//
//     new Workspace(container, { ...chartAndShellOptions, layout: false })
//
// Dropped with the old implementation (no longer supported here):
// - `urlState` (the `?symbol=…&interval=…` mirror) — accepted, ignored, warned about.
// - The pre-unified THREE-KEY persistence migration (`<key>` + `:config` +
//   `:drawings`). Unified-format documents (every save since the format landed)
//   restore unchanged — the widget always persisted the workspace document with a
//   single `c1` cell, and that is exactly what the workspace reads back.
import { Workspace } from '../workspace/VelaWorkspace';
import type { Chart } from '../Vela';
import type { Options, MarketSession } from '../core/options';
import type { WorkspaceState } from '../state/document';
import type { ShellOptions } from './shell-options';
import type { WidgetContext } from './contributions';
import type { WidgetHistory } from './history';
import type { KeymapManager } from '../ui/keymap';
import type { RangePreset } from './bottombar';
import type { LocaleChangedEvent, LocalizationOptions, Translator } from '../core/i18n/types';

export interface WidgetOptions extends Options, ShellOptions {
    /** @deprecated No longer supported — the option is ignored (a console warning
     *  says so). Mirror `getState()` into your own URL scheme if you need links. */
    urlState?: boolean;
}

let deprecationWarned = false;

/**
 * @deprecated Use {@link Workspace} with `layout: false` — the same chart, the
 * same options, the same persisted state (pass `persist: 'widget'` to keep
 * reading this class's storage key). This wrapper delegates everything and will be
 * removed in a future release.
 */
export class Widget {
    private readonly ws: Workspace;

    constructor(container: HTMLElement | string, opts: WidgetOptions) {
        if (!deprecationWarned) {
            deprecationWarned = true;
            console.warn(
                'Widget is deprecated and will be removed in a future release. ' +
                    "Use `new Workspace(container, { ...options, layout: false })` — pass `persist: 'widget'` to keep the same stored state. " +
                    (opts.urlState ? 'The `urlState` option is no longer supported and was ignored.' : ''),
            );
        }
        const { urlState: _urlState, height: _height, persist, ...rest } = opts;
        this.ws = new Workspace(container, {
            ...rest,
            layout: false,
            // The widget's historical storage key — existing persisted state restores.
            persist: persist === true ? 'widget' : persist,
        });
    }

    /** The shell root element (the workspace root; carries `widget` as an alias). */
    get root(): HTMLElement {
        this.ws.root.classList.add('widget');
        return this.ws.root;
    }

    get keymap(): KeymapManager {
        return this.ws.keymap;
    }

    /** The chart's unified undo timeline — resolve it fresh, never cache it. */
    get history(): WidgetHistory {
        return this.ws.active.history;
    }

    /** The inner headless chart. */
    get chart(): Chart {
        return this.ws.chart;
    }

    /** A fresh contribution context (the workspace's is a superset of the widget's). */
    context(): WidgetContext {
        return this.ws.context();
    }

    refreshActions(): void {
        this.ws.refreshActions();
    }

    setSymbol(symbol: string): void {
        this.ws.active.setSymbol(symbol);
    }

    setTimeframe(timeframe: string): void {
        this.ws.active.setTimeframe(timeframe);
    }

    setSession(session: MarketSession): void {
        this.ws.active.setSession(session);
    }

    setPriceStyle(style: string): void {
        this.ws.active.setPriceStyle(style);
    }

    setWatermarkVisible(visible: boolean): void {
        this.ws.active.setWatermarkVisible(visible);
    }

    setIndicatorTitlesVisible(visible: boolean): void {
        this.ws.active.setIndicatorTitlesVisible(visible);
    }

    setIndicatorValuesVisible(visible: boolean): void {
        this.ws.active.setIndicatorValuesVisible(visible);
    }

    setTheme(theme: NonNullable<Options['theme']>): void {
        this.ws.setTheme(theme);
    }

    setTimezone(zone: string): void {
        this.ws.setTimezone(zone);
    }

    /** The widget's translator (see `Workspace.i18n`). */
    get i18n(): Translator {
        return this.ws.i18n;
    }

    /** Change the language, direction or formatting at runtime (see `Workspace.setLocale`). */
    setLocale(next: string | LocalizationOptions): void {
        this.ws.setLocale(next);
    }

    applyRange(preset: RangePreset): void {
        this.ws.active.applyRange(preset);
    }

    /** The unified state document (`layout: '1'`, one cell). */
    getState(): WorkspaceState {
        return this.ws.getState();
    }

    /** Restore a state document IN PLACE — the chart instance survives. */
    applyState(state: unknown): void {
        this.ws.applyState(state);
    }

    /** Subscribe to `state:changed` or `locale:changed` (unknown names no-op). */
    on(event: 'state:changed', handler: () => void): () => void;
    on(event: 'locale:changed', handler: (payload: LocaleChangedEvent) => void): () => void;
    on(event: 'state:changed' | 'locale:changed', handler: ((payload: LocaleChangedEvent) => void) | (() => void)): () => void {
        if (event === 'state:changed') return this.ws.on('state:changed', handler as () => void);
        if (event === 'locale:changed') return this.ws.on('locale:changed', handler as (payload: LocaleChangedEvent) => void);
        return () => undefined;
    }

    /** Whether the chart is currently suspended via {@link suspend}. */
    get suspended(): boolean {
        return this.ws.suspended;
    }

    /** Suspend live feeds and shrink rendering canvases until {@link resume}. */
    suspend(): void {
        this.ws.suspend();
    }

    /** Resume live feeds, heal missed bars, and restore rendering canvases. */
    resume(): void {
        this.ws.resume();
    }

    destroy(): void {
        this.ws.destroy();
    }
}
