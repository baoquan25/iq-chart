// Recording with MediaRecorder, from one of two video sources. No dependencies: the
// browser encodes (WebM/VP9|VP8, or MP4 where that is what it offers — Safari).
//  - SCREEN (desktop): the browser's own share picker (`getDisplayMedia`: a tab, a window
//    or the entire screen).
//  - CHART (mobile, where no browser offers a share picker): `frame()` — the chart's own
//    raster, the screenshot pixels — painted onto one fixed-size canvas whose stream is
//    recorded. A later size change (rotation, layout switch) is letterboxed into it, since
//    encoders handle a mid-stream resolution change poorly.
//
// Sound is the MICROPHONE, and optional: `audio` asks for it right after the share picker,
// and the mic button on the record bar mutes / unmutes it while recording. The mic track
// goes into the recording as it is — NOT through an AudioContext mix: a mixed destination
// that emits no samples (a suspended context) stalls the WebM muxer and leaves the whole
// file empty. The shared surface's own sound (tab / system audio) is not recorded.

export interface RecordingResult {
    blob: Blob;
    /** File extension matching the container the browser chose. */
    extension: 'webm' | 'mp4';
}

export interface ScreenRecorderOptions {
    win: Window;
    /** Record the microphone too (the browser asks for it). Off ⇒ a silent video. */
    audio: boolean;
    /** Record this instead of the screen: one frame of the chart per tick (null skips a tick). */
    frame?: () => CanvasImageSource | null;
    /** Chart source only: background around a letterboxed frame. */
    background?: string;
    /** Recording ended — stopped, the share ended from the browser's UI, or an encoder error. */
    onFinish: (result: RecordingResult | null, error?: string) => void;
}

type MediaWindow = Window & { MediaRecorder?: typeof MediaRecorder };

const VIDEO_MIMES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'] as const;
const AV_MIMES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] as const;

/** First container the browser can record `withAudio` into (null: it can't record at all). */
function pickMime(win: MediaWindow, withAudio = false): string | null {
    const Recorder = win.MediaRecorder;
    if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return null;
    return (withAudio ? AV_MIMES : VIDEO_MIMES).find((m) => Recorder.isTypeSupported(m)) ?? null;
}

function sizeOf(source: CanvasImageSource): { width: number; height: number } {
    const s = source as { width?: number; height?: number; videoWidth?: number; videoHeight?: number };
    return { width: s.videoWidth ?? s.width ?? 0, height: s.videoHeight ?? s.height ?? 0 };
}

/** Frames per second sampled from the chart (chart source). Lower than a screen's 30: every
 *  frame re-rasterizes the chart, and phones are what this source is for. */
const CHART_FPS = 24;

export class ScreenRecorder {
    /** Whether this window can record its screen (share picker + MediaRecorder). */
    static supported(win: Window): boolean {
        return typeof win.navigator.mediaDevices?.getDisplayMedia === 'function' && pickMime(win) !== null;
    }

    /** Whether this window can record a canvas (the chart source: MediaRecorder + captureStream). */
    static chartSupported(win: Window): boolean {
        const proto = (win as Window & { HTMLCanvasElement?: typeof HTMLCanvasElement }).HTMLCanvasElement?.prototype;
        return typeof proto?.captureStream === 'function' && pickMime(win) !== null;
    }

    private readonly win: MediaWindow;
    private readonly opts: ScreenRecorderOptions;
    private display: MediaStream | null = null;
    /** Chart source: the canvas the frames are painted onto, and its paint loop. */
    private canvas: HTMLCanvasElement | null = null;
    private raf = 0;
    private mic: MediaStream | null = null;
    private audioTracks: MediaStreamTrack[] = [];
    private micFailed = false;
    private recorder: MediaRecorder | null = null;
    private chunks: Blob[] = [];
    private mime = '';
    private done = false;
    /** Wall-clock bookkeeping for {@link elapsedMs}: paused stretches don't count. */
    private startedAt = 0;
    private pausedAt = 0;
    private pausedTotal = 0;

