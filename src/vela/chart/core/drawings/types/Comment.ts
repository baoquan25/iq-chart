import type { Projector } from '../geometry';
import { ADD_TEXT, plateSize } from '../textBlock';
import { CalloutBase } from './CalloutBase';

/** A rounded speech balloon whose one square corner points at the bar it comments. (Drawings saved
 *  with a target and a box are balloons with a tail between the two.) */
export class Comment extends CalloutBase {
    readonly type = 'comment' as const;

    override pinned(): boolean {
        return this.anchors.length < 2;
    }

    override box(proj: Projector): { x: number; y: number; w: number; h: number } | null {
        if (!this.pinned()) return super.box(proj);
        const p = this.px(proj, 0);
        if (!p) return null;
        const { w, h } = plateSize(this.text, ADD_TEXT, proj);
        return { x: p[0], y: p[1] - h - 6, w: w + 8, h: h + 6 }; // a balloon is roomier than a plate
    }
}
