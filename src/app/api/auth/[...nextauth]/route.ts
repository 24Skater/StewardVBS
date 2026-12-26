/**
 * NextAuth route handler
 */
import type { NextRequest } from "next/server";
import { handlers } from "@/lib/auth-instance";
import { churchSignIn } from "@/lib/church-callback";

export const GET = (request: NextRequest) => churchSignIn(request, handlers.GET);
export const POST = (request: NextRequest) => churchSignIn(request, handlers.POST);
