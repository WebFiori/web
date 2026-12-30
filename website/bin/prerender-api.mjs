#!/usr/bin/env node
/**
 * Prerenders the pages of the API reference (ADR-0068).
 *
 * Runs after `vite build`. For every version in dist/api-data it writes one HTML file
 * per page to dist/api/<version>/<path>/index.html. A file is dist/index.html with
 * its own head tags (title, description, canonical, Open Graph, BreadcrumbList) and
 * plain HTML with crawlable links inside #app. The app replaces that HTML when it
 * starts. It also writes sitemap-api.xml and adds it to the sitemap index.
 *
 * The titles and descriptions must match the ones in src/pages/ApiIndex.vue and
 * src/pages/ApiBrowser.vue, which set them again on client-side navigation.
 *
 * Without dist/api-data there is nothing to do, and the script exits without error.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const SITE_URL = 'https://webfiori.com'

// Raw HTML in a docblock is shown as text, as in src/api/markdown.ts.
const md = new MarkdownIt({ html: false, linkify: true })

const catalog = readJson(path.join(root, 'src/data/packages.json'))

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf-8'))
}

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function clip(text, max = 160) {
  const clean = String(text).replace(/\s+/g, ' ').trim()
  return clean.length > max ? clean.slice(0, max - 1).trimEnd() + '…' : clean
}

function namePath(name) {
  return name.split('\\').join('/')
}

function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

// ---------------------------------------------------------------------------
// Loading the data of a version
// ---------------------------------------------------------------------------

/**
 * Loads the data of one key: a version (`latest`) or an add-on (`addons/ai/latest`).
 * The key is also the path of its pages below /api.
 */
function loadVersion(key) {
  const dir = path.join(dist, 'api-data', ...key.split('/'))
  const manifest = readJson(path.join(dir, 'manifest.json'))
  const packages = []
  const elements = new Map()

  for (const pkg of manifest.packages) {
    const index = readJson(path.join(dir, 'packages', `${pkg.slug}.json`))
    const tree = buildTree(index)
    packages.push({ pkg, index, tree })
    for (const ns of index.namespaces) {
      for (const e of ns.elements) {
        const name = `${ns.name}\\${e.name}`
        elements.set(name, { pkg, data: readJson(path.join(dir, 'elements', `${namePath(name)}.json`)) })
      }
    }
  }
  const base = `/api/${key}`
  return { key, base, manifest, packages, elements, roots: manifest.packages.map(p => ({ namespace: p.namespace, base })) }
}

/** The namespace tree of a package, with the namespaces between the root and the ones that hold elements. */
function buildTree(index) {
  const rootNode = { name: index.namespace, label: index.namespace, children: [], elements: [] }
  const nodes = new Map([[rootNode.name, rootNode]])
  const ensure = (name) => {
    if (nodes.has(name)) return nodes.get(name)
    const cut = name.lastIndexOf('\\')
    const parent = ensure(name.slice(0, cut))
    const node = { name, label: name.slice(cut + 1), children: [], elements: [] }
    parent.children.push(node)
    nodes.set(name, node)
    return node
  }
  for (const ns of index.namespaces) {
    if (ns.name !== rootNode.name && !ns.name.startsWith(rootNode.name + '\\')) continue
    ensure(ns.name).elements = ns.elements
  }
  const sort = (n) => { n.children.sort((a, b) => a.label.localeCompare(b.label)); n.children.forEach(sort) }
  sort(rootNode)
  return rootNode
}

function* walk(node) {
  yield node
  for (const c of node.children) yield* walk(c)
}

// ---------------------------------------------------------------------------
// Rendering the body
// ---------------------------------------------------------------------------

const NAME = /\\?[A-Za-z_][A-Za-z0-9_]*(?:\\[A-Za-z_][A-Za-z0-9_]*)*/g

/** A type as HTML. Names of documented classes are links, as in ApiType.vue. */
function typeHtml(type, ctx) {
  if (!type) return ''
  let out = ''
  let last = 0
  for (const m of type.matchAll(NAME)) {
    out += esc(type.slice(last, m.index))
    const full = m[0].replace(/^\\/, '')
    const short = full.slice(full.lastIndexOf('\\') + 1)
    const owner = full.includes('\\') ? ctx.roots.find(r => full === r.namespace || full.startsWith(r.namespace + '\\')) : undefined
    out += owner
      ? `<a href="${owner.base}/${namePath(full)}" title="${esc(full)}">${esc(short)}</a>`
      : esc(short)
    last = m.index + m[0].length
  }
  return out + esc(type.slice(last))
}

