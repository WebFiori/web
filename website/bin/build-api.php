<?php
/**
 * Builds the data of the API reference (ADR-0068).
 *
 * Reads the PHP sources of the packages listed in src/data/packages.json from a
 * Composer installation, parses them with phpdocumentor/reflection, and writes JSON:
 *
 *   <out>/<version>/manifest.json            framework version, package versions, coverage
 *   <out>/<version>/packages/<slug>.json     namespaces and the elements in them
 *   <out>/<version>/search/<slug>.json       one entry per namespace, element and member
 *   <out>/<version>/elements/<Fqcn>.json     one file per class, interface, trait and enum
 *
 * Usage:
 *   composer --working-dir=.api-source require webfiori/framework:3.1.4
 *   composer --working-dir=bin install
 *   php bin/build-api.php [--source=.api-source] [--out=public/api-data]
 *                         [--version-dir=latest] [--only=http,ui] [--catalog=<file>]
 *
 * An add-on has its own release cycle, so it is installed and built apart, into a
 * folder of its own:
 *   composer --working-dir=.api-source-ai require webfiori/ai
 *   php bin/build-api.php --source=.api-source-ai --only=ai --out=public/api-data/addons/ai
 *
 * Tests: php bin/tests/run.php (they build the packages of bin/tests/fixture).
 *
 * Paths are relative to the website folder. Packages of packages.json that are not
 * installed in the source folder are skipped, so add-ons can be installed apart.
 */

declare(strict_types=1);

use phpDocumentor\Reflection\DocBlock;
use phpDocumentor\Reflection\DocBlock\Tags\Deprecated;
use phpDocumentor\Reflection\DocBlock\Tags\Param;
use phpDocumentor\Reflection\DocBlock\Tags\Return_;
use phpDocumentor\Reflection\DocBlock\Tags\See;
use phpDocumentor\Reflection\DocBlock\Tags\Throws;
use phpDocumentor\Reflection\DocBlock\Tags\Var_;
use phpDocumentor\Reflection\File\LocalFile;
use phpDocumentor\Reflection\Php\Class_;
use phpDocumentor\Reflection\Php\Enum_;
use phpDocumentor\Reflection\Php\Interface_;
use phpDocumentor\Reflection\Php\ProjectFactory;
use phpDocumentor\Reflection\Php\Trait_;
use PhpParser\Node\Stmt\ClassMethod;
use PhpParser\NodeFinder;
use PhpParser\ParserFactory;

// phpdocumentor/reflection 6.6 raises deprecations of its own on PHP 8.4+. They are
// not ours to fix and would bury the output.
error_reporting(E_ALL & ~E_DEPRECATED & ~E_USER_DEPRECATED);

require __DIR__ . '/vendor/autoload.php';

define('SITE_ROOT', realpath(__DIR__ . '/..'));

main($argv);

