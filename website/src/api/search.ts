import { loadManifest } from './data'
import { namePath } from './group'
import type { ApiSearchEntry, ApiSearchKind } from './types'

const DATA_ROOT = '/api-data'
const MEMBER_ANCHORS: Partial<Record<ApiSearchKind, string>> = {
  method: 'method',
  property: 'property',
  constant: 'constant',
  case: 'case',
}

export interface SearchHit {
  entry: ApiSearchEntry
  /** The route of the page, with an anchor for a member. */
  to: string
  score: number
}

const indexes = new Map<string, Promise<ApiSearchEntry[]>>()

/** Loads the search entries of every package of a version. Results are cached. */
export function loadSearchIndex(version: string): Promise<ApiSearchEntry[]> {
  let result = indexes.get(version)
  if (!result) {
    result = (async () => {
      const manifest = await loadManifest(version)
      const parts = await Promise.all(manifest.packages.map(async p => {
        const response = await fetch(`${DATA_ROOT}/${version}/search/${p.slug}.json`, { headers: { Accept: 'application/json' } })
        if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
          throw new Error(`Search index of ${p.slug} not found`)
        }
        return response.json() as Promise<ApiSearchEntry[]>
      }))
      return parts.flat()
    })()
    // A failed load is not cached, so a retry can succeed.
    result.catch(() => indexes.delete(version))
    indexes.set(version, result)
  }
  return result
}

/** The full name of an entry, such as `WebFiori\Http\Request` or `WebFiori\Http\Request::getHeader`. */
export function entryTitle(e: ApiSearchEntry): string {
  if (e.kind in MEMBER_ANCHORS) return `${e.parent}::${e.name}`
  return e.parent ? `${e.parent}\\${e.name}` : e.name
}

export function entryRoute(version: string, e: ApiSearchEntry): string {
  const anchor = MEMBER_ANCHORS[e.kind]
  if (anchor) return `/api/${version}/${namePath(e.parent)}#${anchor}-${e.name}`
  return `/api/${version}/${namePath(e.parent ? `${e.parent}\\${e.name}` : e.name)}`
}

const KIND_WEIGHT: Record<ApiSearchKind, number> = {
  class: 8, interface: 8, trait: 8, enum: 8, namespace: 4, method: 0, property: -1, constant: -1, case: -1,
}

function words(name: string): string[] {
  return name.split(/(?=[A-Z][a-z])|_|(?<=[a-z0-9])(?=[A-Z])/).map(w => w.toLowerCase()).filter(Boolean)
}

function score(entry: ApiSearchEntry, q: string, qualified: boolean): number {
  const name = entry.name.toLowerCase()
  let s = 0
  if (name === q) s = 100
  else if (name.startsWith(q)) s = 80
  else if (words(entry.name).some(w => w.startsWith(q))) s = 60
  else if (name.includes(q)) s = 40
  else if (qualified && entryTitle(entry).toLowerCase().replace(/::/g, '\\').includes(q)) s = 30
  if (s === 0) return 0
  return s + KIND_WEIGHT[entry.kind] - entry.name.length * 0.05 - (entry.deprecated ? 5 : 0)
}

/**
 * Finds entries for a query. A query with a separator (`Request::getHeader`,
 * `Request.getHeader`, `Http\Request`) is also matched against the full name.
 */
export function searchEntries(entries: ApiSearchEntry[], version: string, query: string, limit = 30): SearchHit[] {
  const q = query.trim().toLowerCase().replace(/::|[./]/g, '\\')
  if (!q) return []
  const qualified = q.includes('\\')
  const hits: SearchHit[] = []
  for (const entry of entries) {
    const s = score(entry, q, qualified)
    if (s > 0) hits.push({ entry, to: entryRoute(version, entry), score: s })
  }
  hits.sort((a, b) => b.score - a.score || entryTitle(a.entry).localeCompare(entryTitle(b.entry)))
  return hits.slice(0, limit)
}
