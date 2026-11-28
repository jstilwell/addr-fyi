<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { frame, scrap } from '#lib/ascii-field.js';
	import { cn } from '#lib/utils.js';

	// The night sky behind every page: ASCII terrain drifting under a coordinate
	// grid (see ascii-field.ts), with scraps of network traffic decoding at the
	// edges. Quiet on purpose: 12 frames a second, dimmed under the content
	// column (`calm`, its width in px), and one still frame when `animate` is off.
	let {
		animate,
		calm = 0,
		class: className
	}: { animate: boolean; calm?: number; class?: string } = $props();

	const FONT = "12px 'JetBrains Mono Variable', ui-monospace, monospace";
	const ROW_PX = 16;
	const FPS = 12;
	const SCRAP_EVERY_MS = 1800; // average gap between scraps
	const MAX_SCRAPS = 4;
	const DECODE_MS = 45; // per character, left to right
	const HOLD_MS = 3200;
	const FADE_MS = 1400;
	const ONSET_MS = 240; // scraps ease in rather than pop into peripheral vision
	const NOISE = '0123456789abcdef:./';
	/** Opacity of each layer, faint grid and hex up to index contours. */
	const LAYERS = [
		['faint', 0.32],
		['lines', 0.55],
		['index', 0.9]
	] as const;

	type Scrap = { text: string; col: number; row: number; born: number };

	// Field time outlives the attachment, so pausing and resuming (or a
	// reduced-motion change) picks the terrain up where it stopped.
	let elapsed = 0;

	// Outside the calm column the field shows in full; over it, at 30%.
	const mask = $derived.by(() => {
		if (!calm) return undefined;
		const [inner, outer] = [calm / 2, calm / 2 + 120];
		const dim = 'rgb(0 0 0 / 0.3)';
		return `linear-gradient(90deg, #000 calc(50% - ${outer}px), ${dim} calc(50% - ${inner}px), ${dim} calc(50% + ${inner}px), #000 calc(50% + ${outer}px))`;
	});

	const field: Attachment<HTMLCanvasElement> = (canvas) => {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		// Read here so toggling either re-runs the attachment.
		const running = animate;
		const calmPx = calm;

		const css = getComputedStyle(document.documentElement);
		const color = (name: string) => css.getPropertyValue(name).trim();

		let width = 0;
		let height = 0;
		let cols = 0;
		let rows = 0;
		let cellW = 7;
		let tint: CanvasGradient | string = '';
		let scraps: Scrap[] = [];
		let nextScrap = 0;

		function setup() {
			const dpr = window.devicePixelRatio || 1;
			({ width, height } = canvas.getBoundingClientRect());
			canvas.width = Math.round(width * dpr);
			canvas.height = Math.round(height * dpr);
			// Resizing the canvas resets its state, so set it all again.
			ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx!.font = FONT;
			ctx!.textBaseline = 'top';
			cellW = ctx!.measureText('0').width || 7;
			cols = Math.ceil(width / cellW);
			rows = Math.ceil(height / ROW_PX);
			const gradient = ctx!.createLinearGradient(0, 0, width, 0);
			gradient.addColorStop(0, color('--ansi-red'));
			gradient.addColorStop(0.5, color('--ansi-magenta'));
			gradient.addColorStop(1, color('--ansi-blue'));
			tint = gradient;
			scraps = [];
		}

		function spawn(now: number) {
			if (now < nextScrap || scraps.length >= MAX_SCRAPS) return;
			nextScrap = now + SCRAP_EVERY_MS * (0.6 + Math.random() * 0.8);
			const text = scrap();
			const span = text.length + 2;
			// Scraps live only in the side bands; narrow screens have none, so the
			// field stays scrap-free behind the tools.
			const side = Math.floor((cols - Math.ceil(calmPx / cellW)) / 2);
			if (side < span + 2) return;
			const col =
				(Math.random() < 0.5 ? 1 : cols - side) + Math.floor(Math.random() * (side - span));
			const row = 1 + Math.floor(Math.random() * Math.max(1, rows - 2));
			if (scraps.some((s) => Math.abs(s.row - row) < 2)) return;
			scraps.push({ text, col, row, born: now });
		}

		function draw(now: number) {
			ctx!.clearRect(0, 0, width, height);
			const layers = frame(cols, rows, cellW, ROW_PX, elapsed);
			ctx!.fillStyle = tint;
			for (const [name, alpha] of LAYERS) {
				ctx!.globalAlpha = alpha;
				layers[name].forEach((line, r) => {
					if (line.trim()) ctx!.fillText(line, 0, r * ROW_PX);
				});
			}

			// Scraps: ease in, scrambled characters settle left to right, hold,
			// then fade. The strip of terrain behind each one fades out and back
			// in with it, so the field never snaps.
			const fg = color('--foreground');
			scraps = scraps.filter((s) => now - s.born < s.text.length * DECODE_MS + HOLD_MS + FADE_MS);
			for (const s of scraps) {
				const age = now - s.born;
				const fadeFrom = s.text.length * DECODE_MS + HOLD_MS;
				const strength = Math.min(age / ONSET_MS, 1, 1 - (age - fadeFrom) / FADE_MS);
				const [x, y] = [s.col * cellW, s.row * ROW_PX];
				ctx!.globalCompositeOperation = 'destination-out';
				ctx!.globalAlpha = strength;
				ctx!.fillRect(x - cellW, y, (s.text.length + 2) * cellW, ROW_PX);
				ctx!.globalCompositeOperation = 'source-over';
				ctx!.globalAlpha = 0.85 * strength;
				ctx!.fillStyle = fg;
				const shown = [...s.text]
					.map((ch, i) =>
						ch === ' ' || age >= (i + 1) * DECODE_MS
							? ch
							: NOISE[Math.floor(Math.random() * NOISE.length)]
					)
					.join('');
				ctx!.fillText(shown, x, y);
			}
			ctx!.globalAlpha = 1;
		}

		let raf = 0;
		let last = performance.now();
		const tick = (now: number) => {
			raf = requestAnimationFrame(tick);
			if (now - last < 1000 / FPS) return;
			// Cap the step so a tab coming back from the background doesn't jump.
			elapsed += Math.min(now - last, 250) / 1000;
			last = now;
			spawn(now);
			draw(now);
		};

		let stopped = false;
		// Resizing a canvas clears it, so always repaint straight away.
		const resize = new ResizeObserver(() => {
			setup();
			draw(performance.now());
		});
		// Measure glyphs in the real font; a fallback font would misalign the grid.
		document.fonts
			.load(FONT)
			.catch(() => {})
			.finally(() => {
				if (stopped) return;
				setup();
				draw(performance.now());
				resize.observe(canvas);
				if (running) {
					last = performance.now();
					raf = requestAnimationFrame(tick);
				}
			});

		return () => {
			stopped = true;
			cancelAnimationFrame(raf);
			resize.disconnect();
		};
	};
</script>

<canvas
	{@attach field}
	aria-hidden="true"
	class={cn('pointer-events-none', className)}
	style:mask-image={mask}
></canvas>
