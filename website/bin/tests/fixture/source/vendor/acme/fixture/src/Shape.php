<?php
namespace Acme\Fixture;

/**
 * A shape that has an area.
 */
interface Shape {
    public const SIDES = 0;

    /**
     * The area of the shape.
     */
    public function area(): float;
}