function main(array $argv): void {
    $opts = getopt('', ['source::', 'out::', 'version-dir::', 'only::', 'catalog::']);
    $source = resolvePath($opts['source'] ?? '.api-source');
    $out = resolvePath($opts['out'] ?? 'public/api-data');
    $versionDir = (string) ($opts['version-dir'] ?? 'latest');
    $only = isset($opts['only']) && $opts['only'] !== ''
        ? array_filter(array_map('trim', explode(',', (string) $opts['only'])))
        : [];

    if (!preg_match('/^[A-Za-z0-9._-]+$/', $versionDir)) {
        fail("Invalid --version-dir: $versionDir");
    }

    $catalog = readJson(isset($opts['catalog']) ? resolvePath((string) $opts['catalog']) : SITE_ROOT . '/src/data/packages.json');
    $installed = readInstalled($source);
    $target = $out . '/' . $versionDir;

    // The folder is rebuilt from scratch so removed classes do not stay behind.
    removeTree($target);

    $elementsByName = [];
    $perPackage = [];
    $manifestPackages = [];

    foreach ($catalog as $pkg) {
        if ($only && !in_array($pkg['slug'], $only, true)) {
            continue;
        }
        $info = $installed[$pkg['composer']] ?? null;
        if ($info === null) {
            if ($pkg['kind'] !== 'addon') {
                warn("{$pkg['composer']} is not installed in $source, skipped.");
            }
            continue;
        }

        $files = [];
        foreach ($info['dirs'] as $dir) {
            foreach (phpFiles($dir) as $file) {
                $files[] = new LocalFile($file);
            }
        }
        $project = ProjectFactory::createInstance()->create($pkg['slug'], $files);

        $elements = [];
        foreach ($project->getFiles() as $file) {
            $relative = ltrim(str_replace($info['path'], '', $file->getPath()), '/');
            $all = array_merge(
                $file->getClasses(),
                $file->getInterfaces(),
                $file->getTraits(),
                $file->getEnums()
            );
            foreach ($all as $element) {
                $data = describeElement($element, $pkg['slug'], $relative, $file->getPath());
                $elements[$data['name']] = $data;
            }
        }
        ksort($elements);
        $elementsByName += $elements;
        $perPackage[$pkg['slug']] = $elements;

        $manifestPackages[] = [
            'slug' => $pkg['slug'],
            'name' => $pkg['name'],
            'composer' => $pkg['composer'],
            'kind' => $pkg['kind'],
            'namespace' => $pkg['namespace'],
            'version' => $info['version'],
            'released' => $info['released'] !== '' ? $info['released'] : null,
            'elements' => count($elements),
        ];
        fwrite(STDERR, sprintf("%-12s %-10s %4d elements\n", $pkg['slug'], $info['version'], count($elements)));
    }

    addRelations($elementsByName);

    foreach ($perPackage as $slug => $elements) {
        foreach ($elements as $name => $data) {
            // Relations are added to the shared arrays, so read them back by name.
            writeJson($target . '/elements/' . str_replace('\\', '/', $name) . '.json', $elementsByName[$name]);
        }
    }
    foreach ($manifestPackages as &$entry) {
        $elements = $perPackage[$entry['slug']];
        $entry['coverage'] = coverage($elementsByName, array_keys($elements));
        writeJson($target . "/packages/{$entry['slug']}.json", packageIndex($entry, $elementsByName, array_keys($elements)));
        writeJson($target . "/search/{$entry['slug']}.json", searchEntries($entry, $elementsByName, array_keys($elements)));
    }
    unset($entry);

    $framework = array_values(array_filter($manifestPackages, fn($p) => $p['kind'] === 'framework'))[0] ?? null;
    writeJson($target . '/manifest.json', [
        'frameworkVersion' => $framework['version'] ?? null,
        // An add-on build has no framework, and its release line is the one of its package.
        'releaseLine' => ($framework ?? $manifestPackages[0] ?? null) ? releaseLine(($framework ?? $manifestPackages[0])['version']) : null,
        'generatedAt' => gmdate('c'),
        'packages' => $manifestPackages,
    ]);

    fwrite(STDERR, sprintf("%d elements written to %s\n", count($elementsByName), $target));
}

// ---------------------------------------------------------------------------
// Reading the installation
// ---------------------------------------------------------------------------

/**
 * @return array<string, array{version: string, released: string, path: string, dirs: string[]}>
 */
function readInstalled(string $source): array {
    $file = $source . '/vendor/composer/installed.json';
    if (!is_file($file)) {
        fail("No Composer installation in $source. Run composer require there first.");
    }
    $data = readJson($file);
    $result = [];
    foreach ($data['packages'] ?? [] as $p) {
        $path = realpath(dirname($file) . '/' . $p['install-path']);
        if ($path === false) {
            continue;
        }
        $dirs = [];
        foreach ($p['autoload']['psr-4'] ?? [] as $dir) {
            foreach ((array) $dir as $d) {
                $full = realpath($path . '/' . $d);
                if ($full !== false) {
                    $dirs[] = $full;
                }
            }
        }
        $result[$p['name']] = [
            'version' => ltrim((string) $p['version'], 'v'),
            'released' => substr((string) ($p['time'] ?? ''), 0, 10),
            'path' => $path,
            'dirs' => $dirs,
        ];
    }
    return $result;
}

