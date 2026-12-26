import { NextResponse } from "next/server";
import { getSettings } from "@/lib/settings";
import { pictureIn } from "@/lib/logo";

export const dynamic = "force-dynamic";

/**
 * The church's logo as the browser icon. At its own address a browser fetches it
 * once; written into the page, it would be sent again with every page. Public,
 * because the sign-in page shows it too. The address carries a version, so it
 * can be kept.
 */
export async function GET(): Promise<NextResponse> {
  const { logoUrl } = await getSettings();
  const picture = logoUrl && pictureIn(logoUrl);
  if (!picture) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return new NextResponse(Buffer.from(picture.base64, "base64"), {
    headers: { "Content-Type": picture.type, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