    constructor(opts: ScreenRecorderOptions) {
        this.opts = opts;
        this.win = opts.win;
    }

    get active(): boolean {
        return this.recorder !== null && !this.done;
    }

    get paused(): boolean {
        return this.recorder?.state === 'paused';
    }

    /** The microphone was asked for but refused / missing: this recording is silent. */
    get micUnavailable(): boolean {
        return this.micFailed;
    }

    /** Whether the recording carries a sound track at all (the microphone was granted). */
    get hasAudio(): boolean {
        return this.audioTracks.length > 0;
    }

    /** Whether the microphone is currently being recorded (not muted). */
    get audioOn(): boolean {
        return this.audioTracks.some((t) => t.enabled);
    }

    /**
     * Mute or unmute the microphone mid-recording. A disabled track keeps delivering SILENCE
     * (no track is added or removed, which would stop the MediaRecorder), so the file stays
     * one continuous recording with a quiet stretch.
     */
    setAudio(on: boolean): void {
        for (const track of this.audioTracks) track.enabled = on;
    }

    /** Recorded time so far, without the paused stretches. */
    get elapsedMs(): number {
        if (!this.startedAt) return 0;
        const now = this.paused ? this.pausedAt : Date.now();
        return Math.max(0, now - this.startedAt - this.pausedTotal);
    }