function phpFiles(string $dir): array {
    $files = [];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        if ($f->isFile() && $f->getExtension() === 'php') {
            $files[] = $f->getPathname();
        }
    }
    sort($files);
    return $files;
}

// ---------------------------------------------------------------------------
// Describing elements
// ---------------------------------------------------------------------------

function describeElement(object $el, string $package, string $file, string $absolutePath): array {
    $name = fqn((string) $el->getFqsen());
    $kind = match (true) {
        $el instanceof Class_ => 'class',
        $el instanceof Interface_ => 'interface',
        $el instanceof Trait_ => 'trait',
        $el instanceof Enum_ => 'enum',
    };
    $pos = strrpos($name, '\\');

    $data = [
        'kind' => $kind,
        'name' => $name,
        'shortName' => $pos === false ? $name : substr($name, $pos + 1),
        'namespace' => $pos === false ? '' : substr($name, 0, $pos),
        'package' => $package,
        'file' => $file,
        'line' => $el->getLocation()->getLineNumber(),
    ] + docInfo($el->getDocBlock());

    $data['attributes'] = attributes($el);

    if ($el instanceof Class_) {
        $data['abstract'] = $el->isAbstract();
        $data['final'] = $el->isFinal();
        $data['readonly'] = method_exists($el, 'isReadOnly') ? $el->isReadOnly() : false;
        $data['extends'] = $el->getParent() ? [ref((string) $el->getParent())] : [];
        $data['implements'] = array_map(fn($i) => ref((string) $i), array_values($el->getInterfaces()));
    } elseif ($el instanceof Interface_) {
        $data['extends'] = array_map(fn($i) => ref((string) $i), array_values($el->getParents()));
    } elseif ($el instanceof Enum_) {
        $data['backedType'] = $el->getBackedType() ? (string) $el->getBackedType() : null;
        $data['implements'] = array_map(fn($i) => ref((string) $i), array_values($el->getInterfaces()));
        $data['cases'] = [];
        foreach ($el->getCases() as $case) {
            $data['cases'][] = [
                'name' => $case->getName(),
                'value' => $case->getValue() === null ? null : (string) $case->getValue(),
            ] + docInfo($case->getDocBlock());
        }
    }
    if (!$el instanceof Interface_) {
        $data['uses'] = array_map(fn($t) => ref((string) $t), array_values($el->getUsedTraits()));
    }

    $data['constants'] = [];
    foreach ($el->getConstants() as $c) {
        if ((string) $c->getVisibility() === 'private') {
            continue;
        }
        $data['constants'][] = [
            'name' => $c->getName(),
            'value' => $c->getValue() === null ? null : (string) $c->getValue(),
            'type' => $c->getType() ? (string) $c->getType() : null,
            'visibility' => (string) $c->getVisibility(),
            'final' => $c->isFinal(),
            'attributes' => attributes($c),
        ] + docInfo($c->getDocBlock());
    }

    $data['properties'] = [];
    if (!$el instanceof Interface_ && !$el instanceof Enum_) {
        foreach ($el->getProperties() as $p) {
            if ((string) $p->getVisibility() === 'private') {
                continue;
            }
            $var = firstTag($p->getDocBlock(), Var_::class);
            $type = $p->getType() ? (string) $p->getType() : ($var && $var->getType() ? (string) $var->getType() : null);
            $data['properties'][] = [
                'name' => $p->getName(),
                'type' => $type,
                'default' => $p->getDefault() === null ? null : (string) $p->getDefault(),
                'visibility' => (string) $p->getVisibility(),
                'static' => $p->isStatic(),
                'readonly' => $p->isReadOnly(),
                'attributes' => attributes($p),
            ] + docInfo($p->getDocBlock());
        }
    }

    $data['methods'] = [];
    foreach ($el->getMethods() as $m) {
        if ((string) $m->getVisibility() === 'private') {
            continue;
        }
        $data['methods'][] = describeMethod($m, $absolutePath);
    }
    return $data;
}