function attributeText(a) {
  const short = a.name.slice(a.name.lastIndexOf('\\') + 1)
  const args = a.arguments.map(x => (x.name ? `${x.name}: ${x.value}` : x.value)).join(', ')
  return `#[${short}${args ? `(${args})` : ''}]`
}

function markdown(text) {
  return text ? md.render(text) : ''
}

function breadcrumbHtml(crumbs) {
  return `<nav aria-label="Breadcrumb">${crumbs
    .map((c, i) => (i < crumbs.length - 1 ? `<a href="${c.path}">${esc(c.title)}</a>` : `<span>${esc(c.title)}</span>`))
    .join(' / ')}</nav>`
}

function methodHtml(m, ctx) {
  const mods = [m.visibility, m.abstract ? 'abstract' : '', m.final ? 'final' : '', m.static ? 'static' : ''].filter(Boolean).join(' ')
  const params = m.params.map((p) =>
    [p.type ? typeHtml(p.type, ctx) + ' ' : '', p.byReference ? '&amp;' : '', p.variadic ? '...' : '', '$', esc(p.name),
      p.default !== null ? ' = ' + esc(p.default) : ''].join('')
  ).join(', ')
  const ret = m.returnType ? ': ' + typeHtml(m.returnType, ctx) : ''
  const described = m.params.filter(p => p.description)
  return `<article id="method-${esc(m.name)}">
<h3><code>${esc(mods)} function ${esc(m.name)}(${params})${ret}</code></h3>
${m.attributes.map(a => `<p><code>${esc(attributeText(a))}</code></p>`).join('')}
${m.deprecated ? `<p><strong>Deprecated.</strong> ${esc(m.deprecated.description)}</p>` : ''}
${m.summary ? `<p>${esc(m.summary)}</p>` : ''}
${markdown(m.description)}
${described.length ? `<ul>${described.map(p => `<li><code>$${esc(p.name)}</code> ${esc(p.description)}</li>`).join('')}</ul>` : ''}
${m.returnDescription ? `<p><strong>Returns</strong> ${esc(m.returnDescription)}</p>` : ''}
${m.throws.map(t => `<p><strong>Throws</strong> ${typeHtml(t.type, ctx)} ${esc(t.description)}</p>`).join('')}
</article>`
}

function elementBody(el, ctx) {
  const relations = [
    ['Extends', (el.extends ?? []).map(r => r.name)],
    ['Implements', (el.implements ?? []).map(r => r.name)],
    ['Uses', (el.uses ?? []).map(r => r.name)],
    ['Extended by', el.extendedBy],
    ['Implemented by', el.implementedBy],
    ['Used by', el.usedBy],
  ].filter(([, names]) => names.length)
  const link = (name) => {
    const documented = ctx.elements.has(name)
    const short = name.slice(name.lastIndexOf('\\') + 1)
    return documented ? `<a href="${ctx.base}/${namePath(name)}" title="${esc(name)}">${esc(short)}</a>` : esc(short)
  }
  const flags = [el.abstract ? 'abstract' : '', el.final ? 'final' : '', el.readonly ? 'readonly' : '', el.kind].filter(Boolean).join(' ')

  return `<h1>${esc(el.shortName)}</h1>
<p>${esc(flags)} <code>${esc(el.name)}</code></p>
${el.deprecated ? `<p><strong>Deprecated.</strong> ${esc(el.deprecated.description)}</p>` : ''}
${el.attributes.map(a => `<p><code>${esc(attributeText(a))}</code></p>`).join('')}
${el.summary ? `<p>${esc(el.summary)}</p>` : ''}
${markdown(el.description)}
${relations.length ? `<dl>${relations.map(([t, names]) => `<dt>${t}</dt><dd>${names.map(link).join(', ')}</dd>`).join('')}</dl>` : ''}
${(el.cases ?? []).length ? `<section><h2>Cases</h2><ul>${el.cases.map(c => `<li id="case-${esc(c.name)}"><code>${esc(c.name)}${c.value !== null ? ' = ' + esc(c.value) : ''}</code> ${esc(c.summary)}</li>`).join('')}</ul></section>` : ''}
${el.constants.length ? `<section><h2>Constants</h2><ul>${el.constants.map(c => `<li id="constant-${esc(c.name)}"><code>${esc(c.name)}${c.value !== null ? ' = ' + esc(c.value) : ''}</code> ${esc(c.summary)}</li>`).join('')}</ul></section>` : ''}
${el.properties.length ? `<section><h2>Properties</h2>${el.properties.map(p => `<p id="property-${esc(p.name)}"><code>${esc([p.visibility, p.static ? 'static' : '', p.readonly ? 'readonly' : ''].filter(Boolean).join(' '))} ${p.type ? typeHtml(p.type, ctx) + ' ' : ''}$${esc(p.name)}${p.default !== null ? ' = ' + esc(p.default) : ''}</code> ${esc(p.summary)}</p>`).join('')}</section>` : ''}
${el.methods.length ? `<section><h2>Methods</h2>${el.methods.map(m => methodHtml(m, ctx)).join('')}</section>` : ''}`
}

