/**
 * One church colour in, a readable theme out. Shared by the server, which puts
 * the theme on the page, and the settings screen, which previews it.
 */

/** Kingdom Gold. Stored, it means the church has not picked a colour. */
export const VBS_COLOUR = "#E8B847";

const MIN_TEXT_CONTRAST = 4.5;
const MIN_FOCUS_CONTRAST = 3;
/** Less than this and a hover does not look like a change. */
const MIN_HOVER_CHANGE = 1.1;
const HOVER_DARKEN = 0.15;
/** Bright colours are near white already, so they need a bigger step. */
const HOVER_LIGHTEN = 0.3;
const FOCUS_STEP = 0.1;

const BLACK = "#000000";
export const WHITE = "#FFFFFF";
/** In order of preference. Black or white always passes, so one of these does. */
const TEXT_COLOURS = ["#0D1B2E", WHITE, BLACK];
/** The darkest surface a focus ring is drawn on. */
const DARKEST_SURFACE = "#F5EED8";

/** `#RRGGBB` in capitals, or null for anything else. The # may be left off. */
export function parseColour(value: string): string | null {
  const [, digits] = /^#?([0-9a-f]{6})$/i.exec(value.trim()) ?? [];
  return digits ? `#${digits.toUpperCase()}` : null;
}

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** WCAG 2 relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex)
    .map((channel) => channel / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function mix(hex: string, into: string, amount: number): string {
  const target = channels(into);
  const mixed = channels(hex).map((channel, i) => Math.round(channel + (target[i] - channel) * amount));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const textOn = (colour: string) =>
  TEXT_COLOURS.find((text) => contrast(colour, text) >= MIN_TEXT_CONTRAST) ?? BLACK;

/** Darker, unless that hides the text or cannot be seen. Then lighter. */
function hoverOf(colour: string, text: string): string {
  const darker = mix(colour, BLACK, HOVER_DARKEN);
  const works = contrast(darker, text) >= MIN_TEXT_CONTRAST && contrast(darker, colour) >= MIN_HOVER_CHANGE;
  return works ? darker : mix(colour, WHITE, HOVER_LIGHTEN);
}

const focusOf = (colour: string): string =>
  contrast(colour, DARKEST_SURFACE) >= MIN_FOCUS_CONTRAST ? colour : focusOf(mix(colour, BLACK, FOCUS_STEP));

export type Theme = Record<`--${string}`, string>;

/** Every name the brand kit gives the main colour and what goes with it. */
export function themeFor(colour: string): Theme {
  const text = textOn(colour);
  const hover = hoverOf(colour, text);
  const focus = focusOf(colour);
  return {
    "--st-primary": colour,
    "--primary": colour,
    "--st-primaryFg": text,
    "--primary-fg": text,
    "--st-fg-on-primary": text,
    "--fg-on-primary": text,
    "--st-primary-hover": hover,
    "--primary-hover": hover,
    "--st-focusRing": focus,
    "--focus-ring": focus,
  };
}

/** What a stored colour adds to the page. Nothing, when the church has not picked one. */
export function churchTheme(stored: string): Theme {
  const colour = parseColour(stored);
  return !colour || colour === VBS_COLOUR ? {} : themeFor(colour);
}
