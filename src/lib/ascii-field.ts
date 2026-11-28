// The ASCII night sky behind every page: a map of a small internet. Routers
// joined by right-angled wires, labelled with addresses and router names, and
// conversations (a TCP handshake, a DNS lookup, a ping) for packets to carry
// across it hop by hop. Pure functions, so the shapes are testable;
// AsciiField.svelte animates them.

export type Cell = [col: number, row: number];
export type Router = { c: number; r: number; links: number[] };
/** A wire from router `a` to router `b`; `cells` excludes both routers. */
export type Link = { a: number; b: number; cells: Cell[] };
/** The map, plus its three layers as row strings (spaces elsewhere). */
export type Net = {
	routers: Router[];
	links: Link[];
	wires: string[];
	nodes: string[];
	labels: string[];
};
export type Message = { text: string; back: boolean };

/** Routers sit one per grid slot of this many columns and rows, jittered. */
const SLOT_COLS = 18;
const SLOT_ROWS = 6;
/** Share of extra links beyond the spanning tree, so routes have choices. */
const EXTRA_LINKS = 0.3;
const LABEL_CHANCE = 0.4;

/** A small seeded generator (mulberry32), so the same seed draws the same map. */
export function seeded(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Step from `from` to `to` one cell at a time, in a Z: along one axis to the
 * midpoint, across, then along again. Returns the cells between the two.
 */
function wire(from: Cell, to: Cell, horizontalFirst: boolean): Cell[] {
	const cells: Cell[] = [];
	let [c, r] = from;
	const goCol = (target: number) => {
		while (c !== target) cells.push([(c += Math.sign(target - c)), r]);
	};
	const goRow = (target: number) => {
		while (r !== target) cells.push([c, (r += Math.sign(target - r))]);
	};
	if (horizontalFirst) {
		goCol(Math.round((from[0] + to[0]) / 2));
		goRow(to[1]);
		goCol(to[0]);
	} else {
		goRow(Math.round((from[1] + to[1]) / 2));
		goCol(to[0]);
		goRow(to[1]);
	}
	cells.pop(); // the last step lands on `to` itself
	return cells;
}

/** The wire glyph for a cell, from the cells before and after it on the wire. */
function wireGlyph(prev: Cell, next: Cell): string {
	if (prev[1] === next[1]) return '-';
	if (prev[0] === next[0]) return '|';
	return '+';
}

const int = (random: () => number, below: number) => Math.floor(random() * below);
const pick = <T>(random: () => number, items: readonly T[]): T => items[int(random, items.length)];

/** A router's name tag: an address, a private ASN, or a backbone-style hostname. */
function routerLabel(random: () => number): string {
	const n = (below: number) => int(random, below);
	return pick(random, [
		() => `10.${n(256)}.${n(256)}.1`,
		() => `192.168.${n(256)}.1`,
		() => `172.${16 + n(16)}.${n(256)}.1`,
		() => `2001:db8:${n(0x10000).toString(16)}::1`,
		() => `AS${64512 + n(1023)}`,
		() =>
			`${pick(random, ['cr', 'br', 'edge', 'gw'])}${1 + n(4)}.${pick(random, ['iad', 'ord', 'atl', 'sjc', 'ams', 'fra', 'lhr', 'nrt'])}${1 + n(3)}`
	])();
}

/** Lay out a network covering `cols` x `rows` cells. Routers near the edges may sit just off it. */
export function network(cols: number, rows: number, random: () => number = Math.random): Net {
	const gx = Math.max(2, Math.ceil(cols / SLOT_COLS));
	const gy = Math.max(2, Math.ceil(rows / SLOT_ROWS));
	const routers: Router[] = [];
	for (let y = 0; y < gy; y++) {
		for (let x = 0; x < gx; x++) {
			routers.push({
				c: x * SLOT_COLS + 2 + int(random, SLOT_COLS - 8),
				r: y * SLOT_ROWS + 1 + int(random, SLOT_ROWS - 3),
				links: []
			});
		}
	}

	// Neighbours on the grid: right and down, so each pair is listed once.
	const pairs: [number, number][] = [];
	for (let i = 0; i < routers.length; i++) {
		if ((i % gx) + 1 < gx) pairs.push([i, i + 1]);
		if (i + gx < routers.length) pairs.push([i, i + gx]);
	}

	// A random spanning tree (every router reachable), then some extra links.
	const joined = new Set<string>();
	const seen = new Set<number>([int(random, routers.length)]);
	const frontier = [...seen];
	while (frontier.length) {
		const at = frontier[frontier.length - 1];
		const open = pairs.filter(([a, b]) => (a === at && !seen.has(b)) || (b === at && !seen.has(a)));
		if (!open.length) {
			frontier.pop();
			continue;
		}
		const [a, b] = pick(random, open);
		const next = a === at ? b : a;
		joined.add(`${a},${b}`);
		seen.add(next);
		frontier.push(next);
	}
	for (const [a, b] of pairs) if (random() < EXTRA_LINKS) joined.add(`${a},${b}`);

	const links: Link[] = [...joined].map((key) => {
		const [a, b] = key.split(',').map(Number);
		const [from, to] = [routers[a], routers[b]];
		// Right-hand neighbours wire across first, lower ones down first.
		return { a, b, cells: wire([from.c, from.r], [to.c, to.r], b === a + 1) };
	});
	links.forEach((link, i) => {
		routers[link.a].links.push(i);
		routers[link.b].links.push(i);
	});

	// Rasterise: wires (crossings become +), then routers, then name tags in
	// free space beside some routers.
	const grid = (fill = ' ') =>
		Array.from({ length: rows }, () => new Array<string>(cols).fill(fill));
	const inside = (c: number, r: number) => c >= 0 && c < cols && r >= 0 && r < rows;
	const wires = grid();
	for (const link of links) {
		const path: Cell[] = [
			[routers[link.a].c, routers[link.a].r],
			...link.cells,
			[routers[link.b].c, routers[link.b].r]
		];
		for (let i = 1; i < path.length - 1; i++) {
			const [c, r] = path[i];
			if (!inside(c, r)) continue;
			const glyph = wireGlyph(path[i - 1], path[i + 1]);
			wires[r][c] = wires[r][c] === ' ' || wires[r][c] === glyph ? glyph : '+';
		}
	}
	const nodes = grid();
	for (const { c, r } of routers) if (inside(c, r)) nodes[r][c] = 'o';

	const labels = grid();
	const free = (c: number, r: number) =>
		inside(c, r) && wires[r][c] === ' ' && nodes[r][c] === ' ' && labels[r][c] === ' ';
	for (const { c, r } of routers) {
		if (!inside(c, r) || random() >= LABEL_CHANCE) continue;
		const text = routerLabel(random);
		// Above-right, below-right, then beside; one blank cell of margin.
		for (const [lc, lr] of [
			[c + 1, r - 1],
			[c + 1, r + 1],
			[c + 2, r]
		]) {
			const span = Array.from({ length: text.length + 2 }, (_, k) => lc - 1 + k);
			if (span.every((k) => free(k, lr))) {
				[...text].forEach((ch, k) => (labels[lr][lc + k] = ch));
				break;
			}
		}
	}

	const join = (layer: string[][]) => layer.map((row) => row.join(''));
	return { routers, links, wires: join(wires), nodes: join(nodes), labels: join(labels) };
}

/**
 * The cells a packet crosses from router `from` to router `to`, both
 * included, by the fewest hops. Null if they aren't connected.
 */
export function route(net: Net, from: number, to: number): Cell[] | null {
	const via = new Map<number, number>([[from, -1]]); // router -> link it was reached by
	const queue = [from];
	while (queue.length && !via.has(to)) {
		const at = queue.shift()!;
		for (const i of net.routers[at].links) {
			const link = net.links[i];
			const next = link.a === at ? link.b : link.a;
			if (via.has(next)) continue;
			via.set(next, i);
			queue.push(next);
		}
	}
	if (!via.has(to)) return null;

	// Walk back from `to`, then lay the hops out forwards.
	const hops: { link: Link; from: number }[] = [];
	for (let at = to; at !== from;) {
		const link = net.links[via.get(at)!];
		const prev = link.a === at ? link.b : link.a;
		hops.unshift({ link, from: prev });
		at = prev;
	}
	const cells: Cell[] = [[net.routers[from].c, net.routers[from].r]];
	for (const { link, from: start } of hops) {
		cells.push(...(link.a === start ? link.cells : [...link.cells].reverse()));
		const end = net.routers[link.a === start ? link.b : link.a];
		cells.push([end.c, end.r]);
	}
	return cells;
}

/** A label's footprint on one row, margin included: columns `from`..`to`. */
export type Span = { row: number; from: number; to: number };

/**
 * Where a packet at (c, r) can show `text`: beside it to the right, or to
 * the left at the right edge, on the row above or else below. Keeps one blank
 * cell clear of router name tags and of the `taken` spans of other packets'
 * labels; adds its own span to `taken`. Null when every spot is blocked.
 */
export function labelSpot(
	net: Net,
	taken: Span[],
	text: string,
	c: number,
	r: number
): Cell | null {
	const cols = net.labels[0]?.length ?? 0;
	const col = c + 2 + text.length < cols ? c + 2 : Math.max(1, c - 1 - text.length);
	for (const row of [r - 1, r + 1]) {
		if (row < 0 || row >= net.labels.length) continue;
		const span = { row, from: col - 1, to: col + text.length };
		const tagged = net.labels[row].slice(Math.max(0, span.from), span.to + 1).trim() !== '';
		const crowded = taken.some((t) => t.row === row && t.from <= span.to && span.from <= t.to);
		if (tagged || crowded) continue;
		taken.push(span);
		return [col, row];
	}
	return null;
}

/** A short exchange for a packet to carry there (`back: false`) and back. */
export function conversation(random: () => number = Math.random): Message[] {
	const there = (text: string): Message => ({ text, back: false });
	const back = (text: string): Message => ({ text, back: true });
	const n = (below: number) => int(random, below);
	return pick(random, [
		() => [there('SYN'), back('SYN-ACK'), there('ACK')],
		() => [there('SYN'), back('SYN-ACK'), there('ACK')],
		() => [there(`${pick(random, ['A', 'AAAA', 'MX'])}? addr.fyi`), back('NOERROR')],
		() => [there(`echo seq=${1 + n(9)}`), back(`reply ttl=${pick(random, [52, 57, 64, 117])}`)],
		() => [there('ClientHello'), back('ServerHello')],
		() => [there('BGP OPEN'), back('KEEPALIVE')],
		() => [there('GET /'), back('200 OK')],
		() => [there('FIN'), back('FIN-ACK'), there('ACK')]
	])();
}
