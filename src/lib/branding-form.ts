import "server-only";
import { z } from "zod";
import { VBS_COLOUR, parseColour } from "./brand-colour";
import {
  MAX_NAME_LENGTH,
  MAX_SITE_NAME_LENGTH,
  MAX_URL_LENGTH,
} from "./constants";
import { validateImageMagicBytes } from "./image-validation";
import { MAX_LOGO_LENGTH, pictureIn } from "./logo";

/** Longer than anybody needs: text saved before there was a limit must still save. */
const MAX_LONG_TEXT = 5000;

const optional = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or less`)
    .transform((value) => value || null);

/** These become links on public pages, so `javascript:` and the like are refused. */
export function isWebAddress(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

const webAddress = (label: string) =>
  optional(label, MAX_URL_LENGTH).refine(
    (value) => !value || isWebAddress(value),
    `${label} must be a web address that starts with https://`
  );

function isSmallPicture(value: string): boolean {
  if (value.length > MAX_LOGO_LENGTH) return false;
  const picture = pictureIn(value);
  return picture !== null && validateImageMagicBytes(Buffer.from(picture.base64, "base64"), picture.type);
}

const schema = z.object({
  siteName: z
    .string()
    .trim()
    .min(1, "Site name is required")
    .max(MAX_SITE_NAME_LENGTH, `Site name must be ${MAX_SITE_NAME_LENGTH} characters or less`),
  primaryColor: z
    .string()
    .transform((value) => (value.trim() ? parseColour(value) : VBS_COLOUR))
    .refine((value): value is string => value !== null, "Church colour must look like #1D4ED8"),
  // Only sent when it was changed. Empty takes the logo away.
  logoUrl: z
    .string()
    .transform((value) => value || null)
    .refine((value) => !value || isSmallPicture(value), "That logo could not be used. Try a PNG or JPG")
    .optional(),
  churchName: optional("Church name", MAX_NAME_LENGTH),
  churchAddress: optional("Street address", MAX_NAME_LENGTH),
  churchCity: optional("City", MAX_NAME_LENGTH),
  churchState: optional("State", MAX_NAME_LENGTH),
  churchZip: optional("ZIP code", MAX_NAME_LENGTH),
  churchPhone: optional("Phone number", MAX_NAME_LENGTH),
  churchEmail: optional("Email address", MAX_NAME_LENGTH).refine(
    (value) => !value || z.string().email().safeParse(value).success,
    "Email address does not look right"
  ),
  churchWebsite: webAddress("Website"),
  tagline: optional("Tagline", MAX_NAME_LENGTH),
  welcomeMessage: optional("Welcome message", MAX_LONG_TEXT),
  footerText: optional("Footer text", MAX_LONG_TEXT),
  facebookUrl: webAddress("Facebook"),
  instagramUrl: webAddress("Instagram"),
  youtubeUrl: webAddress("YouTube"),
});

export type BrandingInput = z.infer<typeof schema>;

export function parseBranding(form: FormData): { data: BrandingInput } | { errors: string[] } {
  const result = schema.safeParse(Object.fromEntries(form));
  return result.success ? { data: result.data } : { errors: result.error.issues.map((issue) => issue.message) };
}
