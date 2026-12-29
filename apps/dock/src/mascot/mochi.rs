//! Comet — a violet meteor with a forked tail.
use super::art::{Face, Mark, Patch, Pet};

pub(super) const MOCHI: Pet = Pet {
    half: &[
        "..kk.....kk.",
        "..k4kk..k34k",
        "...k43kk3333",
        "...k43333333",
        "..k336666666",
        "..k366666666",
        "..k366666666",
        "..k366666666",
        "..k366666666",
        "..k366666666",
        "..k366666666",
        "..k336666666",
        "...k43333333",
        "....k4444444",
        ".....kkkkkkk",
    ],
    patches: &[],
    step: &[],
    face: mochi_face,
    pose: mochi_pose,
};

pub(super) const MOCHI_HAND: &[&str] = &[".kkk.", "kWWWk", "kWWWk", "kVVVk", ".kkk."];

/// Its hands: low at its sides, raised when happy, one at its mouth when
/// curious; mid-step, the left one a row higher.
pub(super) fn mochi_pose(face: Face, step: bool) -> &'static [Patch] {
    match (face, step) {
        (Face::Happy, false) => &[(6, 0, MOCHI_HAND), (6, 19, MOCHI_HAND)],
        (Face::Happy, true) => &[(5, 0, MOCHI_HAND), (6, 19, MOCHI_HAND)],
        (Face::Neutral, false) => &[(10, 7, MOCHI_HAND)],
        (Face::Neutral, true) => &[(9, 7, MOCHI_HAND)],
        (_, false) => &[(10, 0, MOCHI_HAND), (10, 19, MOCHI_HAND)],
        (_, true) => &[(9, 0, MOCHI_HAND), (10, 19, MOCHI_HAND)],
    }
}

pub(super) fn mochi_face(face: Face) -> (&'static [Mark], &'static [Mark]) {
    match face {
        // Round dot eyes.
        Face::Neutral => (
            &[(7, 8, b'e'), (7, 9, b'e'), (8, 8, b'e'), (8, 9, b'e')],
            &[],
        ),
        Face::Happy => (
            &[(8, 6, b'e'), (7, 7, b'e'), (7, 8, b'e'), (8, 9, b'e')],
            &[],
        ),
        // Tall eyes and blushing.
        Face::Love => (
            &[(6, 8, b'e'), (7, 8, b'e'), (9, 6, b'p'), (9, 7, b'p')],
            &[],
        ),
        Face::Sad => (
            &[(7, 6, b'e'), (8, 7, b'e'), (8, 8, b'e'), (7, 9, b'e')],
            &[(9, 15, b'b'), (10, 15, b'b')],
        ),
        Face::Sleep => (&[(8, 6, b'e'), (8, 7, b'e'), (8, 8, b'e')], &[]),
    }
}
