<?php
/**
 * Tests of bin/build-api.php, run against the packages in bin/tests/fixture.
 *
 *   php bin/tests/run.php
 *
 * The script is run as a subprocess, as CI runs it, and its JSON is checked. The exit
 * code is 1 when a check fails.
 */

declare(strict_types=1);

$binDir = dirname(__DIR__);
$fixture = __DIR__ . '/fixture';
$tmp = sys_get_temp_dir() . '/build-api-test-' . bin2hex(random_bytes(4));
mkdir($tmp, 0775, true);

$passed = 0;
$failed = 0;

function check(string $name, bool $ok, string $detail = ''): void {
    global $passed, $failed;
    if ($ok) {
        $passed++;
        return;
    }
    $failed++;
    echo "FAIL  $name" . ($detail !== '' ? "\n      $detail" : '') . "\n";
}

function same(string $name, mixed $expected, mixed $actual): void {
    check($name, $expected === $actual, 'expected ' . json_encode($expected) . ', got ' . json_encode($actual));
}

/** @return array{0: int, 1: string, 2: string} Exit code, stdout and stderr. */
function build(array $args): array {
    global $binDir;
    $cmd = array_merge([PHP_BINARY, '-d', 'memory_limit=512M', $binDir . '/build-api.php'], $args);
    $p = proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    $out = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    return [proc_close($p), (string) $out, (string) $err];
}

function json(string $file): array {
    $data = json_decode((string) @file_get_contents($file), true);
    return is_array($data) ? $data : [];
}

function named(array $items, string $name): array {
    foreach ($items as $i) {
        if (($i['name'] ?? null) === $name) {
            return $i;
        }
    }
    return [];
}

/** Reads a nested value. A key that is not there gives '<missing>'; a null value stays null. */
function at(array $data, string|int ...$path): mixed {
    foreach ($path as $key) {
        if (!is_array($data) || !array_key_exists($key, $data)) {
            return '<missing>';
        }
        $data = $data[$key];
    }
    return $data;
}

function names(array $items): array {
    return array_map(fn($i) => $i['name'], $items);
}

function removeTree(string $dir): void {
    if (!is_dir($dir)) {
        return;
    }
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) {
        $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    }
    rmdir($dir);
}

$common = ['--catalog=' . $fixture . '/catalog.json', '--source=' . $fixture . '/source'];

// ---------------------------------------------------------------------------
// A full build
// ---------------------------------------------------------------------------

$out = $tmp . '/full';
[$code, , $err] = build([...$common, '--out=' . $out]);
same('a full build succeeds', 0, $code);
check('a full build prints no warning or error', !preg_match('/warning:|error:|Deprecated|Warning/', $err), $err);
$latest = $out . '/latest';

$manifest = json($latest . '/manifest.json');
same('manifest: framework version', '3.4.5', $manifest['frameworkVersion'] ?? null);
same('manifest: release line', '3.4', $manifest['releaseLine'] ?? null);
same('manifest: packages built (not-installed and unlisted ones are left out)', ['core', 'fixture'], array_column($manifest['packages'] ?? [], 'slug'));
$fixturePkg = [];
foreach ($manifest['packages'] ?? [] as $p) {
    if ($p['slug'] === 'fixture') {
        $fixturePkg = $p;
    }
}
same('manifest: a leading v is removed from the version', '1.2.3', $fixturePkg['version'] ?? null);
same('manifest: release date comes from the install time', '2026-01-02', $fixturePkg['released'] ?? null);
same('manifest: element count', 6, $fixturePkg['elements'] ?? null);
same('coverage: elements with a summary', 5, $fixturePkg['coverage']['elementsWithSummary'] ?? null);
check('coverage: members with a summary are fewer than members', ($fixturePkg['coverage']['publicMembersWithSummary'] ?? 0) < ($fixturePkg['coverage']['publicMembers'] ?? 0));

// A class: relations, docblock, members
$circle = json($latest . '/elements/Acme/Fixture/Circle.json');
same('class: kind', 'class', $circle['kind'] ?? null);
same('class: parent in another package is documented', [['name' => 'Acme\\Core\\Base', 'documented' => true]], $circle['extends'] ?? null);
same('class: interface', [['name' => 'Acme\\Fixture\\Shape', 'documented' => true]], $circle['implements'] ?? null);
same('class: trait', [['name' => 'Acme\\Fixture\\HasName', 'documented' => true]], $circle['uses'] ?? null);
same('class: @deprecated', ['description' => 'Use Disc instead.'], $circle['deprecated'] ?? null);
same('class: summary', 'A circle.', $circle['summary'] ?? null);
check('class: the description keeps its Markdown', str_contains($circle['description'] ?? '', '**Markdown**') && str_contains($circle['description'] ?? '', '```php'));
same('class: source file', 'src/Circle.php', $circle['file'] ?? null);

