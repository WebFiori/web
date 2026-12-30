import type { ApiElement, ApiManifest, ApiPackageIndex } from './types'

const DATA_ROOT = '/api-data'

// The version comes from the URL, so it is checked before it becomes part of a path.
// It is `latest`, a release line, or the same for an add-on: `addons/<slug>/<version>`.
const VERSION_PATTERN = /^(?:addons\/[a-z0-9-]+\/)?[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * The key of the data a route shows, which is also the path below /api and /api-data:
 * `latest` for the framework and its libraries, `addons/<slug>/latest` for an add-on.
 */
export function apiKey(params: Record<string, unknown>): string {
  const version = String(params.version ?? 'latest')
  return params.slug ? `addons/${String(params.slug)}/${version}` : version
}

const SLUG_PATTERN = /^[a-z0-9-]+$/
const NAME_SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/

const manifests = new Map<string, Promise<ApiManifest>>()
const packageIndexes = new Map<string, Promise<ApiPackageIndex>>()
const elements = new Map<string, Promise<ApiElement>>()

function cached<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let result = cache.get(key)
  if (!result) {
    result = load()
    // A failed load is not cached, so a retry can succeed.
    result.catch(() => cache.delete(key))
    cache.set(key, result)
  }
  return result
}

/** Turns a PHP namespace such as `WebFiori\Http` into a URL path, `WebFiori/Http`. */
export function namespaceToPath(namespace: string): string {
  return namespace.replace(/^\\+/, '').split('\\').join('/')
}

/** Loads the manifest of a version (`latest` or a release line). Results are cached. */
export function loadManifest(version: string): Promise<ApiManifest> {
  if (!VERSION_PATTERN.test(version)) {
    return Promise.reject(new Error(`Invalid API version: ${version}`))
  }
  return cached(manifests, version, () => fetchJson<ApiManifest>(`${DATA_ROOT}/${version}/manifest.json`))
}

/** Loads the index (namespaces and element summaries) of one package. */
export function loadPackageIndex(version: string, slug: string): Promise<ApiPackageIndex> {
  if (!VERSION_PATTERN.test(version) || !SLUG_PATTERN.test(slug)) {
    return Promise.reject(new Error(`Invalid package: ${version}/${slug}`))
  }
  return cached(packageIndexes, `${version}/${slug}`, () =>
    fetchJson<ApiPackageIndex>(`${DATA_ROOT}/${version}/packages/${slug}.json`))
}

/** Loads one class, interface, trait or enum by its fully qualified name. */
export function loadElement(version: string, name: string): Promise<ApiElement> {
  const segments = name.replace(/^\\+/, '').split('\\')
  if (!VERSION_PATTERN.test(version) || !segments.every(s => NAME_SEGMENT.test(s))) {
    return Promise.reject(new Error(`Invalid element: ${version}/${name}`))
  }
  return cached(elements, `${version}/${segments.join('/')}`, () =>
    fetchJson<ApiElement>(`${DATA_ROOT}/${version}/elements/${segments.join('/')}.json`))
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  const type = response.headers.get('content-type') ?? ''
  // The host answers unknown paths with index.html and status 200, so the type is
  // checked as well as the status.
  if (!response.ok || !type.includes('json')) {
    throw new Error(`Not found: ${url}`)
  }
  return response.json() as Promise<T>
}
