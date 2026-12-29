//! Reef — a tide pool on little stone feet.
use super::art::{Face, Mark, Pet, still};

pub(super) const CAPYBARA: Pet = Pet {
    half: &[
        "...kk.......",
        "..k11k......",
        "..k22kkkkkkk",
        ".k1111111111",
        "k11ww1111111",
        "k1w666666666",
        "k16666666666",
        "k16666666666",
        "k16666666666",
        "k16666666666",
        "k16666666666",
        "k16666666666",
        "k16666666666",
        "k21666666666",
        ".k2111111111",
        ".k2222111111",
        "..k322222222",
        "...k33333333",
        "....kkkkkkkk",
        "....k44k..k4",
        "....kkkk..kk",
    ],
    patches: &[],
    step: &[(19, 4, &["kkkk", "    "])],
    face: capybara_face,
    pose: still,
};

/// The capybara's nostrils, on its muzzle.
pub(super) const CAPYBARA_NOSE: [Mark; 2] = [(7, 15, b'e'), (7, 18, b'e')];

/// Its far eye, a dot at the edge of its head.
pub(super) const CAPYBARA_FAR_EYE: Mark = (7, 21, b'e');

/// Its open mouth under the nostrils.
pub(super) const CAPYBARA_OPEN: [Mark; 10] = [
    (9, 15, b'e'),
    (9, 16, b'e'),
    (9, 17, b'e'),
    (9, 18, b'e'),
    (10, 15, b'e'),
    (10, 16, b'm'),
    (10, 17, b'm'),
    (10, 18, b'e'),
    (11, 16, b'e'),
    (11, 17, b'e'),
];

pub(super) fn capybara_face(face: Face) -> (&'static [Mark], &'static [Mark]) {
    // Nothing mirrored: the near eye is on the left, the muzzle on the right.
    const NEUTRAL: [Mark; 12] = [
        CAPYBARA_NOSE[0],
        CAPYBARA_NOSE[1],
        CAPYBARA_FAR_EYE,
        (7, 6, b'e'),
        (8, 6, b'e'),
        (9, 6, b'e'),
        (10, 3, b'p'),
        (10, 4, b'p'),
        (9, 15, b'e'),
        (10, 16, b'e'),
        (10, 17, b'e'),
        (9, 18, b'e'),
    ];
    const HAPPY: [Mark; 17] = [
        CAPYBARA_NOSE[0],
        CAPYBARA_NOSE[1],
        CAPYBARA_FAR_EYE,
        (8, 4, b'e'),
        (7, 5, b'e'),
        (7, 6, b'e'),
        (8, 7, b'e'),
        CAPYBARA_OPEN[0],
        CAPYBARA_OPEN[1],
        CAPYBARA_OPEN[2],
        CAPYBARA_OPEN[3],
        CAPYBARA_OPEN[4],
        CAPYBARA_OPEN[5],
        CAPYBARA_OPEN[6],
        CAPYBARA_OPEN[7],
        CAPYBARA_OPEN[8],
        CAPYBARA_OPEN[9],
    ];
    const LOVE: [Mark; 19] = [
        CAPYBARA_NOSE[0],
        CAPYBARA_NOSE[1],
        CAPYBARA_FAR_EYE,
        (8, 4, b'e'),
        (7, 5, b'e'),
        (7, 6, b'e'),
        (8, 7, b'e'),
        (10, 3, b'p'),
        (10, 4, b'p'),
        CAPYBARA_OPEN[0],
        CAPYBARA_OPEN[1],
        CAPYBARA_OPEN[2],
        CAPYBARA_OPEN[3],
        CAPYBARA_OPEN[4],
        CAPYBARA_OPEN[5],
        CAPYBARA_OPEN[6],
        CAPYBARA_OPEN[7],
        CAPYBARA_OPEN[8],
        CAPYBARA_OPEN[9],
    ];
    const SAD: [Mark; 13] = [
        CAPYBARA_NOSE[0],
        CAPYBARA_NOSE[1],
        CAPYBARA_FAR_EYE,
        (8, 4, b'e'),
        (9, 5, b'e'),
        (9, 6, b'e'),
        (8, 7, b'e'),
        (10, 6, b'b'),
        (11, 6, b'b'),
        (10, 15, b'e'),
        (9, 16, b'e'),
        (9, 17, b'e'),
        (10, 18, b'e'),
    ];
    const SLEEP: [Mark; 10] = [
        CAPYBARA_NOSE[0],
        CAPYBARA_NOSE[1],
        (8, 20, b'e'),
        (8, 21, b'e'),
        (8, 4, b'e'),
        (8, 5, b'e'),
        (8, 6, b'e'),
        (8, 7, b'e'),
        (9, 16, b'm'),
        (9, 17, b'm'),
    ];
    let marks: &'static [Mark] = match face {
        Face::Neutral => &NEUTRAL,
        Face::Happy => &HAPPY,
        Face::Love => &LOVE,
        Face::Sad => &SAD,
        Face::Sleep => &SLEEP,
    };
    (&[], marks)
}