function groupTitle(e) {
  if (e.kind === 'class' && e.name.endsWith('Exception')) return 'Exceptions'
  return { class: 'Classes', interface: 'Interfaces', trait: 'Traits', enum: 'Enums' }[e.kind]
}

function namespaceBody(node, pkg, ctx) {
  const isRoot = node.name === pkg.namespace
  const info = catalog.find(p => p.slug === pkg.slug)
  const groups = new Map()
  for (const e of [...node.elements].sort((a, b) => a.name.localeCompare(b.name))) {
    const t = groupTitle(e)
    if (!groups.has(t)) groups.set(t, [])
    groups.get(t).push(e)
  }
  const order = ['Classes', 'Exceptions', 'Interfaces', 'Traits', 'Enums']
  return `<h1>${esc(node.name)}</h1>
${isRoot ? `<p>${esc(pkg.name)} ${esc(pkg.version)}</p>${info ? `<p>${esc(info.description)}</p>` : ''}<pre><code>composer require ${esc(pkg.composer)}</code></pre>` : ''}
${node.children.length ? `<section><h2>Namespaces</h2><ul>${node.children.map(c => `<li><a href="${ctx.base}/${namePath(c.name)}">${esc(c.name)}</a></li>`).join('')}</ul></section>` : ''}
${order.filter(t => groups.has(t)).map(t => `<section><h2>${t}</h2><ul>${groups.get(t).map(e =>
    `<li><a href="${ctx.base}/${namePath(node.name)}/${esc(e.name)}">${esc(e.name)}</a>${e.summary ? ' ' + esc(e.summary) : ''}</li>`).join('')}</ul></section>`).join('')}`
}

function indexBody(ctx) {
  const m = ctx.manifest
  const groups = new Map()
  for (const info of catalog) {
    const built = m.packages.find(p => p.slug === info.slug)
    if (!built) continue
    if (!groups.has(info.group)) groups.set(info.group, [])
    groups.get(info.group).push({ info, built })
  }
  const addon = !m.frameworkVersion ? m.packages[0] : null
  const heading = m.frameworkVersion
    ? `API Reference for WebFiori ${esc(m.frameworkVersion)}`
    : addon ? `API Reference for WebFiori ${esc(addon.name)} ${esc(addon.version)}` : 'API Reference'
  const intro = addon
    ? 'An optional library with its own release cycle. It is not part of a framework release.'
    : 'Classes, interfaces and methods of the framework and its standard libraries, as shipped with this release.'
  return `<h1>${heading}</h1>
<p>${intro}</p>
${[...groups].map(([group, items]) => `<section><h2>${esc(group)}</h2><ul>${items.map(({ info, built }) =>
    `<li><a href="${ctx.base}/${namePath(info.namespace)}">${esc(info.name)}</a> ${esc(built.version)} <code>${esc(info.namespace)}</code> ${esc(info.description)}</li>`).join('')}</ul></section>`).join('')}`
}

