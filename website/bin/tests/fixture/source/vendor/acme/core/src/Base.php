<?php
namespace Acme\Core;

/**
 * The base of the fixture classes.
 */
abstract class Base {
    public const VERSION = '1';

    protected string $label = 'base';

    /**
     * Describes the object.
     *
     * @return string The description.
     */
    public function describe(): string {
        return $this->label;
    }

    /**
     * Replaced by the subclass.
     */
    public function overridden(): void {
    }

    abstract protected function area();
}
