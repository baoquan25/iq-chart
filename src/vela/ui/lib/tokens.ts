// The design tokens, as PURE DATA (no DOM) so every layer can share one vocabulary:
// `createTheme` builds a theme from them and `applyTheme` writes it for the kit's hosts and
// a chart's own chrome alike. The chart's theme stays the single source of truth — there is
// no second UI palette to drift from it.
//
// STATIC tokens (spacing, radii, z-index, motion, type scale) are theme-independent;
// THEME tokens are computed per chart theme.

import { isDarkColor, mix, withAlpha } from './color';
import { ACCENT, ACCENT_BRIGHT, HIGHLIGHT } from './palette';

/** A chart's colors and font, from which the theme tokens derive ( `Theme`). */
export interface ChartTheme {
    background: string;
    textColor: string;
    gridColor: string;
    borderColor: string;
    upColor: string;
    downColor: string;
    fontFamily: string;
}

/** Theme-independent tokens — the shared spacing/shape/motion/type scale. */
export const STATIC_TOKENS: Record<string, string> = {
    '--space-1': '4px',
    '--space-2': '8px',
    '--space-3': '12px',
    '--space-4': '16px',
    '--radius-sm': '4px',
    '--radius-md': '6px',
    '--radius-lg': '6px',
    '--z-tooltip': '60',
    '--z-menu': '50',
    '--z-dialog': '40',
    // Form popovers portal to <body> (or a chart host) and must sit above a dialog
    // whose own stacking context may be nested inside the chart container.
    '--z-popover': '6000',
    '--ease': 'cubic-bezier(0.22, 1, 0.36, 1)',
    '--dur-fast': '90ms',
    '--dur-med': '160ms',
    '--font-size-sm': '11px',
    '--font-size-md': '12px',
    '--font-size-lg': '14px',
    '--scroll-size': '5px',
};

/** Compute every theme token as a `--*` → value map for one theme. */
export function themeTokens(t: ChartTheme): Record<string, string> {
    // Elevation and hover are washes of the foreground over the chart surface, so panels
    // and menus always sit in the same color family as the chart they annotate.
    const dark = isDarkColor(t.background);
    const wash = (a: number) => (dark ? `rgba(255,255,255,${a})` : withAlpha(t.textColor, a + 0.02));
    const elevated = mix(t.background, dark ? '#ffffff' : t.textColor, dark ? 0.03 : 0.05);
    return {
        '--font': t.fontFamily,
        '--bg': t.background,
        // Chrome text is slightly brighter than the chart's own axis text, which is
        // deliberately recessive; the chart keeps using `t.textColor` directly.
        '--fg': dark ? '#d1d4dc' : t.textColor,
        // 62% ink flattened onto the background: opaque, or an icon gets darker wherever its
        // outline overlaps its fill.
        '--fg-muted': dark ? '#787b86' : mix(t.background, t.textColor, 0.62),
        '--fg-faint': withAlpha(t.textColor, 0.35),
        '--fg-bright': dark ? '#d1d4dc' : '#000000',
        '--surface': t.background,
        // Panels and menus float ABOVE the chart, so their surface is the wash flattened onto
        // the chart background — opaque, or candles read through the panel.
        '--surface-elev': dark ? '#1d1e22' : elevated,
        '--surface-overlay': dark ? '#1d1e22' : elevated,
        // Recessed fields (inputs, selects) read as cut INTO their panel, so they fall back
        // to the chart surface and are separated from the panel by their border alone.
        '--surface-sunken': t.background,
        '--border': t.borderColor,
        '--border-strong': dark ? '#434651' : withAlpha(t.textColor, 0.28),
        '--border-soft': t.borderColor,
        // Barely-there rules INSIDE a panel (row separators), where a full border would
        // chop the list into boxes.
        '--border-faint': withAlpha(t.textColor, 0.08),
        '--hover': dark ? '#2a2e39' : wash(0.06),
        '--active': dark ? '#2a2e39' : wash(0.1),
        // A deliberately stronger hover for rows inside an already-tinted surface (menu
        // items in an active flyout), where the normal wash would not separate from it.
        '--hover-strong': dark ? '#363a45' : wash(0.16),
        '--focus': withAlpha(t.textColor, 0.5),
        '--focus-soft': withAlpha(t.textColor, 0.12),
        // Separator hover — the SAME wash the chart's pane separators paint on hover
        // (soft full-thickness band + solid 2px center line), so DOM-drawn dividers
        // (the workspace grid) and canvas-drawn ones read as one family.
        '--separator-hover-band': withAlpha(t.textColor, 0.1),
        '--separator-hover-line': withAlpha(t.textColor, 0.55),
        // A scrollbar thumb is a border-weight line: present, never louder than the content.
        '--scroll': dark ? '#363a45' : t.borderColor,
        '--accent': ACCENT,
        '--accent-bright': ACCENT_BRIGHT,
        '--highlight': HIGHLIGHT,
        // The inverse chip: a filled selected state (active tab, ticked checkbox). Its ink
        // must contrast the fill, so the pair flips together with the theme.
        '--selected-bg': dark ? '#ffffff' : t.textColor,
        '--selected-fg': dark ? '#151619' : '#ffffff',
        // Fixed ink for saturated fills (accent buttons, categorical avatars) — those fills
        // are theme-independent, so their ink is too.
        '--fg-on-fill': '#ffffff',
        '--up': t.upColor,
        '--down': t.downColor,
        // Gains and losses (P&L, win rates): the candles' inks unless a theme parts them.
        '--profit': t.upColor,
        '--loss': t.downColor,
        '--danger': t.downColor,
        '--shadow': dark ? '0 2px 4px rgba(0,0,0,0.4)' : '0 8px 30px rgba(0,0,0,0.5)',
        '--shadow-dialog': dark ? '0 2px 4px rgba(0,0,0,0.4)' : '0 20px 60px rgba(0,0,0,0.5)',
        '--backdrop': 'rgba(0,0,0,0.45)',
    };
}