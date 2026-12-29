//! Beacon — a lighthouse with a signal pennant.
//! Shares the retained sprite renderer and every event/companion choreography.
use super::art::{Face, Mark, Patch, Pet};

pub(super) const SANTA: Pet = Pet {
    half: &[
        "...........k",
        "...........k",
        "...........k",
        "...........k",
        "..........kk",
        ".........k55",
        "........k555",
        ".......k5555",
        "......k55555",
        ".....kkkkkkk",
        ".....k166666",
        ".....k166666",
        ".....k166666",
        ".....k166666",
        ".....k166666",
        ".....k166666",
        ".....k166666",
        "....k1666666",
        "....k6666666",
        "....k6666666",
        "....k7777777",
        "....k7777777",
        "...k66666666",
        "...k66666666",
        "...k66666666",
        "...k33333333",
        "...k33333333",
        "...k33kkkkkk",
        "...kkkk.....",
    ],
    patches: &[(
        2,
        12,
        &[
            "CCCCkk",
            "DDDDCCkk",
            "  kkDDCCk",
            "    kkDCCk",
            "      kCCjk",
            "       kjjk",
            "        kk",
        ],
    )],
    step: &[(27, 4, &["kkk", "   "])],
    face,
    pose,
};

fn face(face: Face) -> (&'static [Mark], &'static [Mark]) {
    const NEUTRAL: &[Mark] = &[
        (11, 8, b'e'),
        (11, 9, b'e'),
        (12, 8, b'e'),
        (12, 9, b'e'),
        (13, 8, b'e'),
        (13, 9, b'e'),
    ];
    const HAPPY: &[Mark] = &[(12, 7, b'e'), (11, 8, b'e'), (11, 9, b'e'), (12, 10, b'e')];
    const SAD: &[Mark] = &[(11, 7, b'e'), (12, 8, b'e'), (11, 9, b'e')];
    const SLEEP: &[Mark] = &[(12, 7, b'e'), (12, 8, b'e'), (12, 9, b'e')];
    match face {
        Face::Neutral => (NEUTRAL, &[(17, 11, b's'), (17, 12, b's')]),
        Face::Happy => (
            HAPPY,
            &[
                (17, 10, b'e'),
                (17, 11, b'e'),
                (17, 12, b'e'),
                (17, 13, b'e'),
                (18, 11, b'm'),
                (18, 12, b'm'),
            ],
        ),
        Face::Love => (
            HAPPY,
            &[
                (13, 6, b'g'),
                (13, 7, b'g'),
                (13, 16, b'g'),
                (13, 17, b'g'),
                (17, 11, b'm'),
                (17, 12, b'm'),
            ],
        ),
        Face::Sad => (
            SAD,
            &[
                (13, 17, b'b'),
                (14, 17, b'B'),
                (17, 11, b'e'),
                (17, 12, b'e'),
            ],
        ),
        Face::Sleep => (SLEEP, &[(17, 11, b'm'), (17, 12, b'm')]),
    }
}

fn pose(face: Face, step: bool) -> &'static [Patch] {
    match (face, step) {
        // A raised peach hand with a white cuff, as in the reference. The
        // second step lifts the hand; it never shifts the face or beard.
        (Face::Happy | Face::Love, false) => &[
            (23, 21, &["     ", "     ", "     ", "     ", "     "]),
            (
                18,
                21,
                &[
                    ".kk..", "kNNk.", ".kNNk", "..kk.", ".kjk.", "kCCk.", "kCDk.", ".kk..",
                ],
            ),
        ],
        (Face::Happy | Face::Love, true) => &[
            (23, 21, &["     ", "     ", "     ", "     ", "     "]),
            (
                17,
                21,
                &[
                    ".kk..", "kNNk.", ".kNNk", "..kk.", ".kjk.", "kCCk.", "kCDk.", ".kk..",
                ],
            ),
        ],
        _ => &[],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_signal_pennant_connects_to_its_light_and_stays_identical_in_every_pose() {
        let reference = SANTA.body(Face::Neutral, false);
        // Search only the pennant region, excluding the body and feet.
        let connected = (6..8).any(|y| {
            (18..22).any(|x| {
                matches!(reference[y][x], b'C' | b'D' | b'E')
                    && [(y + 1, x), (y, x + 1)]
                        .into_iter()
                        .any(|(y, x)| matches!(reference[y][x], b'j' | b's'))
            })
        });
        assert!(connected, "the beacon lamp must connect to its pennant");
        for face in Face::ALL {
            for step in [false, true] {
                assert_eq!(&SANTA.grid(face, step)[..11], &reference[..11]);
            }
        }
    }
}
