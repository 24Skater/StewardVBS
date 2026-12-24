import { NextResponse } from 'next/server'
import { AppError } from './errors'

/** An AppError keeps its status and message. Anything else is a 500 that says only `fallback`. */
export function errorResponse(error: unknown, fallback: string): NextResponse {
  if (error instanceof AppError && error.statusCode < 500) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode })
  }
  return NextResponse.json({ error: fallback }, { status: 500 })
}
