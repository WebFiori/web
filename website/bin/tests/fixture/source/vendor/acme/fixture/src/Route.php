<?php
namespace Acme\Fixture;

use Attribute;

/**
 * Marks a method as a route.
 */
#[Attribute(Attribute::TARGET_METHOD)]
final class Route {
    public function __construct(public readonly string $path = '/', public readonly array $methods = []) {
    }
}
