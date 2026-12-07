/** Flutter `Size`. */
export interface Size {
  width: number;
  height: number;
}

/**
 * Helper that draws a rectangular ticket with scalloped, bitten-out notches in
 * all four corners. Returns an SVG path string (react-native-svg `<Path d>`).
 *
 * Every `arcToPoint(..., clockwise: false)` maps to an SVG arc with sweep 0.
 */
export function ticketOutlinePath(size: Size, notch: number): string {
  const { width, height } = size;
  return [
    // Top-Left corner start
    `M${notch} 0`,
    // Top edge
    `L${width - notch} 0`,
    // Top-Right corner notch
    `A${notch} ${notch} 0 0 0 ${width} ${notch}`,
    // Right edge
    `L${width} ${height - notch}`,
    // Bottom-Right corner notch
    `A${notch} ${notch} 0 0 0 ${width - notch} ${height}`,
    // Bottom edge
    `L${notch} ${height}`,
    // Bottom-Left corner notch
    `A${notch} ${notch} 0 0 0 0 ${height - notch}`,
    // Left edge
    `L0 ${notch}`,
    // Top-Left corner notch
    `A${notch} ${notch} 0 0 0 ${notch} 0`,
    'Z',
  ].join(' ');
}

/**
 * `ClipPath(clipper: TicketCardClipper(notch))`. RN has no view clipping by
 * path, so callers draw the ticket's fill with this path in an Svg and lay the
 * content on top (see ReferralTicketCard).
 */
export class TicketCardClipper {
  readonly notch: number;

  constructor({ notch = 14.0 }: { notch?: number } = {}) {
    this.notch = notch;
  }

  getClip(size: Size): string {
    return ticketOutlinePath(size, this.notch);
  }

  shouldReclip(oldClipper: TicketCardClipper): boolean {
    return oldClipper.notch !== this.notch;
  }
}
