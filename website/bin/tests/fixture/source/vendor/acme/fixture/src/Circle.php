<?php
namespace Acme\Fixture;

use Acme\Core\Base;
use Exception;

/**
 * A circle.
 *
 * The description has **Markdown**:
 *
 * ```php
 * $c = new Circle(2);
 * ```
 *
 * @deprecated Use Disc instead.
 */
class Circle extends Base implements Shape {
    use HasName;

    public const PI = 3.14;

    public static int $count = 0;

    public function __construct(public readonly float $radius = 1.0) {
    }

    public function area(): float {
        return self::PI * $this->radius ** 2;
    }

    /**
     * Not declared anywhere, so it has no type at all.
     */
    public function untyped($value) {
    }

    /**
     * Declares mixed everywhere.
     */
    public function explicit(mixed $value): mixed {
        return $value;
    }

    /**
     * Union and nullable types, a default, a reference and a variadic.
     *
     * @param int|string|null $id The identifier.
     * @param array $out Filled in.
     * @param string ...$rest More values.
     * @return bool Whether it worked.
     * @throws Exception When it fails.
     */
    #[Route('/circle', methods: ['GET'])]
    public function lookup(int|string|null $id = null, array &$out = [], string ...$rest): bool {
        return true;
    }

    /**
     * Gone.
     *
     * @deprecated Use lookup().
     */
    public static function old(): void {
    }

    /**
     * Replaced here.
     */
    public function overridden(): void {
    }

    protected function area2() {
    }

    private function hidden(): void {
    }
}