    /**
     * Start recording: the chart when `frame` was given, else what the user picks in the
     * browser's share picker. Resolves false when the user cancels the picker, there is
     * nothing to draw, or the browser can't record.
     * Call from a user gesture (a click): the picker and the microphone prompt require one.
     */
    async start(): Promise<boolean> {
        if (this.recorder || this.done) return false;
        const devices = this.win.navigator.mediaDevices;
        if (!pickMime(this.win)) return false;
        const video = this.opts.frame ? this.chartTrack(this.opts.frame) : await this.screenTrack();
        if (!video) {
            this.release();
            return false;
        }
        if (this.done) {
            this.release();
            return false;
        }
        // The microphone, when asked for and allowed: otherwise a video-only recording.
        let audio: MediaStreamTrack[] = [];
        if (this.opts.audio) {
            try {
                if (!devices?.getUserMedia) throw new Error('no getUserMedia');
                this.mic = await devices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
                audio = this.mic.getAudioTracks();
            } catch {
                this.micFailed = true; // denied or no microphone: record without sound
            }
        }
        if (this.done) {
            this.release();
            return false;
        }
        this.audioTracks = audio;
        const mime = pickMime(this.win, audio.length > 0);
        if (!mime) {
            this.release();
            return false;
        }
        let recorder: MediaRecorder;
        try {
            recorder = new this.win.MediaRecorder!(new MediaStream([video, ...audio]), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
        } catch {
            this.release();
            return false;
        }
        this.recorder = recorder;
        this.mime = mime;
        recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) this.chunks.push(ev.data);
        };
        recorder.onerror = (ev) => {
            const err = (ev as Event & { error?: DOMException }).error;
            console.error('screen recording failed:', err ?? ev);
            this.finish(null, err?.message || err?.name || 'encoder error');
        };
        recorder.onstop = () => this.finish(this.collect());
        // The browser's own "Stop sharing" button ends a screen track: finish like Stop does.
        video.addEventListener('ended', () => this.stop());
        recorder.start(1000);
        this.startedAt = Date.now();
        return true;
    }

    /** The share picker's pick, as a video track (null: cancelled / refused). */
    private async screenTrack(): Promise<MediaStreamTrack | null> {
        const devices = this.win.navigator.mediaDevices;
        if (!devices?.getDisplayMedia) return null;
        let display: MediaStream;
        try {
            display = await devices.getDisplayMedia({
                video: { frameRate: 30 },
                audio: false,
                // Chrome hints: offer this tab too.
                selfBrowserSurface: 'include',
                surfaceSwitching: 'include',
            } as DisplayMediaStreamOptions);
        } catch {
            return null; // cancelled, or permission refused
        }
        this.display = display;
        return display.getVideoTracks()[0] ?? null;
    }

    /** A canvas the chart is painted onto every tick, as a video track (null: nothing to draw). */
    private chartTrack(frame: () => CanvasImageSource | null): MediaStreamTrack | null {
        const first = frame();
        if (!first) return null;
        const size = sizeOf(first);
        if (size.width <= 0 || size.height <= 0) return null;
        const canvas = this.win.document.createElement('canvas');
        // Even dimensions: most VP9/H.264 encoders reject odd widths or heights.
        canvas.width = size.width - (size.width % 2) || 2;
        canvas.height = size.height - (size.height % 2) || 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const paint = (source: CanvasImageSource): void => {
            const src = sizeOf(source);
            if (src.width <= 0 || src.height <= 0) return;
            // Contain-fit: the whole chart stays in view whatever its live size is.
            const scale = Math.min(canvas.width / src.width, canvas.height / src.height);
            const w = Math.round(src.width * scale);
            const h = Math.round(src.height * scale);
            ctx.fillStyle = this.opts.background ?? '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(source, Math.round((canvas.width - w) / 2), Math.round((canvas.height - h) / 2), w, h);
        };
        paint(first);
        let stream: MediaStream;
        try {
            stream = canvas.captureStream(CHART_FPS);
        } catch {
            return null;
        }
        this.canvas = canvas;
        this.display = stream; // released like a screen share: its track stops with the recording
        const interval = 1000 / CHART_FPS;
        let last = 0;
        const tick = (now: number): void => {
            if (this.done || !this.canvas) return;
            // Paused: the recorder drops frames anyway — skip the raster work too.
            if (!this.paused && now - last >= interval - 1) {
                last = now;
                const source = frame();
                if (source) paint(source);
            }
            this.raf = this.win.requestAnimationFrame(tick);
        };
        this.raf = this.win.requestAnimationFrame(tick);
        return stream.getVideoTracks()[0] ?? null;
    }

    pause(): void {
        if (this.recorder?.state !== 'recording') return;
        this.recorder.pause();
        this.pausedAt = Date.now();
    }

    resume(): void {
        if (this.recorder?.state !== 'paused') return;
        this.recorder.resume();
        this.pausedTotal += Date.now() - this.pausedAt;
        this.pausedAt = 0;
    }

    /** Stop and hand the finished video to `onFinish`. Safe to call twice. */
    stop(): void {
        if (!this.recorder || this.done) return;
        if (this.recorder.state !== 'inactive') this.recorder.stop();
        else this.finish(this.collect());
    }

    /** Drop the recording without producing a file (shell teardown). */
    discard(): void {
        if (this.done) return;
        this.done = true;
        if (this.recorder) {
            this.recorder.onstop = null;
            this.recorder.onerror = null;
            if (this.recorder.state !== 'inactive') this.recorder.stop();
        }
        this.release();
    }

    private collect(): RecordingResult | null {
        if (this.chunks.length === 0) return null;
        const type = this.mime.split(';')[0] ?? 'video/webm';
        return { blob: new Blob(this.chunks, { type }), extension: type === 'video/mp4' ? 'mp4' : 'webm' };
    }

    private finish(result: RecordingResult | null, error?: string): void {
        if (this.done) return;
        this.done = true;
        this.release();
        this.opts.onFinish(result, error);
    }

    /** Stop the capture (the browser's sharing indicator goes away) and the paint loop. */
    private release(): void {
        if (this.raf) this.win.cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.canvas = null;
        for (const stream of [this.display, this.mic]) {
            for (const track of stream?.getTracks() ?? []) track.stop();
        }
        this.display = null;
        this.mic = null;
        this.audioTracks = [];
        this.chunks = [];
    }
}

/** Download `blob` as `filename` through a temporary object URL. */
export function triggerBlobDownload(doc: Document, blob: Blob, filename: string): void {
    const win = doc.defaultView;
    if (!win) return;
    const url = win.URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    // The save has started by then; free the blob a little later.
    win.setTimeout(() => win.URL.revokeObjectURL(url), 10_000);
}