function addonsBody(contexts) {
  return `<h1>Add-on libraries</h1>
<p>Optional libraries with their own release cycle. They are not part of a framework release.</p>
<ul>${contexts.map((ctx) => {
    const pkg = ctx.manifest.packages[0]
    const info = catalog.find(p => p.slug === pkg.slug)
    return `<li><a href="${ctx.base}">${esc(pkg.name)}</a> ${esc(pkg.version)} <code>${esc(pkg.namespace)}</code> ${esc(info?.description ?? '')}</li>`
  }).join('')}</ul>`
}

// ---------------------------------------------------------------------------
// Writing a page
// ---------------------------------------------------------------------------

const BASE_STYLE = 'body{margin:0;background:#0f1f0f;color:#e8f5e9;font-family:Roboto,Arial,sans-serif}'
  + '#app[data-prerendered]{max-width:960px;margin:0 auto;padding:24px;line-height:1.6}'
  + '#app[data-prerendered] a{color:#81c784}#app[data-prerendered] code,#app[data-prerendered] pre{font-family:monospace}'

function renderPage(template, page) {
  const url = SITE_URL + page.path
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: page.crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.title,
      item: SITE_URL + c.path,
    })),
  }).replace(/</g, '\\u003c')

  const head = [
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    '<meta property="og:type" content="website" />',
    `<script type="application/ld+json">${jsonLd}</script>`,
    `<style>${BASE_STYLE}</style>`,
  ].join('\n    ')

  let html = template
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(page.title)}</title>`)
  html = html.replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${esc(page.description)}" />`)
  html = html.replace('</head>', () => `    ${head}\n  </head>`)
  html = html.replace('<div id="app"></div>', () =>
    `<div id="app" data-prerendered><header><a href="/">WebFiori</a> · <a href="/docs">Documentation</a></header>${breadcrumbHtml(page.crumbs)}<main>${page.body.replace(/\n{2,}/g, '\n')}</main></div>`)
  return html
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/** The keys that have data: versions of the framework, and add-ons (`addons/<slug>/<version>`). */
function discoverKeys(dataRoot) {
  const has = (...parts) => fs.existsSync(path.join(dataRoot, ...parts, 'manifest.json'))
  const dirs = (...parts) => {
    const dir = path.join(dataRoot, ...parts)
    return fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : []
  }
  const keys = dirs().filter(v => v !== 'addons' && has(v))
  for (const slug of dirs('addons')) {
    for (const v of dirs('addons', slug)) if (has('addons', slug, v)) keys.push(`addons/${slug}/${v}`)
  }
  return keys
}

