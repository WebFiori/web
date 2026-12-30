import type { ApiManifest } from './types'

const DATA_ROOT = '/api-data'

// The version comes from the URL, so it is checked before it becomes part of a path.
const VERSION_PATTERN = /^[A-Za-z0-9._-]+$/

const manifests = new Map<string, Promise<ApiManifest>>()

/** Turns a PHP namespace such as `WebFiori\Http` into a URL path, `WebFiori/Http`. */
export function namespaceToPath(namespace: string): string {
  return namespace.replace(/^\\+/, '').split('\\').join('/')
}

/** Loads the manifest of a version (`latest` or a release line). Results are cached. */
export function loadManifest(version: string): Promise<ApiManifest> {
  if (!VERSION_PATTERN.test(version)) {
    return Promise.reject(new Error(`Invalid API version: ${version}`))
  }
  let result = manifests.get(version)
  if (!result) {
    result = fetchJson<ApiManifest>(`${DATA_ROOT}/${version}/manifest.json`)
    // A failed load is not cached, so a retry can succeed.
    result.catch(() => manifests.delete(version))
    manifests.set(version, result)
  }
  return result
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
