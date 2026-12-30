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
  /** The release date of that version, `YYYY-MM-DD`. */
  released: string | null
  elements: number
  coverage: ApiCoverage
}

/** A package namespace that types are linked to, and the page path its classes live under. */
export interface ApiRoot {
  namespace: string
  base: string
}

export interface ApiManifest {
  frameworkVersion: string | null
  releaseLine: string | null
  generatedAt: string
  packages: ApiManifestPackage[]
}

export type ApiElementKind = 'class' | 'interface' | 'trait' | 'enum'

/** An entry of a package index: enough to list an element without loading it. */
export interface ApiIndexElement {
  name: string
  kind: ApiElementKind
  summary: string
  deprecated: boolean
  abstract: boolean
}

export interface ApiIndexNamespace {
  name: string
  elements: ApiIndexElement[]
}

export interface ApiPackageIndex {
  slug: string
  name: string
  composer: string
  kind: 'framework' | 'standard' | 'addon'
  namespace: string
  version: string
  namespaces: ApiIndexNamespace[]
}

export interface ApiDeprecated {
  description: string
}

export interface ApiDoc {
  summary: string
  description: string
  deprecated: ApiDeprecated | null
  see: string[]
}

export interface ApiAttribute {
  name: string
  arguments: { name: string | null; value: string }[]
}

/** A reference to another element. `documented` is false for built-in or external types. */
export interface ApiRef {
  name: string
  documented?: boolean
}

export interface ApiParam {
  name: string
  type: string | null
  default: string | null
  variadic: boolean
  byReference: boolean
  description: string
}

export interface ApiMethod extends ApiDoc {
  name: string
  visibility: string
  static: boolean
  abstract: boolean
  final: boolean
  params: ApiParam[]
  returnType: string | null
  returnTypeIsNative: boolean
  returnDescription: string
  throws: { type: string; description: string }[]
  attributes: ApiAttribute[]
  line: number
}

export interface ApiProperty extends ApiDoc {
  name: string
  type: string | null
  default: string | null
  visibility: string
  static: boolean
  readonly: boolean
  attributes: ApiAttribute[]
}

export interface ApiConstant extends ApiDoc {
  name: string
  value: string | null
  type: string | null
  visibility: string
  final: boolean
  attributes: ApiAttribute[]
}

export interface ApiCase extends ApiDoc {
  name: string
  value: string | null
}

export interface ApiElement extends ApiDoc {
  kind: ApiElementKind
  name: string
  shortName: string
  namespace: string
  package: string
  file: string
  line: number
  attributes: ApiAttribute[]
  abstract?: boolean
  final?: boolean
  readonly?: boolean
  backedType?: string | null
  extends?: ApiRef[]
  implements?: ApiRef[]
  uses?: ApiRef[]
  extendedBy: string[]
  implementedBy: string[]
  usedBy: string[]
  cases?: ApiCase[]
  constants: ApiConstant[]
  properties: ApiProperty[]
  methods: ApiMethod[]
}

export type ApiSearchKind = ApiElementKind | 'namespace' | 'method' | 'property' | 'constant' | 'case'

/** One entry of a package's search index. */
export interface ApiSearchEntry {
  kind: ApiSearchKind
  name: string
  /** The namespace above a namespace or element, or the element that holds a member. */
  parent: string
  summary: string
  deprecated: boolean
}
