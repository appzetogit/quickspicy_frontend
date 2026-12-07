/// Custom clipper creating an organic wave-curved bottom edge for the
/// Auth screen top hero food banner.
///
/// Flutter `CustomClipper<Path>` → an SVG path string builder; render with
/// react-native-svg (`<ClipPath><Path d={new HeroCurveClipper().getClip(w, h)} /></ClipPath>`).
export class HeroCurveClipper {
  getClip(width: number, height: number): string {
    const w = width;
    const h = height;
    const p: string[] = [];
    // Start at top-left, line down to left curve start
    p.push('M0 0');
    p.push(`L0 ${h * 0.78}`);
    // First crest and valley to center
    p.push(`C${w * 0.22} ${h * 0.62} ${w * 0.35} ${h * 1.02} ${w * 0.5} ${h * 0.82}`);
    // Second valley and crest to right edge
    p.push(`C${w * 0.65} ${h * 0.62} ${w * 0.78} ${h * 1.02} ${w} ${h * 0.78}`);
    // Line to top-right corner and close path
    p.push(`L${w} 0`);
    p.push('Z');
    return p.join(' ');
  }

  shouldReclip(): boolean {
    return false;
  }
}
