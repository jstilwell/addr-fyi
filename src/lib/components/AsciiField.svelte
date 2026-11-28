<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import {
		conversation,
		labelSpot,
		network,
		route,
		seeded,
		type Cell,
		type Message,
		type Net,
		type Span
	} from '#lib/ascii-field.js';
	import { cn } from '#lib/utils.js';

	// The night sky behind every page: an ASCII map of a small internet
	// (ascii-field.ts), with packets crossing it hop by hop: TCP handshakes, DNS
	// lookups, pings. Quiet on purpose: the map holds still, packets step at 12
	// frames a second, everything is dimmed under the content column (`calm`,
	// its width in px), and only the map shows when `animate` is off.
	let {
		animate,
		calm = 0,
		class: className
	}: { animate: boolean; calm?: number; class?: string } = $props();

	const FONT = "12px 'JetBrains Mono Variable', ui-monospace, monospace";
	const ROW_PX = 16;
	const FPS = 12;
	const SPEED_PX = 110; // packet speed along the wires, px/s
	const FLOW_EVERY_MS = 2400; // average gap between new conversations
	const MAX_FLOWS = 3;
	const HOPS_PX = [140, 900]; // shortest and longest route worth animating
	const PAUSE_MS = 450; // between a message landing and the reply leaving
	const EASE_MS = 240; // message labels ease in and out
	const FLASH_MS = 700; // a router lights up as a packet lands
	const TRAIL = [0.55, 0.35, 0.2]; // the wire glows behind a packet
	/** The still map: wires, then name tags, then routers on top. */
	const LAYERS = [
		['wires', 0.45],
		['labels', 0.4],
		['nodes', 0.75]
	] as const;

	type Path = { cells: Cell[]; dist: number[] };
	type Flow = {
		ends: [number, number];
		paths: [Path, Path];
		messages: Message[];
		index: number;
		leftAt: number;
	};

	// One map per visit: the same seed redraws the same network after a pause,
	// a reduced-motion change, or a resize back to the same size.
	const seed = Math.floor(Math.random() * 2 ** 32);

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
		const map = document.createElement('canvas'); // the still map, painted once

		let width = 0;
		let height = 0;
		let cols = 0;
		let rows = 0;
		let cellW = 7;
		let net: Net = network(1, 1, seeded(seed));
		let side = 0; // columns of open space either side of the calm column
		let flows: Flow[] = [];
		let flashes: { router: number; at: number }[] = []; // routers a packet just reached
		let nextFlow = 0;

		function setup() {
			const dpr = window.devicePixelRatio || 1;
			({ width, height } = canvas.getBoundingClientRect());
			for (const c of [canvas, map]) {
				c.width = Math.round(width * dpr);
				c.height = Math.round(height * dpr);
			}
			// Resizing a canvas resets its state, so set it all again.
			const m = map.getContext('2d')!;
			for (const c of [ctx!, m]) {
				c.setTransform(dpr, 0, 0, dpr, 0, 0);
				c.font = FONT;
				c.textBaseline = 'top';
			}
			cellW = ctx!.measureText('0').width || 7;
			cols = Math.ceil(width / cellW);
			rows = Math.ceil(height / ROW_PX);
			side = Math.floor((cols - Math.ceil(calmPx / cellW)) / 2);
			net = network(cols, rows, seeded(seed));

			const tint = m.createLinearGradient(0, 0, width, 0);
			tint.addColorStop(0, color('--ansi-red'));
			tint.addColorStop(0.5, color('--ansi-magenta'));
			tint.addColorStop(1, color('--ansi-blue'));
			m.fillStyle = tint;
			for (const [name, alpha] of LAYERS) {
				m.globalAlpha = alpha;
				net[name].forEach((line, r) => {
					if (line.trim()) m.fillText(line, 0, r * ROW_PX);
				});
			}
			flows = [];
			flashes = [];
		}

		/** Cumulative px along a path, so packets cross tall rows as fast as wide columns. */
		function measure(cells: Cell[]): Path {
			const dist = [0];
			for (let i = 1; i < cells.length; i++) {
				dist.push(dist[i - 1] + (cells[i][0] !== cells[i - 1][0] ? cellW : ROW_PX));
			}
			return { cells, dist };
		}

		function spawn(now: number) {
			if (now < nextFlow || flows.length >= MAX_FLOWS) return;
			// Endpoints on screen, and in the side bands when there are any.
			const roomy = side >= 16;
			const ends = net.routers
				.map((router, i) => ({ ...router, i }))
				.filter(({ c, r }) => c >= 0 && c < cols && r >= 0 && r < rows)
				.filter(({ c }) => !roomy || c < side || c >= cols - side);
			if (ends.length < 2) return;
			const a = ends[Math.floor(Math.random() * ends.length)].i;
			const b = ends[Math.floor(Math.random() * ends.length)].i;
			const cells = a === b ? null : route(net, a, b);
			if (!cells) return;
			const there = measure(cells);
			const length = there.dist.at(-1)!;
			if (length < HOPS_PX[0] || length > HOPS_PX[1]) return; // try again next frame
			nextFlow = now + FLOW_EVERY_MS * (0.6 + Math.random() * 0.8);
			flows.push({
				ends: [a, b],
				paths: [there, measure([...cells].reverse())],
				messages: conversation(),
				index: 0,
				leftAt: now
			});
		}

		/**
		 * Draw text at `alpha` over the map, erasing what's under it (plus `pad`
		 * cells either side) to the same strength.
		 */
		function stamp(text: string, c: number, r: number, alpha: number, pad = 0) {
			const [x, y] = [c * cellW, r * ROW_PX];
			ctx!.globalCompositeOperation = 'destination-out';
			ctx!.globalAlpha = alpha;
			ctx!.fillRect(x - pad * cellW, y, (text.length + 2 * pad) * cellW, ROW_PX);
			ctx!.globalCompositeOperation = 'source-over';
			ctx!.fillText(text, x, y);
		}

		const glyphAt = ([c, r]: Cell) => {
			const node = net.nodes[r]?.[c] ?? ' ';
			return node !== ' ' ? node : (net.wires[r]?.[c] ?? ' ');
		};

		function draw(now: number) {
			ctx!.globalAlpha = 1;
			ctx!.clearRect(0, 0, width, height);
			ctx!.drawImage(map, 0, 0, width, height);
			if (!running) return;

			ctx!.fillStyle = color('--foreground');
			const labelled = side >= 16; // no message labels behind the tools on phones
			const taken: Span[] = []; // labels already placed this frame
			for (const flow of flows) {
				const message = flow.messages[flow.index];
				const t = now - flow.leftAt;
				if (t < 0) continue; // waiting to reply
				const { cells, dist } = flow.paths[message.back ? 1 : 0];
				const total = dist.at(-1)!;
				const d = (t / 1000) * SPEED_PX;
				if (d >= total) {
					// Landed: light the router up and send the reply.
					flashes.push({ router: flow.ends[message.back ? 0 : 1], at: now });
					flow.index++;
					flow.leftAt = now + PAUSE_MS;
					continue;
				}
				let head = 0;
				while (head + 1 < dist.length && dist[head + 1] <= d) head++;

				TRAIL.forEach((alpha, k) => {
					const cell = cells[head - 1 - k];
					if (!cell) return;
					ctx!.globalAlpha = alpha;
					ctx!.fillText(glyphAt(cell), cell[0] * cellW, cell[1] * ROW_PX);
				});
				const [hc, hr] = cells[head];
				stamp('*', hc, hr, 1);

				if (labelled) {
					const strength = Math.min(1, t / EASE_MS, ((total - d) / SPEED_PX) * (1000 / EASE_MS));
					// Skipped for a step when every spot is taken; it reappears once clear.
					const spot = labelSpot(net, taken, message.text, hc, hr);
					if (spot) stamp(message.text, spot[0], spot[1], strength, 1);
				}
			}
			flows = flows.filter((flow) => flow.index < flow.messages.length);

			flashes = flashes.filter(({ at }) => now - at < FLASH_MS);
			for (const { router, at } of flashes) {
				const fade = 1 - (now - at) / FLASH_MS;
				stamp('@', net.routers[router].c, net.routers[router].r, fade);
			}
			ctx!.globalAlpha = 1;
		}

		let raf = 0;
		let last = performance.now();
		const tick = (now: number) => {
			raf = requestAnimationFrame(tick);
			if (now - last < 1000 / FPS) return;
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
