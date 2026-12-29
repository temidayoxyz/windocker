//! Kite — a sun ray with swept fins.
use super::art::{Face, Mark, Pet, still};

pub(super) const FOX: Pet = Pet {
    half: &[
        ".........kkk",
        ".......kk555",
        ".....kk55ww5",
        "...kk5555555",
        "..k556666666",
        ".k5566666666",
        "k55666666666",
        "k56666666666",
        "k56666666666",
        ".k5666666666",
        "..k566666666",
        "...k56666666",
        "....k5555555",
        "....k7555555",
        ".....k777777",
        "......kkk777",
        ".........kk5",
        "..........k5",
        ".........k55",
        "........k555",
        ".......k555k",
        ".......kkkk.",
    ],
    patches: &[],
    step: &[(20, 7, &["kkkk", "    "])],
    face: fox_face,
    pose: still,
};

/// The fox's nose with a small "w" mouth.
pub(super) const FOX_SMILE: [Mark; 6] = [
    (9, 11, b'e'),
    (9, 12, b'e'),
    (10, 10, b'e'),
    (11, 11, b'e'),
    (11, 12, b'e'),
    (10, 13, b'e'),
];

/// Its nose and an open mouth, closed below by the jaw line.
pub(super) const FOX_OPEN: [Mark; 10] = [
    (9, 11, b'e'),
    (9, 12, b'e'),
    (10, 10, b'e'),
    (10, 11, b'e'),
    (10, 12, b'e'),
    (10, 13, b'e'),
    (11, 10, b'e'),
    (11, 11, b'm'),
    (11, 12, b'm'),
    (11, 13, b'e'),
];

pub(super) fn fox_face(face: Face) -> (&'static [Mark], &'static [Mark]) {
    match face {
        Face::Neutral => (&[(6, 7, b'e'), (7, 7, b'e'), (8, 7, b'e')], &FOX_SMILE),
        Face::Happy => (
            &[(7, 5, b'e'), (6, 6, b'e'), (6, 7, b'e'), (7, 8, b'e')],
            &FOX_OPEN,
        ),
        Face::Love => (
            &[
                (6, 6, b'e'),
                (6, 7, b'e'),
                (7, 8, b'e'),
                (8, 6, b'e'),
                (8, 7, b'e'),
                (10, 4, b'p'),
                (10, 5, b'p'),
            ],
            &FOX_OPEN,
        ),
        Face::Sad => (
            &[(7, 5, b'e'), (8, 6, b'e'), (8, 7, b'e'), (7, 8, b'e')],
            &[
                (9, 11, b'e'),
                (9, 12, b'e'),
                (11, 10, b'e'),
                (10, 11, b'e'),
                (10, 12, b'e'),
                (11, 13, b'e'),
                (9, 16, b'b'),
                (10, 16, b'b'),
            ],
        ),
        Face::Sleep => (
            &[(7, 5, b'e'), (7, 6, b'e'), (7, 7, b'e'), (7, 8, b'e')],
            &[
                (9, 11, b'e'),
                (9, 12, b'e'),
                (10, 11, b'e'),
                (10, 12, b'e'),
                (11, 10, b'e'),
                (11, 11, b'm'),
                (11, 12, b'm'),
                (11, 13, b'e'),
            ],
        ),
    }
}
