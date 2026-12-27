import type { EngineAlert, ExecutionMarket } from '@luxalgo/vela/plugin';

/** The last bar each alert of one script went off on, per market and alert call. */
export type AlertMemory = Map<string, number>;

/**
 * PineTS holds an alert to once per bar within one run of the script. A changed input, a script
 * shown again or a reloaded chart start another run, which would announce the same bar again.
 * This holds it across the runs that share `memory` — those of one prepared script: edited code
 * is prepared anew, and starts afresh. `alert.freq_all` asks for every call, and gets it.
 */
export function oncePerBar(memory: AlertMemory, market: ExecutionMarket, onAlert: (alert: EngineAlert) => void): (alert: EngineAlert) => void {
    return (alert) => {
        if (alert.freq !== 'all') {
            const key = `${market.symbol}|${market.timeframe}|${alert.id}`;
            const last = memory.get(key);
            if (last !== undefined && alert.time <= last) return;
            memory.set(key, alert.time);
        }
        onAlert(alert);
    };
}
