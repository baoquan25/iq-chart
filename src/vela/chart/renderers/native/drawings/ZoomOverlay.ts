import type { Theme } from '../../../core/options';
import { ACCENT } from '../../../core/palette';

const DRAG_SLOP = 3;

/** The zoom tool's rubber-band box: press, drag, release. Media pixels, no data points: the
 *  chart does not move while the button is down. */
export class ZoomOverlay {
    private paneId: string | null = null;
    private x0 = 0;
    private y0 = 0;
    private x1 = 0;
    private y1 = 0;

    isActive(): boolean {
        return this.paneId != null;
    }

    down(x: number, y: number, paneId: string | null): void {
        if (paneId == null) return;
        this.paneId = paneId;
        this.x0 = this.x1 = x;
        this.y0 = this.y1 = y;
    }

    move(x: number, y: number): void {
        if (this.paneId != null) {
            this.x1 = x;
            this.y1 = y;
        }
    }

    /** The release: the dragged box and its pane, or null for a click (which keeps the tool armed). */
    up(x: number, y: number): { paneId: string; left: number; right: number; top: number; bottom: number } | null {
        const paneId = this.paneId;
        this.move(x, y);
        const dragged = Math.hypot(this.x1 - this.x0, this.y1 - this.y0) > DRAG_SLOP;
        const box = paneId != null && dragged ? { paneId, left: Math.min(this.x0, this.x1), right: Math.max(this.x0, this.x1), top: Math.min(this.y0, this.y1), bottom: Math.max(this.y0, this.y1) } : null;
        this.clear();
        return box;
    }

    clear(): void {
        this.paneId = null;
    }

    paint(ctx: CanvasRenderingContext2D, _theme: Theme): void {
        if (this.paneId == null) return;
        const x = Math.min(this.x0, this.x1);
        const y = Math.min(this.y0, this.y1);
        const w = Math.abs(this.x1 - this.x0);
        const h = Math.abs(this.y1 - this.y0);
        ctx.save();
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = ACCENT;
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w, h);
        ctx.restore();
    }
}
