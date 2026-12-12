/** Small shared vocabulary for the content surfaces and floating controls. */
export const MOE_VISUAL = {
    pageGutter: 16,
    contentMaxWidth: 760,
    panelRadius: 28,
    cardRadius: 18,
    fieldRadius: 16,
    controlRadius: 14,
    pillRadius: 999,
    // Three 104dp slots at most, plus the 4dp lens gutter on each side.
    bar: { height: 64, inset: 4, gap: 12, maxWidth: 396, captureSize: 64, bottomGap: 14 },
    motion: {
        pressMs: 110,
        settleMs: 180,
        keyboardMs: 220,
        sheetSpring: { damping: 22, stiffness: 300, mass: 0.72 },
        lensSpring: { damping: 24, stiffness: 310, mass: 0.8 },
    },
} as const;