function describeMethod(object $m, string $absolutePath): array {
    $doc = $m->getDocBlock();
    $declared = declaredTypes($absolutePath)[$m->getName() . '@' . $m->getLocation()->getLineNumber()] ?? null;
    $paramTags = [];
    foreach ($doc?->getTagsByName('param') ?? [] as $tag) {
        if ($tag instanceof Param) {
            $paramTags[(string) $tag->getVariableName()] = $tag;
        }
    }
    $params = [];
    foreach ($m->getArguments() as $a) {
        $tag = $paramTags[$a->getName()] ?? null;
        $type = $a->getType() ? (string) $a->getType() : null;
        if ($type === 'mixed' && $declared !== null && !($declared['params'][$a->getName()] ?? true)) {
            $type = null; // not declared: the library reports `mixed` for it
        }
        $params[] = [
            'name' => $a->getName(),
            'type' => $type ?? ($tag && $tag->getType() ? (string) $tag->getType() : null),
            'default' => $a->getDefault() === null ? null : (string) $a->getDefault(),
            'variadic' => $a->isVariadic(),
            'byReference' => $a->isByReference(),
            'description' => $tag ? trim($tag->getDescription()?->render() ?? '') : '',
        ];
    }

    $ret = firstTag($doc, Return_::class);
    $returnType = $m->getReturnType() ? (string) $m->getReturnType() : null;
    if ($returnType === 'mixed' && $declared !== null && !$declared['return']) {
        $returnType = null; // not declared: the library reports `mixed` for it
    }
    // The native type is kept; the docblock type is shown only when it is the one given.
    $docReturn = $ret && $ret->getType() ? (string) $ret->getType() : null;

    $throws = [];
    foreach ($doc?->getTagsByName('throws') ?? [] as $tag) {
        if ($tag instanceof Throws) {
            $throws[] = [
                'type' => $tag->getType() ? (string) $tag->getType() : '',
                'description' => trim($tag->getDescription()?->render() ?? ''),
            ];
        }
    }

    return [
        'name' => $m->getName(),
        'visibility' => (string) $m->getVisibility(),
        'static' => $m->isStatic(),
        'abstract' => $m->isAbstract(),
        'final' => $m->isFinal(),
        'params' => $params,
        'returnType' => $returnType ?? $docReturn,
        'returnTypeIsNative' => $returnType !== null,
        'returnDescription' => $ret ? trim($ret->getDescription()?->render() ?? '') : '',
        'throws' => $throws,
        'attributes' => attributes($m),
        'line' => $m->getLocation()->getLineNumber(),
    ] + docInfo($doc);
}

function docInfo(?DocBlock $doc): array {
    $deprecated = null;
    $see = [];
    if ($doc) {
        $tag = firstTag($doc, Deprecated::class);
        if ($tag) {
            $deprecated = ['description' => trim($tag->getDescription()?->render() ?? '')];
        }
        foreach ($doc->getTagsByName('see') as $s) {
            $see[] = $s instanceof See
                ? trim((string) $s->getReference() . ' ' . ($s->getDescription()?->render() ?? ''))
                : trim((string) $s);
        }
    }
    return [
        'summary' => $doc ? trim($doc->getSummary()) : '',
        'description' => $doc ? trim($doc->getDescription()->render()) : '',
        'deprecated' => $deprecated,
        'see' => $see,
    ];
}

