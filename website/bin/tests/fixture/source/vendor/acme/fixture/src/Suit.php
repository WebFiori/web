<?php
namespace Acme\Fixture;

/**
 * The suit of a card.
 */
enum Suit: string implements Shape {
    /** Hearts. */
    case Hearts = 'H';
    case Spades = 'S';

    public const Wild = self::Spades;

    public function area(): float {
        return 1.0;
    }

    public static function fromChar(string $char): self {
        return self::from($char);
    }
}
