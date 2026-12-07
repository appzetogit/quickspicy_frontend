import { Linking, Platform } from 'react-native';

export class MapLauncher {
  /**
   * Opens turn-by-turn directions to [lat],[lng]. Returns false only when
   * nothing on the phone could open them, so the caller can say so.
   *
   * Each option is simply tried, in order: Google Maps' navigation link, then
   * any maps app (`geo:`), then the browser. Asking `canOpenURL` first answers
   * "no" on Android 11+ for anything not declared in the manifest's
   * `<queries>` — so every route was refused and the button did nothing.
   */
  static async launchGoogleMaps(lat: number, lng: number): Promise<boolean> {
    const candidates: string[] = [
      ...(Platform.OS === 'android'
        ? [`google.navigation:q=${lat},${lng}&mode=d`, `geo:${lat},${lng}?q=${lat},${lng}`]
        : []),
      ...(Platform.OS === 'ios'
        ? [`comgooglemaps://?daddr=${lat},${lng}&directionsmode=driving`, `maps://?daddr=${lat},${lng}&dirflg=d`]
        : []),
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    ];
    for (const uri of candidates) {
      try {
        await Linking.openURL(uri);
        return true;
      } catch {
        // Not installed / not handled: try the next option.
      }
    }
    return false;
  }
}
