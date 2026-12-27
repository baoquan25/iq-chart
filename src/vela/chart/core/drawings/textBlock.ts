import { msg } from '../i18n/message';
import { sourceText } from '../i18n/text';
import type { MessageLike } from '../i18n/types';
import type { Projector } from './geometry';
import type { DrawingText } from './style';

/** Invites the words on an annotation that has none yet. */
export const ADD_TEXT = msg('drawing.addText', 'Add text');

/** Room between a text plate's edge and its words. */
export const PLATE_PAD_X = 9;
export const PLATE_PAD_Y = 6;

const SIZE_PX: Record<string, number> = { tiny: 10, small: 12, normal: 14, large: 18, huge: 24, auto: 14 };

/** A text's size on screen: the widest line, and all the lines' height. */
export interface TextBlock {
    lines: string[];
    tw: number;
    th: number;
}

/** Measure `text`, or the prompt shown in its place while it is empty. Widths are exact where
 *  the renderer measures glyphs (`Projector.textWidth`), and estimated where it does not. */
export function textBlock(text: DrawingText | undefined, prompt: MessageLike, proj: Projector): TextBlock {
    const px = SIZE_PX[text?.size ?? 'normal'] ?? 14;
    const lines = (text?.value ?? '').split('\n');
    const empty = !text?.value;
    const width = (line: MessageLike): number => proj.textWidth?.(line, { px, bold: text?.bold, italic: text?.italic }) ?? sourceText(line).length * px * 0.6;
    const tw = Math.max(8, ...(empty ? [prompt] : lines).map(width));
    return { lines, tw, th: lines.length * Math.round(px * 1.4) };
}

/** The size of the plate a text sits on. */
export function plateSize(text: DrawingText | undefined, prompt: MessageLike, proj: Projector): { w: number; h: number } {
    const b = textBlock(text, prompt, proj);
    return { w: b.tw + PLATE_PAD_X * 2, h: b.th + PLATE_PAD_Y * 2 };
}