$methods = $circle['methods'] ?? [];
check('methods: private ones are left out', !in_array('hidden', names($methods), true));
check('methods: protected ones are kept', in_array('area2', names($methods), true));

$untyped = named($methods, 'untyped');
same('mixed: an undeclared return type is not reported as mixed', null, at($untyped, 'returnType'));
same('mixed: an undeclared parameter type is not reported as mixed', null, at($untyped, 'params', 0, 'type'));
same('mixed: an undeclared return type is not native', false, $untyped['returnTypeIsNative'] ?? null);
$explicit = named($methods, 'explicit');
same('mixed: a declared return type is kept', 'mixed', $explicit['returnType'] ?? null);
same('mixed: a declared return type is native', true, $explicit['returnTypeIsNative'] ?? null);
same('mixed: a declared parameter type is kept', 'mixed', $explicit['params'][0]['type'] ?? null);
same('constructor: has no return type', null, at(named($methods, '__construct'), 'returnType'));

$lookup = named($methods, 'lookup');
same('lookup: return type', 'bool', $lookup['returnType'] ?? null);
same('lookup: union type', 'int|string|null', $lookup['params'][0]['type'] ?? null);
same('lookup: default value', 'null', at($lookup, 'params', 0, 'default'));
same('lookup: parameter description from @param', 'The identifier.', $lookup['params'][0]['description'] ?? null);
same('lookup: by-reference parameter', true, $lookup['params'][1]['byReference'] ?? null);
same('lookup: variadic parameter', true, $lookup['params'][2]['variadic'] ?? null);
same('lookup: return description', 'Whether it worked.', $lookup['returnDescription'] ?? null);
same('lookup: @throws', [['type' => '\\Exception', 'description' => 'When it fails.']], $lookup['throws'] ?? null);
same('lookup: attribute with arguments', [['name' => 'Acme\\Fixture\\Route', 'arguments' => [['name' => null, 'value' => "'/circle'"], ['name' => 'methods', 'value' => "['GET']"]]]], $lookup['attributes'] ?? null);
$old = named($methods, 'old');
same('old: static', true, $old['static'] ?? null);
same('old: deprecated', ['description' => 'Use lookup().'], $old['deprecated'] ?? null);

$props = $circle['properties'] ?? [];
$radius = named($props, 'radius');
same('promoted property: type', 'float', $radius['type'] ?? null);
same('promoted property: readonly', true, $radius['readonly'] ?? null);
same('static property', ['int', true], [named($props, 'count')['type'] ?? null, named($props, 'count')['static'] ?? null]);
same('class constant', '3.14', named($circle['constants'] ?? [], 'PI')['value'] ?? null);

// An abstract base in another package: reverse relations
$base = json($latest . '/elements/Acme/Core/Base.json');
same('base: abstract', true, $base['abstract'] ?? null);
same('base: extended by', ['Acme\\Fixture\\Circle'], $base['extendedBy'] ?? null);
same('base: abstract method', true, named($base['methods'] ?? [], 'area')['abstract'] ?? null);
same('base: protected property', 'protected', named($base['properties'] ?? [], 'label')['visibility'] ?? null);

// An enum
$suit = json($latest . '/elements/Acme/Fixture/Suit.json');
same('enum: kind', 'enum', $suit['kind'] ?? null);
same('enum: backed type', 'string', $suit['backedType'] ?? null);
same('enum: cases', [['Hearts', "'H'"], ['Spades', "'S'"]], array_map(fn($c) => [$c['name'], $c['value']], $suit['cases'] ?? []));
same('enum: case summary', 'Hearts.', named($suit['cases'] ?? [], 'Hearts')['summary'] ?? null);
same('enum: interface', [['name' => 'Acme\\Fixture\\Shape', 'documented' => true]], $suit['implements'] ?? null);
same('enum: static method', true, named($suit['methods'] ?? [], 'fromChar')['static'] ?? null);

