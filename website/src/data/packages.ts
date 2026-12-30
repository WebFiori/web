import data from './packages.json'

export type PackageKind = 'framework' | 'standard' | 'addon'

export interface WebFioriPackage {
  /** Short identifier, unique across packages. */
  slug: string
  /** Display name. */
  name: string
  /** Composer/Packagist package name. */
  composer: string
  /** GitHub repository, as `Owner/name`. */
  repo: string
  /** Root PHP namespace. */
  namespace: string
  /**
   * `framework` and `standard` packages are documented under the framework version.
   * `addon` packages have their own release cycle.
   */
  kind: PackageKind
  group: string
  description: string
}

export const packages = data as WebFioriPackage[]

export const standardLibraries = packages.filter(p => p.kind === 'standard')
export const addons = packages.filter(p => p.kind === 'addon')
