// AiLoader: three dots pulsing in turn, shown where a response will appear between the
// moment a prompt is sent and its first word. It is a status to screen readers, named by
// `label`; with reduced motion the dots stay still.
import { css, defineStyles } from '../../ui/lib/css';
import { defineComponent } from '../../ui/lib/define';
import { h } from '../../ui/lib/h';
import { t } from '../../ui/lib/t';
import { kitTranslator } from '../../ui/lib/kit-text';
import { msg, textOf, type Translator } from '../../ui/lib/i18n';

export const aiLoaderDef = defineComponent({
    name: 'ai-loader',
    parts: ['root', 'dot'],
    settings: { size: '6px', gap: '4px', color: t.fg.muted },
});

const LABEL = msg('ui.ai.loader.label', 'Loading');

export interface AiLoaderProps {
    /** The accessible name (default "Loading"). */
    label?: string;
    i18n?: Translator | null;
    /** Extra class names (layout hooks). */
    className?: string;
}

export interface AiLoaderHandle {
    readonly el: HTMLElement;
    destroy(): void;
}

const injectStyles = defineStyles(
    'ui-ai-loader',
    css`
        @layer ui {
            [data-slot='ai-loader'] {
                gap: ${aiLoaderDef.vars.gap};
                min-height: 22px;
                color: ${aiLoaderDef.vars.color};

                &:where(:not([hidden])) {
                    display: inline-flex;
                    align-items: center;
                }
            }
            [data-slot='ai-loader-dot'] {
                width: ${aiLoaderDef.vars.size};
                height: ${aiLoaderDef.vars.size};
                border-radius: 50%;
                background: currentColor;
                opacity: 0.35;
                animation: ai-loader calc(${t.dur.med} * 7) ease-in-out infinite;

                &[data-index='1'] {
                    animation-delay: ${t.dur.med};
                }
                &[data-index='2'] {
                    animation-delay: calc(${t.dur.med} * 2);
                }
                @media (prefers-reduced-motion: reduce) {
                    & {
                        animation: none;
                        opacity: 0.6;
                    }
                }
            }
            @keyframes ai-loader {
                0%,
                60%,
                100% {
                    opacity: 0.35;
                    transform: translateY(0);
                }
                30% {
                    opacity: 1;
                    transform: translateY(-2px);
                }
            }
        }
    `,
);

export function createAiLoader(props: AiLoaderProps = {}): AiLoaderHandle {
    injectStyles(document);
    const label = props.label ?? textOf(props.i18n ?? kitTranslator(), LABEL);
    const el = h(
        'span',
        { className: props.className, slot: aiLoaderDef.slot('root'), attrs: { role: 'status', 'aria-label': label } },
        [0, 1, 2].map((index) => h('span', { slot: aiLoaderDef.slot('dot'), data: { index } })),
    );
    return { el, destroy: () => el.remove() };
}
