import { getAuthClaims } from './supabase/server'

// Only the accounts explicitly enabled by the operator can use the provider.
export async function visionEnabled() {
  if (!process.env.SALE_VISION_URL || !process.env.SALE_VISION_MODEL) return false
  const claims = await getAuthClaims()
  return !!claims?.sub && !!process.env.SALE_VISION_USERS?.split(',').some((id) => id.trim() === claims.sub)
}
