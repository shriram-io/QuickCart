import type { StoreInfo } from '../types/shopping'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Extracts a store slug or UUID from:
 * - A full URL containing `?store=<code-or-id>`
 * - A deep link like `quickcart://store/<code-or-id>`
 * - A raw slug (e.g., `quickcart-demo-market`) or store UUID
 */
export function parseStoreEntryInput(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  // Handle full HTTP(S) URLs with ?store=...
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsedUrl = new URL(trimmed)
      const queryStore = parsedUrl.searchParams.get('store')
      if (queryStore && queryStore.trim()) {
        return queryStore.trim().toLowerCase()
      }
      const pathSegments = parsedUrl.pathname.split('/').filter(Boolean)
      const lastSegment = pathSegments[pathSegments.length - 1]
      return lastSegment ? lastSegment.trim().toLowerCase() : null
    } catch {
      return null
    }
  }

  // Handle custom deep-link scheme quickcart://store/<slug-or-id>
  const schemeMatch = trimmed.match(/^quickcart:\/\/store\/([^/?#]+)/i)
  if (schemeMatch && schemeMatch[1]) {
    return decodeURIComponent(schemeMatch[1]).trim().toLowerCase()
  }

  // Handle query-string fragment like ?store=demo-mart or store=demo-mart
  const queryMatch = trimmed.match(/(?:^\?|^)store=([^&#]+)/i)
  if (queryMatch && queryMatch[1]) {
    return decodeURIComponent(queryMatch[1]).trim().toLowerCase()
  }

  return trimmed.toLowerCase()
}

export function resolveStoreFromCode(
  stores: StoreInfo[],
  rawInput: string,
): StoreInfo | null {
  const normalized = parseStoreEntryInput(rawInput)
  if (!normalized) return null

  if (UUID_REGEX.test(normalized)) {
    return (
      stores.find(store => store.id.toLowerCase() === normalized) ?? null
    )
  }

  return (
    stores.find(store => store.slug.toLowerCase() === normalized) ?? null
  )
}

export function buildStoreEntryUrl(origin: string, storeSlug: string): string {
  const base = origin.replace(/\/+$/, '')
  return `${base}/?store=${encodeURIComponent(storeSlug)}`
}
