import { loadPackageIndex } from './data'
import type { ApiIndexElement, ApiManifest, ApiManifestPackage, ApiPackageIndex } from './types'

/** A namespace of a package, with the namespaces and elements directly inside it. */
export interface NamespaceNode {
  /** Full name, such as `WebFiori\Http\Annotations`. */
  name: string
  /** Last segment, such as `Annotations`. */
  label: string
  children: NamespaceNode[]
  elements: ApiIndexElement[]
}

export type Resolved =
  | { type: 'namespace'; pkg: ApiManifestPackage; index: ApiPackageIndex; tree: NamespaceNode; node: NamespaceNode }
  | { type: 'element'; pkg: ApiManifestPackage; index: ApiPackageIndex; tree: NamespaceNode; node: NamespaceNode; entry: ApiIndexElement }
  | { type: 'notfound' }

/** `WebFiori/Http/Request` to `WebFiori\Http\Request`. */
export function pathToName(path: string): string {
  return path.split('/').filter(Boolean).join('\\')
}

/** The package that owns a name: the one with the longest root namespace that prefixes it. */
export function findPackage(manifest: ApiManifest, name: string): ApiManifestPackage | null {
  let best: ApiManifestPackage | null = null
  for (const p of manifest.packages) {
    const owns = name === p.namespace || name.startsWith(p.namespace + '\\')
    if (owns && (!best || p.namespace.length > best.namespace.length)) {
      best = p
    }
  }
  return best
}

/** Builds the namespace tree of a package. Namespaces without elements of their own are kept. */
export function buildTree(index: ApiPackageIndex): NamespaceNode {
  const root: NamespaceNode = { name: index.namespace, label: index.namespace, children: [], elements: [] }
  const nodes = new Map<string, NamespaceNode>([[root.name, root]])

  function ensure(name: string): NamespaceNode {
    const existing = nodes.get(name)
    if (existing) return existing
    const cut = name.lastIndexOf('\\')
    const parent = ensure(name.slice(0, cut))
    const node: NamespaceNode = { name, label: name.slice(cut + 1), children: [], elements: [] }
    parent.children.push(node)
    nodes.set(name, node)
    return node
  }

  for (const ns of index.namespaces) {
    // A namespace outside the root (a package may declare one) is left out of the tree.
    if (ns.name !== root.name && !ns.name.startsWith(root.name + '\\')) continue
    ensure(ns.name).elements = ns.elements
  }
  const sort = (n: NamespaceNode) => {
    n.children.sort((a, b) => a.label.localeCompare(b.label))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

export function findNode(tree: NamespaceNode, name: string): NamespaceNode | null {
  if (tree.name === name) return tree
  for (const child of tree.children) {
    const found = findNode(child, name)
    if (found) return found
  }
  return null
}

/** Decides whether a path is a namespace, an element, or nothing. */
export async function resolvePath(version: string, manifest: ApiManifest, path: string): Promise<Resolved> {
  const name = pathToName(path)
  const pkg = findPackage(manifest, name)
  if (!pkg) return { type: 'notfound' }

  const index = await loadPackageIndex(version, pkg.slug)
  const tree = buildTree(index)

  const ns = findNode(tree, name)
  if (ns) return { type: 'namespace', pkg, index, tree, node: ns }

  const cut = name.lastIndexOf('\\')
  const parent = findNode(tree, name.slice(0, cut))
  const entry = parent?.elements.find(e => e.name === name.slice(cut + 1))
  if (parent && entry) return { type: 'element', pkg, index, tree, node: parent, entry }
  return { type: 'notfound' }
}