// An attribute class, an interface and a trait
$route = json($latest . '/elements/Acme/Fixture/Route.json');
same('attribute class: final', true, $route['final'] ?? null);
same('attribute class: its own #[Attribute]', [['name' => 'Attribute', 'arguments' => [['name' => null, 'value' => '\\Attribute::TARGET_METHOD']]]], $route['attributes'] ?? null);
$shape = json($latest . '/elements/Acme/Fixture/Shape.json');
same('interface: kind', 'interface', $shape['kind'] ?? null);
same('interface: implemented by', ['Acme\\Fixture\\Circle', 'Acme\\Fixture\\Suit'], $shape['implementedBy'] ?? null);
$trait = json($latest . '/elements/Acme/Fixture/HasName.json');
same('trait: kind', 'trait', $trait['kind'] ?? null);
same('trait: used by', ['Acme\\Fixture\\Circle'], $trait['usedBy'] ?? null);
same('trait: property type from @var', 'string|null', named($trait['properties'] ?? [], 'name')['type'] ?? null);
same('trait: method return type', '?string', named($trait['methods'] ?? [], 'getName')['returnType'] ?? null);

// Namespaces and the package index
check('nested namespace: the element file is written', is_file($latest . '/elements/Acme/Fixture/Sub/Deep/Leaf.json'));
$index = json($latest . '/packages/fixture.json');
same('package index: namespaces that hold elements', ['Acme\\Fixture', 'Acme\\Fixture\\Sub\\Deep'], array_column($index['namespaces'] ?? [], 'name'));
same('package index: elements are sorted', ['Circle', 'HasName', 'Route', 'Shape', 'Suit'], array_column($index['namespaces'][0]['elements'] ?? [], 'name'));
same('package index: deprecated flag', true, named($index['namespaces'][0]['elements'] ?? [], 'Circle')['deprecated'] ?? null);

// The search index
$search = json($latest . '/search/fixture.json');
$find = function (string $kind, string $name, string $parent) use ($search): array {
    foreach ($search as $e) {
        if ($e['kind'] === $kind && $e['name'] === $name && $e['parent'] === $parent) {
            return $e;
        }
    }
    return [];
};
check('search: namespace', $find('namespace', 'Fixture', 'Acme') !== []);
check('search: intermediate namespace without elements', $find('namespace', 'Sub', 'Acme\\Fixture') !== []);
check('search: class', $find('class', 'Circle', 'Acme\\Fixture') !== []);
check('search: deprecated flag', ($find('class', 'Circle', 'Acme\\Fixture')['deprecated'] ?? false) === true);
check('search: method', $find('method', 'lookup', 'Acme\\Fixture\\Circle') !== []);
check('search: enum case', $find('case', 'Hearts', 'Acme\\Fixture\\Suit') !== []);
check('search: constant', $find('constant', 'PI', 'Acme\\Fixture\\Circle') !== []);
check('search: property', $find('property', 'radius', 'Acme\\Fixture\\Circle') !== []);
check('search: no private member', $find('method', 'hidden', 'Acme\\Fixture\\Circle') === []);
check('search: summaries are short', max(array_map(fn($e) => mb_strlen($e['summary']), $search)) <= 100);

// ---------------------------------------------------------------------------
// Options and errors
// ---------------------------------------------------------------------------

// An add-on build: one package, and the release line is the package's
$addon = $tmp . '/addon';
[$code] = build([...$common, '--only=fixture', '--out=' . $addon]);
$m = json($addon . '/latest/manifest.json');
same('--only: succeeds', 0, $code);
same('--only: one package', ['fixture'], array_column($m['packages'] ?? [], 'slug'));
same('--only: no framework version', null, at($m, 'frameworkVersion'));
same('--only: release line of the package', '1.2', $m['releaseLine'] ?? null);

// A rebuild starts from nothing
@mkdir($latest . '/elements', 0775, true);
file_put_contents($latest . '/elements/Stale.json', '{}');
build([...$common, '--out=' . $out]);
check('a rebuild removes files of classes that no longer exist', !is_file($latest . '/elements/Stale.json'));

// Errors
[$code, , $err] = build(['--catalog=' . $fixture . '/catalog.json', '--source=' . $tmp . '/nothing', '--out=' . $tmp . '/x']);
same('no Composer installation: exit code', 1, $code);
check('no Composer installation: message', str_contains($err, 'No Composer installation'), $err);
[$code, , $err] = build([...$common, '--out=' . $tmp . '/y', '--version-dir=../escape']);
same('a version folder with a path is refused: exit code', 1, $code);
check('a version folder with a path is refused: nothing written', !is_dir($tmp . '/escape') && !is_dir($tmp . '/y'));

removeTree($tmp);
echo "\n$passed passed, $failed failed\n";
exit($failed > 0 ? 1 : 0);
