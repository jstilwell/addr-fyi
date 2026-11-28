import { describe, expect, it } from 'vitest';
import { contourGlyph, frame, scrap } from './ascii-field.js';

describe('contourGlyph', () => {
	it('draws the line perpendicular to the slope (screen y points down)', () => {
		expect(contourGlyph(1, 0)).toBe('|'); // rises to the right: a vertical line
		expect(contourGlyph(-1, 0)).toBe('|');
		expect(contourGlyph(0, 1)).toBe('-'); // rises downward: a horizontal line
		expect(contourGlyph(0, -1)).toBe('-');
		expect(contourGlyph(1, 1)).toBe('/'); // rises down-right: runs bottom-left to top-right
		expect(contourGlyph(-1, -1)).toBe('/');
		expect(contourGlyph(-1, 1)).toBe('\\');
		expect(contourGlyph(1, -1)).toBe('\\');
	});
});

describe('frame', () => {
	const f = frame(120, 40, 7.2, 16, 3);

	it('fills every layer with full-width rows', () => {
		for (const layer of [f.faint, f.lines, f.index]) {
			expect(layer).toHaveLength(40);
			for (const row of layer) expect(row).toHaveLength(120);
		}
	});

	it('never puts two glyphs in the same cell across layers', () => {
		for (let r = 0; r < 40; r++) {
			for (let c = 0; c < 120; c++) {
				const used = [f.faint, f.lines, f.index].filter((l) => l[r][c] !== ' ');
				expect(used.length).toBeLessThanOrEqual(1);
			}
		}
	});

	it('draws contours, index contours and the grid with their own glyphs', () => {
		const glyphs = (layer: string[]) => new Set(layer.join('').replaceAll(' ', ''));
		expect([...glyphs(f.lines)].every((g) => '|/-\\'.includes(g))).toBe(true);
		expect(glyphs(f.lines).size).toBeGreaterThan(0);
		expect(glyphs(f.index).size).toBeGreaterThan(0);
		expect([...glyphs(f.faint)].every((g) => '+0123456789abcdef'.includes(g))).toBe(true);
	});

	it('moves with time', () => {
		expect(frame(120, 40, 7.2, 16, 30).lines).not.toEqual(f.lines);
	});
});

describe('scrap', () => {
	it('is short enough to fit a side band', () => {
		for (let i = 0; i < 200; i++) expect(scrap().length).toBeLessThanOrEqual(24);
	});
});