/**
 * Which return and parameter types a method declares in its source.
 *
 * phpdocumentor/reflection reports `mixed` for a type that is not declared, and
 * cannot tell it from `: mixed` written in the code. The source is read again with
 * php-parser to tell them apart. Keys are `<method name>@<start line>`.
 *
 * @return array<string, array{return: bool, params: array<string, bool>}>
 */
function declaredTypes(string $path): array {
    static $cache = [];
    if (isset($cache[$path])) {
        return $cache[$path];
    }
    $result = [];
    try {
        $ast = (new ParserFactory())->createForNewestSupportedVersion()->parse((string) file_get_contents($path)) ?? [];
        foreach ((new NodeFinder())->findInstanceOf($ast, ClassMethod::class) as $node) {
            $params = [];
            foreach ($node->params as $param) {
                $params[(string) $param->var->name] = $param->type !== null;
            }
            $result[$node->name->toString() . '@' . $node->getStartLine()] = [
                'return' => $node->returnType !== null,
                'params' => $params,
            ];
        }
    } catch (Throwable $e) {
        warn("Cannot read the declared types of $path: " . $e->getMessage());
    }
    return $cache[$path] = $result;
}

function firstTag(?DocBlock $doc, string $class): ?object {
    foreach ($doc?->getTags() ?? [] as $tag) {
        if ($tag instanceof $class) {
            return $tag;
        }
    }
    return null;
}

function attributes(object $el): array {
    $result = [];
    foreach ($el->getAttributes() as $a) {
        $args = [];
        foreach ($a->getArguments() as $arg) {
            $args[] = ['name' => $arg->getName(), 'value' => (string) $arg->getValue()];
        }
        $result[] = ['name' => fqn((string) $a->getFqsen()), 'arguments' => $args];
    }
    return $result;
}

// ---------------------------------------------------------------------------
// Relations, indexes and coverage
// ---------------------------------------------------------------------------

/** Marks which referenced names are documented, and adds the reverse relations. */
function addRelations(array &$elements): void {
    foreach ($elements as &$el) {
        $el['extendedBy'] = [];
        $el['implementedBy'] = [];
        $el['usedBy'] = [];
    }
    unset($el);

    foreach ($elements as $name => $el) {
        foreach (['extends' => 'extendedBy', 'implements' => 'implementedBy', 'uses' => 'usedBy'] as $from => $to) {
            foreach ($el[$from] ?? [] as $i => $ref) {
                $documented = isset($elements[$ref['name']]);
                $elements[$name][$from][$i]['documented'] = $documented;
                if ($documented) {
                    $elements[$ref['name']][$to][] = $name;
                }
            }
        }
    }
    foreach ($elements as &$el) {
        sort($el['extendedBy']);
        sort($el['implementedBy']);
        sort($el['usedBy']);
    }
}

function packageIndex(array $entry, array $elements, array $names): array {
    $namespaces = [];
    foreach ($names as $name) {
        $el = $elements[$name];
        $namespaces[$el['namespace']][] = [
            'name' => $el['shortName'],
            'kind' => $el['kind'],
            'summary' => $el['summary'],
            'deprecated' => $el['deprecated'] !== null,
            'abstract' => $el['abstract'] ?? false,
        ];
    }
    ksort($namespaces);
    $list = [];
    foreach ($namespaces as $ns => $items) {
        usort($items, fn($a, $b) => strcmp($a['name'], $b['name']));
        $list[] = ['name' => $ns, 'elements' => $items];
    }
    return [
        'slug' => $entry['slug'],
        'name' => $entry['name'],
        'composer' => $entry['composer'],
        'kind' => $entry['kind'],
        'namespace' => $entry['namespace'],
        'version' => $entry['version'],
        'namespaces' => $list,
    ];
}

/**
 * The search index of a package. `kind` is namespace, class, interface, trait, enum,
 * method, property, constant or case. For a namespace, `parent` is the namespace
 * above it. For an element it is its namespace, and for a member it is the element.
 *
 * @return list<array{kind: string, name: string, parent: string, summary: string, deprecated: bool}>
 */
