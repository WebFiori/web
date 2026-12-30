/** Shapes of the JSON written by bin/build-api.php (ADR-0068). */

export interface ApiCoverage {
  elements: number
  elementsWithSummary: number
  publicMembers: number
  publicMembersWithSummary: number
}

export interface ApiManifestPackage {
  slug: string
  name: string
  composer: string
  kind: 'framework' | 'standard' | 'addon'
  namespace: string
  /** The version Composer resolved for the framework release. */
  version: string
  elements: number
  coverage: ApiCoverage
}

export interface ApiManifest {
  frameworkVersion: string | null
  releaseLine: string | null
  generatedAt: string
  packages: ApiManifestPackage[]
}
