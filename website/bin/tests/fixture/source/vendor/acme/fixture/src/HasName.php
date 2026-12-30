<?php
namespace Acme\Fixture;

/**
 * Gives an object a name.
 */
trait HasName {
    /** @var string|null The name. */
    protected $name;

    /**
     * Returns the name.
     */
    public function getName(): ?string {
        return $this->name;
    }
}
