// The ASCII night sky behind every page: slowly shifting terrain drawn as
// topographic contour lines over a faint coordinate grid, with hex digits
// surfacing where the ground rises highest. Pure functions, so the shapes are
// testable; AsciiField.svelte draws them.

/** Contour levels per unit of height; more bands mean denser lines. */
const BANDS = 1.7;
/** Every fourth contour is an index contour, drawn brighter, like a survey map. */
const INDEX_EVERY = 4;
/** Heights above this fill with hex digits: data surfacing on the peaks. */
const PEAK = 2.05;
/** Grid crosshairs every this many columns and rows. */
const GRID_COLS = 8;
const GRID_ROWS = 4;
const HEX = '0123456789abcdef';

/** Terrain height at (x, y) in field units at time t (seconds), roughly -2.6..2.6. */
export function height(x: number, y: number, t: number): number {
	// Domain warp: bend each sine wave by the other axis so contours curl
	// organically instead of tiling like a plasma.
	const wx = x + 0.55 * Math.sin(y * 1.3 + t * 0.11);
	const wy = y + 0.55 * Math.sin(x * 1.1 - t * 0.09);
	return (
		Math.sin(wx * 1.7 + t * 0.07) +
		Math.sin(wy * 1.9 - t * 0.05) +
		0.6 * Math.sin((wx - wy) * 1.3 + t * 0.04)
	);
}

/**
 * The glyph for a contour crossing a cell. The line runs perpendicular to the
 * height gradient (gx, gy), in screen space with y pointing down.
 */
export function contourGlyph(gx: number, gy: number): string {
	const angle = Math.atan2(gy, gx);
	const folded = angle < 0 ? angle + Math.PI : angle; // a line has no direction
	return ['|', '/', '-', '\\'][Math.round(folded / (Math.PI / 4)) % 4];
}

/** A stable hex digit for a cell, so peaks reveal data rather than flicker. */
function hexAt(c: number, r: number): string {
	// Integer hash with a murmur-style finaliser; a plain xor repeats visibly.
	let h = Math.imul(c, 0x27d4eb2d) ^ Math.imul(r, 0x165667b1);
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
	h ^= h >>> 13;
	return HEX[h & 15];
}

/** One frame as row strings per brightness layer, blank (spaces) elsewhere. */
export type Frame = { faint: string[]; lines: string[]; index: string[] };

/**
 * Render the field for a grid of `cols` x `rows` cells, each `cellW` x `cellH`
 * pixels, at time `t`. `scale` converts pixels to field units, so the terrain
 * keeps its size whatever the font.
 */
export function frame(
	cols: number,
	rows: number,
	cellW: number,
	cellH: number,
	t: number,
	scale = 1 / 170
): Frame {
	// Heights at cell centres, with a one-cell border for the gradients.
	const w = cols + 2;
	const h = new Float32Array(w * (rows + 2));
	for (let r = 0; r < rows + 2; r++) {
		for (let c = 0; c < w; c++) {
			h[r * w + c] = height((c - 0.5) * cellW * scale, (r - 0.5) * cellH * scale, t);
		}
	}
	const at = (c: number, r: number) => h[(r + 1) * w + c + 1];
	const band = (v: number) => Math.floor(v * BANDS);

	const faint: string[] = [];
	const lines: string[] = [];
	const index: string[] = [];
	for (let r = 0; r < rows; r++) {
		const f = new Array<string>(cols).fill(' ');
		const l = new Array<string>(cols).fill(' ');
		const x = new Array<string>(cols).fill(' ');
		for (let c = 0; c < cols; c++) {
			const v = at(c, r);
			const b = band(v);
			const right = band(at(c + 1, r));
			const down = band(at(c, r + 1));
			if (b !== right || b !== down) {
				// A contour crosses this cell; slope its glyph along the line.
				const glyph = contourGlyph(
					(at(c + 1, r) - at(c - 1, r)) / cellW,
					(at(c, r + 1) - at(c, r - 1)) / cellH
				);
				const level = Math.max(b, right, down);
				(level % INDEX_EVERY === 0 ? x : l)[c] = glyph;
			} else if (v > PEAK) {
				f[c] = hexAt(c, r);
			} else if (c % GRID_COLS === 0 && r % GRID_ROWS === 0) {
				f[c] = '+';
			}
		}
		faint.push(f.join(''));
		lines.push(l.join(''));
		index.push(x.join(''));
	}
	return { faint, lines, index };
}

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const int = (below: number) => Math.floor(Math.random() * below);
const hex4 = () => int(0x10000).toString(16);

/** A random scrap of network traffic for the field to surface: an address, an ASN, a flag. */
export function scrap(): string {
	return pick([
		() => `${int(224)}.${int(256)}.${int(256)}.${int(256)}`,
		() => `2001:db8:${hex4()}::${hex4()}`,
		() => `AS${1 + int(65000)}`,
		() => `${int(224)}.${int(256)}.0.0/${pick([16, 20, 24])}`,
		() => `${pick(['SYN', 'SYN-ACK', 'ACK', 'FIN', 'RST'])} :${pick([22, 25, 53, 80, 443, 853])}`,
		() => `ttl=${pick([52, 57, 64, 117, 128, 255])} rtt=${1 + int(180)}ms`,
		() => `${pick(['A', 'AAAA', 'MX', 'TXT', 'PTR', 'NS'])} NOERROR`,
		() => `0x${int(0x100000000).toString(16).padStart(8, '0')}`
	])();
}
