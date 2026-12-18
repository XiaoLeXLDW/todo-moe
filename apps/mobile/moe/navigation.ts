/** Capture is an action, never a selected page. Keep GTD routes reachable in More. */
export const MOE_TABS = ['focus', 'projects', 'inbox'] as const;

// Both sides reserve two touch targets, an outer inset and a gap to the title.
// Keeping the same title slot on all three tabs avoids shifting the area label.
export function tabHeaderLayout(width: number, sideInset: number) {
  const side = 8 + sideInset;
  const gap = 8;
  const button = 48;
  const available = width - 2 * (side + gap);
  const titleWidth = Math.max(0, Math.min(80, available - 4 * button));
  const areaWidth = Math.min(160, (available - titleWidth) / 2 - button);
  return { side, gap, button, titleWidth, areaWidth };
}

export function moeTabLabel(route: string, chinese: boolean) {
  const labels: Record<string, [string, string]> = { focus: ['今天', 'Today'], projects: ['清单', 'Lists'], inbox: ['收件箱', 'Inbox'] };
  return labels[route]?.[chinese ? 0 : 1] ?? route;
}
