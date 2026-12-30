import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
export const middleware = (req: NextRequest) => updateSession(req)
export const config = { runtime: 'nodejs', matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|wav)$).*)'] }