function main() {
  const dataRoot = path.join(dist, 'api-data')
  const templateFile = path.join(dist, 'index.html')
  if (!fs.existsSync(dataRoot) || !fs.existsSync(templateFile)) {
    console.log('prerender-api: no dist/api-data, nothing to do.')
    return
  }
  const template = fs.readFileSync(templateFile, 'utf-8')
  for (const needle of ['<div id="app"></div>', '</head>', '<title>']) {
    if (!template.includes(needle)) throw new Error(`dist/index.html has no ${needle}`)
  }

  const keys = discoverKeys(dataRoot)
  const contexts = keys.map(loadVersion)
  // The types of an add-on link to the standard libraries of `latest`.
  const standard = contexts.find(c => c.key === 'latest')
  for (const ctx of contexts) {
    if (ctx.key.startsWith('addons/') && standard) ctx.roots.push(...standard.roots)
  }

  const urls = []
  let count = 0
  const write = (page, lastmod, priority) => {
    writeFile(path.join(dist, page.path.replace(/^\//, ''), 'index.html'), renderPage(template, page))
    urls.push({ loc: SITE_URL + page.path, lastmod, priority })
    count++
  }

  for (const ctx of contexts) {
    const m = ctx.manifest
    const isAddon = ctx.key.startsWith('addons/')
    const fallbackDate = (m.generatedAt ?? '').slice(0, 10)
    const addon = isAddon ? m.packages[0] : null
    // The first crumbs of every page, as in the breadcrumbs of src/pages/ApiBrowser.vue.
    const lead = isAddon
      ? [{ title: 'API', path: '/api/latest' }, { title: 'Add-ons', path: '/api/addons' }]
      : [{ title: 'API', path: ctx.base }]

    write({
      path: ctx.base,
      title: addon ? `API Reference | WebFiori ${addon.name} ${m.releaseLine ?? ''}`.trim() : `API Reference | WebFiori ${m.releaseLine ?? ''}`.trim(),
      description: addon
        ? `Classes, interfaces and methods of the WebFiori ${addon.name} library ${addon.version}.`
        : `Classes, interfaces and methods of the WebFiori framework ${m.frameworkVersion ?? ''} and its standard libraries.`.replace(/\s+/g, ' '),
      crumbs: isAddon ? [...lead, { title: addon.name, path: ctx.base }] : lead,
      body: indexBody(ctx),
    }, addon?.released || fallbackDate, '0.8')

    for (const { pkg, tree } of ctx.packages) {
      const rootCrumb = { title: pkg.name, path: `${ctx.base}/${namePath(pkg.namespace)}` }
      for (const node of walk(tree)) {
        const crumbs = [...lead, rootCrumb]
        if (node.name !== pkg.namespace) crumbs.push({ title: node.name, path: `${ctx.base}/${namePath(node.name)}` })
        write({
          path: `${ctx.base}/${namePath(node.name)}`,
          title: `${node.name} | ${pkg.name} | WebFiori API`,
          description: clip(`Classes and interfaces in the ${node.name} namespace of the WebFiori ${pkg.name} library, version ${pkg.version}.`),
          crumbs,
          body: namespaceBody(node, pkg, ctx),
        }, pkg.released || fallbackDate, '0.6')
      }
    }

    for (const [name, { pkg, data: el }] of ctx.elements) {
      const crumbs = [...lead, { title: pkg.name, path: `${ctx.base}/${namePath(pkg.namespace)}` }]
      if (el.namespace !== pkg.namespace) crumbs.push({ title: el.namespace, path: `${ctx.base}/${namePath(el.namespace)}` })
      crumbs.push({ title: el.shortName, path: `${ctx.base}/${namePath(name)}` })
      write({
        path: `${ctx.base}/${namePath(name)}`,
        title: `${el.shortName} | ${el.namespace} | WebFiori API`,
        description: clip(el.summary || `The ${el.shortName} ${el.kind} of the ${pkg.name} library (${el.namespace}).`),
        crumbs,
        body: elementBody(el, ctx),
      }, pkg.released || fallbackDate, '0.5')
    }
  }

  // The list of add-ons, which is what the page /api/addons shows (their `latest`).
  const latestAddons = contexts.filter(c => /^addons\/[^/]+\/latest$/.test(c.key))
  if (latestAddons.length) {
    write({
      path: '/api/addons',
      title: 'Add-on libraries | WebFiori API Reference',
      description: 'API reference of the optional WebFiori libraries, which have their own release cycle and are not part of a framework release.',
      crumbs: [{ title: 'API', path: '/api/latest' }, { title: 'Add-ons', path: '/api/addons' }],
      body: addonsBody(latestAddons),
    }, (latestAddons[0].manifest.generatedAt ?? '').slice(0, 10), '0.7')
  }

  writeSitemaps(urls)
  console.log(`✓ prerendered ${count} API pages for ${keys.length} data set(s)`)
}

function writeSitemaps(urls) {
  const entries = urls.map(u =>
    `  <url>\n    <loc>${esc(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`)
  writeFile(path.join(dist, 'sitemap-api.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`)

  // Adds the API sitemap to the index that vite-plugin-sitemap wrote.
  const indexFile = path.join(dist, 'sitemap.xml')
  const today = new Date().toISOString().slice(0, 10)
  const index = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf-8') : ''
  if (!index.includes('<sitemapindex')) {
    throw new Error('dist/sitemap.xml is not a sitemap index. Run vite build first.')
  }
  if (!index.includes('sitemap-api.xml')) {
    const entry = `  <sitemap>\n    <loc>${SITE_URL}/sitemap-api.xml</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>\n`
    fs.writeFileSync(indexFile, index.replace('</sitemapindex>', () => `${entry}</sitemapindex>`))
  }
}

main()
