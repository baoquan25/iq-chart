---
name: building-vela-charts
description: Builds financial charts with this project's copy of Vela (src/vela, imported as @luxalgo/vela) - a full chart app or a multi-chart grid with Workspace, or the bare Vela chart - fed by offline bars or a data provider (Binance, Coinbase, Hyperliquid or your own), with Pine Script indicators through @luxalgo/vela-pinets, themes, drawings and saved state. Use when adding a candlestick or trading chart to a web app, wiring market data or indicators into Vela, or debugging a Vela chart that stays empty, shows no indicator or loses its state, even if the user only asks for "a trading chart" or "a price chart".
license: Apache-2.0
---

# Building Vela charts

Vela is source code in this project, not an npm package: `tsconfig.json` maps `@luxalgo/vela*`
to `src/vela`. Its classes are named `Chart`, `Workspace` and `Widget` (`Vela`, `VelaWorkspace`
and `VelaWidget` upstream). Vela runs in the browser: under Next.js, import it inside an effect
of a client component, as `src/components/chart/VelaChart.tsx` does. The app already mounts one
`Workspace` there: extend it before building a second one.

## Pick the entry point

| Need | Use |
| --- | --- |
| A chart app: topbar, symbol search, timeframes, indicators, drawings, settings | `Workspace` from `@luxalgo/vela/workspace` with `layout: false` |
| Several synchronized charts under one chrome | `Workspace` with `layout: '2h'`, `'4'`, … |
| Only the chart surface, your own UI around it | `Chart` from `@luxalgo/vela` |

Default to `Workspace`: it is the batteries-included app, and the same options configure
a bare chart.

## A complete chart app

```ts
import { Workspace } from '@luxalgo/vela/workspace';
import { BinanceProvider } from '@luxalgo/vela/providers/binance';

const ws = new Workspace('#chart', {
    layout: false,                                       // one chart
    symbol: 'BTCUSDT',
    timeframe: '60',                                     // minutes; '4h', '1d', 'D', 'W', 'M' also parse
    live: true,                                          // stream the forming bar
    providers: { binance: () => new BinanceProvider() }, // public API, no key
    theme: 'dark',                                       // or 'light', or a createTheme(...) result
    persist: true,                                       // save layout, indicators, drawings
});
await ws.chart.ready();
```

The container needs a size: give `#chart` a height (the workspace fills it).

## The bare chart, offline

```ts
import { Chart } from '@luxalgo/vela';

// time: the bar's open time in epoch milliseconds
const bars = [{ time: 1730419200000, open: 100, high: 104, low: 99, close: 103, volume: 1200 } /* … */];
const chart = new Chart('#chart', { data: bars, timeframe: '1h', theme: 'dark', height: 480 });
await chart.ready();
```

`data` and provider fetching are exclusive: with `data`, `symbol` is ignored. To fetch instead,
set `symbol` and register a provider: `chart.data.registerProvider('binance', new BinanceProvider())`.

## Indicators

Built-in studies need nothing: `chart.addNativeIndicator('rsi')`, or the Indicators menu in
the workspace. Scripts need an engine. The Pine Script one is in `src/vela/pine`, imported as
`@luxalgo/vela-pinets`:

```ts
import { Workspace } from '@luxalgo/vela/workspace';
import { PineWorkerEngine } from '@luxalgo/vela-pinets';
import { resolvePineLibrary } from '@/vela/pine/pine-libs';

// The path is the one from src/components/chart/: write it relative to your own file.
const pine = () => new PineWorkerEngine({
    createWorker: () => new Worker(new URL('../pine-editor/worker/worker.ts', import.meta.url), { type: 'module' }),
    importResolver: resolvePineLibrary,
});

// workspace: one engine per chart, off the main thread
new Workspace('#chart', { /* … */ engines: { pine } });

// bare chart
chart.registerEngine('pine', pine());
const ema = chart.addIndicator(`//@version=5
indicator("EMA", overlay=true)
plot(ta.ema(close, 20))`);
ema.on('ready', () => console.log('computed'));
```

In this project the engine always needs `createWorker`: `next.config.ts` replaces the worker
source the engine inlines upstream with an empty file, so a bare `new PineWorkerEngine()` starts
a worker that does nothing. `VelaChart.tsx` shows the working setup.

`addIndicator` returns its handle at once; values arrive later (`ready`). Use
`runScript(source)` when you need the computed values and a clean failure instead.

## Rules that prevent the common bugs

1. **An empty chart** usually means no provider serves the symbol (the load waits, the
   `data:unresolved` event fires), the provider refuses that timeframe for the symbol
   (`data:unavailable` fires with its `finest` timeframe), or the container has no height.
2. **A script that never shows** means no engine is registered for its language.
3. **Read state through the chart, not from your copies.** `chart.market` is the current
   market; switch it in place with `chart.setMarket({ symbol, timeframe })` (indicators and
   drawings survive), and listen to `market:changed`.
4. **Show an attribution to Vela.** Vela's NOTICE asks every page with a chart for a visible
   "Vela" linking to https://velacharts.dev. This copy draws no mark of its own: pass one with
   `chart.renderer.set('attribution', '<html>')`, or show it elsewhere on the page.
5. **Tear down** with `ws.destroy()` or `chart.destroy()`; call `chart.resize()` after the
   container changes size without a window resize.
6. **Themes**: `createTheme`, `checkTheme` and `registerTheme` come from `@luxalgo/vela`, the
   `css` tag for part restyles from `@luxalgo/vela/ui`; the `theming-vela-ui` skill
   covers restyling in depth.

## Check your work

1. `await ws.chart.ready()` (or `chart.ready()`) resolves, and candles are visible.
2. `chart.inspect()` lists the series and drawings the chart generated, a check that does not
   depend on pixels.
3. For indicators, the handle's `ready` event fires and its legend row appears.

## Further reading

The docs come from Vela 0.11.7. Where one disagrees with `src/vela`, the source is right:

- `src/vela/agent/docs/user/workspace.md`: layouts, cells, sync, persistence,
  composing the topbar and the sidebar.
- `src/vela/agent/docs/user/options.md`: every option.
- `src/vela/agent/docs/user/api-reference.md`: the chart's methods, events and
  control surfaces (`renderer`, `panes`, `data`, `drawings`, `marks`, `replay`).
- Related skills: `using-vela-data-providers` (venues, symbols, writing a provider),
  `adding-vela-indicators` (built-in studies, Pine Script®, custom indicators and engines),
  `using-vela-drawing-tools` (the toolbar, drawings from code, saving them),
  `extending-vela-with-plugins` (buttons, menus, panels and chart types).
