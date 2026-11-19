// sRGB/OKLCH conversion and WCAG contrast helpers for courseColors.ts

export type RGB = [number, number, number]; // 0-255, gamma-encoded sRGB
export type OKLCH = { l: number; c: number; h: number }; // l 0-1, h in degrees

export const WHITE: RGB = [255, 255, 255];
const AA_NORMAL_TEXT = 4.5;

export function hexToRgb(hex: string): RGB {
	let color = hex.replace('#', '');
	if (color.length === 3) {
		color = color
			.split('')
			.map((ch) => ch + ch)
			.join('');
	}
	return [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16)) as RGB;
}

export function rgbToHex([r, g, b]: RGB): string {
	const toHex = (v: number) =>
		Math.round(Math.min(255, Math.max(0, v)))
			.toString(16)
			.padStart(2, '0');
	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const toLinear = (v: number) => {
	const c = v / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) =>
	255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** WCAG 2.x relative luminance. */
export function relativeLuminance(rgb: RGB): number {
	const [r, g, b] = rgb.map(toLinear);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two colors. */
export function contrastRatio(a: RGB, b: RGB): number {
	const [high, low] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
	return (high + 0.05) / (low + 0.05);
}

/**
 * APCA lightness contrast (Lc) of `text` on `background`, APCA-W3 0.0.98G-4g constants.
 * Positive for dark text on a light background, negative for light text on dark. A secondary
 * check next to WCAG 2 contrastRatio (the legal AA test); see https://git.apcacontrast.com/.
 */
export function apcaContrast(text: RGB, background: RGB): number {
	const screenY = ([r, g, b]: RGB) =>
		0.2126729 * (r / 255) ** 2.4 + 0.7151522 * (g / 255) ** 2.4 + 0.072175 * (b / 255) ** 2.4;
	const softClamp = (y: number) => (y > 0.022 ? y : y + (0.022 - y) ** 1.414);
	const textY = softClamp(screenY(text));
	const backgroundY = softClamp(screenY(background));
	if (Math.abs(backgroundY - textY) < 0.0005) {
		return 0;
	}
	if (backgroundY > textY) {
		const c = (backgroundY ** 0.56 - textY ** 0.57) * 1.14;
		return c < 0.1 ? 0 : (c - 0.027) * 100;
	}
	const c = (backgroundY ** 0.65 - textY ** 0.62) * 1.14;
	return c > -0.1 ? 0 : (c + 0.027) * 100;
}

export function rgbToOklch(rgb: RGB): OKLCH {
	const [r, g, b] = rgb.map(toLinear);
	const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
	const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
	const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
	const h = (Math.atan2(B, A) * 180) / Math.PI;
	return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h };
}

/** OKLCH to linear sRGB, without clamping (may be out of gamut). */
function oklchToLinear({ l, c, h }: OKLCH): [number, number, number] {
	const hr = (h * Math.PI) / 180;
	const A = c * Math.cos(hr);
	const B = c * Math.sin(hr);
	const l_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
	const m_ = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
	const s_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
	return [
		4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
		-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
		-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
	];
}

const inGamut = (lin: number[]) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/**
 * OKLCH to sRGB. If the color is outside sRGB, chroma is reduced until it fits,
 * so lightness and hue are kept.
 */
export function oklchToRgb(color: OKLCH): RGB {
	let lin = oklchToLinear(color);
	if (!inGamut(lin)) {
		let low = 0;
		let high = color.c;
		for (let i = 0; i < 24; i++) {
			const mid = (low + high) / 2;
			if (inGamut(oklchToLinear({ ...color, c: mid }))) {
				low = mid;
			} else {
				high = mid;
			}
		}
		lin = oklchToLinear({ ...color, c: low });
	}
	return lin.map((v) => fromLinear(Math.min(1, Math.max(0, v)))) as RGB;
}

/** Shift the OKLCH lightness of a color by `delta` (negative darkens). */
export function shiftLightness(rgb: RGB, delta: number): RGB {
	const oklch = rgbToOklch(rgb);
	return oklchToRgb({ ...oklch, l: Math.min(1, Math.max(0, oklch.l + delta)) });
}

/** Scale the OKLCH chroma of a color (0 = gray of the same lightness). */
export function scaleChroma(rgb: RGB, factor: number): RGB {
	const oklch = rgbToOklch(rgb);
	return oklchToRgb({ ...oklch, c: oklch.c * factor });
}

/** `share` of color `a` over color `b` (alpha compositing in gamma-encoded sRGB, as CSS does). */
export function mixRgb(a: RGB, b: RGB, share: number): RGB {
	return a.map((value, index) => value * share + b[index] * (1 - share)) as RGB;
}

/**
 * The smallest OKLCH lightness drop (applied to every color in `colors`) after which
 * white text reaches `target` contrast on all of them. 0 if they already pass.
 */
function darkeningForWhiteText(colors: RGB[], target = AA_NORMAL_TEXT): number {
	const passes = (delta: number) =>
		colors.every((rgb) => contrastRatio(WHITE, shiftLightness(rgb, -delta)) >= target);
	if (passes(0)) {
		return 0;
	}
	let low = 0;
	let high = 1;
	for (let i = 0; i < 30; i++) {
		const mid = (low + high) / 2;
		if (passes(mid)) {
			high = mid;
		} else {
			low = mid;
		}
	}
	return high;
}

/** How much color a dimmed (muted) course keeps: 35% of its chroma. */
const MUTED_CHROMA = 0.35;

export type GradientStops = {
	/** First gradient stop (the color, darkened if needed). */
	base: string;
	/** Second stop: the color 25% of the way to white (the original card), darkened alike. */
	light: string;
	/** OKLCH lightness removed so white text reaches the target; 0 if it already did. */
	darkened: number;
};

/**
 * The original HoagiePlan card gradient for a color (the color to a copy 25% lighter),
 * safe for white text: when white fails `target` on either stop, both stops are darkened
 * by the same OKLCH lightness, just enough. Hue is kept (chroma only drops to stay in
 * sRGB). `muted` uses 35% of the chroma first (dimmed courses).
 */
export function safeGradientStops(
	hex: string,
	options: { target?: number; muted?: boolean } = {}
): GradientStops {
	const target = options.target ?? AA_NORMAL_TEXT;
	let base = hexToRgb(hex);
	let light = base.map((channel) => Math.round(channel + (255 - channel) * 0.25)) as RGB;
	if (options.muted) {
		base = scaleChroma(base, MUTED_CHROMA);
		light = scaleChroma(light, MUTED_CHROMA);
	}
	let darkened = darkeningForWhiteText([base, light], target);
	const stops = (delta: number) =>
		[base, light].map((rgb) => rgbToHex(delta ? shiftLightness(rgb, -delta) : rgb));
	// Rounding to hex can land a hair under the target; darken a touch more until it passes
	while (stops(darkened).some((stop) => contrastRatio(WHITE, hexToRgb(stop)) < target)) {
		darkened += 0.002;
	}
	const [baseHex, lightHex] = stops(darkened);
	return { base: baseHex, light: lightHex, darkened };
}