function searchEntries(array $entry, array $elements, array $names): array {
    $root = $entry['namespace'];
    $entries = [];
    $namespaces = [];
    $add = function (string $kind, string $name, string $parent, string $summary, bool $deprecated) use (&$entries) {
        $entries[] = [
            'kind' => $kind,
            'name' => $name,
            'parent' => $parent,
            'summary' => mb_strimwidth(trim((string) preg_replace('/\s+/', ' ', $summary)), 0, 100, '…'),
            'deprecated' => $deprecated,
        ];
    };

    foreach ($names as $name) {
        $el = $elements[$name];
        // The namespace and the ones above it, down to the root of the package.
        for ($ns = $el['namespace']; $ns !== '' && str_starts_with($ns, $root); $ns = substr($ns, 0, (int) strrpos($ns, '\\'))) {
            $namespaces[$ns] = true;
            if ($ns === $root) {
                break;
            }
        }
        $add($el['kind'], $el['shortName'], $el['namespace'], $el['summary'], $el['deprecated'] !== null);
        foreach (['cases' => 'case', 'constants' => 'constant', 'properties' => 'property', 'methods' => 'method'] as $group => $kind) {
            foreach ($el[$group] ?? [] as $m) {
                $add($kind, $m['name'], $el['name'], $m['summary'], $m['deprecated'] !== null);
            }
        }
    }
    foreach (array_keys($namespaces) as $ns) {
        $cut = strrpos($ns, '\\');
        $add('namespace', $cut === false ? $ns : substr($ns, $cut + 1), $cut === false ? '' : substr($ns, 0, $cut), '', false);
    }
    return $entries;
}

function coverage(array $elements, array $names): array {
    $total = $withSummary = $members = $membersWithSummary = 0;
    foreach ($names as $name) {
        $el = $elements[$name];
        $total++;
        $withSummary += $el['summary'] !== '' ? 1 : 0;
        foreach (['methods', 'properties', 'constants'] as $group) {
            foreach ($el[$group] as $m) {
                if ($m['visibility'] !== 'public') {
                    continue;
                }
                $members++;
                $membersWithSummary += $m['summary'] !== '' ? 1 : 0;
            }
        }
    }
    return [
        'elements' => $total,
        'elementsWithSummary' => $withSummary,
        'publicMembers' => $members,
        'publicMembersWithSummary' => $membersWithSummary,
    ];
}

function releaseLine(string $version): string {
    return preg_match('/^(\d+)\.(\d+)/', $version, $m) ? "$m[1].$m[2]" : $version;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fqn(string $name): string {
    return ltrim($name, '\\');
}

/** A reference to another element, as `{name}`. `documented` is added later. */
function ref(string $name): array {
    return ['name' => fqn($name)];
}

function resolvePath(string $path): string {
    return str_starts_with($path, '/') ? $path : SITE_ROOT . '/' . $path;
}

function readJson(string $file): array {
    $data = json_decode((string) file_get_contents($file), true);
    if (!is_array($data)) {
        fail("Cannot read JSON from $file");
    }
    return $data;
}

function writeJson(string $file, array $data): void {
    // Element names come from PHP identifiers, but a name is checked before it
    // becomes a path.
    if (preg_match('#(^|/)\.\.?(/|$)#', $file)) {
        fail("Refusing to write to $file");
    }
    if (!is_dir(dirname($file)) && !mkdir(dirname($file), 0775, true) && !is_dir(dirname($file))) {
        fail('Cannot create ' . dirname($file));
    }
    file_put_contents($file, json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
}

function removeTree(string $dir): void {
    if (!is_dir($dir)) {
        return;
    }
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($it as $f) {
        $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    }
    rmdir($dir);
}

function warn(string $message): void {
    fwrite(STDERR, "warning: $message\n");
}

function fail(string $message): never {
    fwrite(STDERR, "error: $message\n");
    exit(1);
}
