import { describe, expect, it } from 'vitest';
import { conversation, labelSpot, network, route, seeded, type Span } from './ascii-field.js';

describe('network', () => {
	const net = network(200, 56, seeded(42));

	it('draws every layer at full size', () => {
		for (const layer of [net.wires, net.nodes, net.labels]) {
			expect(layer).toHaveLength(56);
			for (const row of layer) expect(row).toHaveLength(200);
		}
	});

	it('uses wire, router and label glyphs without overlapping', () => {
		expect(new Set(net.wires.join('').replaceAll(' ', ''))).toEqual(new Set(['-', '|', '+']));
		expect(new Set(net.nodes.join('').replaceAll(' ', ''))).toEqual(new Set(['o']));
		for (let r = 0; r < 56; r++) {
			for (let c = 0; c < 200; c++) {
				const used = [net.wires, net.nodes, net.labels].filter((l) => l[r][c] !== ' ');
				expect(used.length).toBeLessThanOrEqual(1);
			}
		}
		expect(net.labels.join('').trim().length).toBeGreaterThan(0);
	});

	it('is the same map for the same seed', () => {
		expect(network(200, 56, seeded(42)).wires).toEqual(net.wires);
		expect(network(200, 56, seeded(7)).wires).not.toEqual(net.wires);
	});

	it('connects every router', () => {
		for (let to = 1; to < net.routers.length; to++) expect(route(net, 0, to)).not.toBeNull();
	});
});

describe('route', () => {
	const net = network(120, 40, seeded(3));
	const last = net.routers.length - 1;
	const cells = route(net, 0, last)!;

	it('runs from router to router', () => {
		expect(cells[0]).toEqual([net.routers[0].c, net.routers[0].r]);
		expect(cells.at(-1)).toEqual([net.routers[last].c, net.routers[last].r]);
	});

	it('moves one cell at a time, never diagonally', () => {
		for (let i = 1; i < cells.length; i++) {
			const [dc, dr] = [cells[i][0] - cells[i - 1][0], cells[i][1] - cells[i - 1][1]];
			expect(Math.abs(dc) + Math.abs(dr)).toBe(1);
		}
	});

	it('follows the wires drawn on the map', () => {
		for (const [c, r] of cells) {
			if (c < 0 || c >= 120 || r < 0 || r >= 40) continue;
			expect(net.wires[r][c] !== ' ' || net.nodes[r][c] === 'o').toBe(true);
		}
	});
});

describe('conversation', () => {
	it('goes there first and alternates direction', () => {
		const random = seeded(1);
		for (let i = 0; i < 50; i++) {
			const messages = conversation(random);
			expect(messages.length).toBeGreaterThanOrEqual(2);
			messages.forEach((m, k) => expect(m.back).toBe(k % 2 === 1));
			for (const m of messages) expect(m.text.length).toBeLessThanOrEqual(16);
		}
	});
});

describe('labelSpot', () => {
	// A bare 40x6 map with one name tag, "10.0.0.1", at columns 20-27 of row 1.
	const net = network(40, 6, seeded(1));
	const blank = ' '.repeat(40);
	const map = {
		...net,
		labels: [blank, blank.slice(0, 20) + '10.0.0.1' + blank.slice(28), blank, blank, blank, blank]
	};

	it('sits above-right of the packet by default', () => {
		expect(labelSpot(map, [], 'SYN', 2, 3)).toEqual([4, 2]);
	});

	it('steps below when a name tag is in the way', () => {
		expect(labelSpot(map, [], 'NOERROR', 14, 2)).toEqual([16, 3]);
	});

	it('keeps clear of labels already placed, margin included', () => {
		const taken: Span[] = [];
		expect(labelSpot(map, taken, 'SYN', 2, 3)).toEqual([4, 2]);
		// ACK at columns 7-9 would touch SYN (4-6) with no blank cell between: goes below.
		expect(labelSpot(map, taken, 'ACK', 5, 3)).toEqual([7, 4]);
		expect(labelSpot(map, taken, 'FIN', 5, 3)).toBeNull(); // both rows now taken
	});

	it('flips to the left at the right edge', () => {
		expect(labelSpot(map, [], 'FIN-ACK', 36, 4)).toEqual([28, 3]);
	});
});
