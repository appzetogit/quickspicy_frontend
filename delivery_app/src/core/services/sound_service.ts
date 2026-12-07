import { Audio, InterruptionModeAndroid, InterruptionModeIOS, type AVPlaybackSource } from 'expo-av';

/**
 * Bundled sounds, keyed by their path under assets/ (RN cannot `require` a
 * path built at runtime). A name not listed here plays nothing, exactly like a
 * missing asset in the Flutter app.
 */
const _assets: Record<string, AVPlaybackSource> = {
  'audio/new_order.mp3': require('../../../assets/audio/new_order.mp3'),
  'audio/print_tab.mp3': require('../../../assets/audio/print_tab.mp3'),
  'audio/referral_ticket_out.mp3': require('../../../assets/audio/referral_ticket_out.mp3'),
  'audio/refresh.mp4': require('../../../assets/audio/refresh.mp4'),
};

/** One reusable player (audioplayers' `AudioPlayer`). */
class Player {
  private sound: Audio.Sound | null = null;

  async stop(): Promise<void> {
    const s = this.sound;
    this.sound = null;
    if (s) {
      try {
        await s.stopAsync();
      } finally {
        await s.unloadAsync().catch(() => {});
      }
    }
  }

  async play(asset: string, opts: { loop?: boolean; volume?: number } = {}): Promise<void> {
    const source = _assets[asset];
    if (source == null) throw new Error(`Unable to load asset: assets/${asset}`);
    await this.stop();
    const { sound } = await Audio.Sound.createAsync(source, {
      shouldPlay: true,
      isLooping: opts.loop ?? false,
      volume: opts.volume ?? 1.0,
    });
    this.sound = sound;
    if (!opts.loop) {
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish && this.sound === sound) {
          this.sound = null;
          void sound.unloadAsync().catch(() => {});
        }
      });
    }
  }
}

/**
 * Plays short sound effects. Falls back to silence (no crash) if the
 * requested asset hasn't been added to assets/audio/ yet.
 *
 * Uses separate players so a short tap sound doesn't cut off a longer
 * machine/ambient effect playing at the same time.
 */
export class SoundService {
  private static readonly _tapPlayer = new Player();
  private static readonly _effectsPlayer = new Player();
  private static readonly _ringtonePlayer = new Player();

  /**
   * Short UI feedback sounds, e.g. `SoundService.playTap('print_tab.mp3')`
   * for a file at assets/audio/print_tab.mp3.
   */
  static async playTap(assetFileName: string): Promise<void> {
    try {
      await SoundService._tapPlayer.stop();
      await SoundService._tapPlayer.play(`sounds/${assetFileName}`);
    } catch {
      // Sound asset not available yet — fail silently.
    }
  }

  /**
   * Longer effects, e.g. `SoundService.playEffect('referral_ticket_out.mp3')`
   * for a file at assets/audio/referral_ticket_out.mp3.
   */
  static async playEffect(assetFileName: string): Promise<void> {
    try {
      await SoundService._effectsPlayer.stop();
      await SoundService._effectsPlayer.play(`sounds/${assetFileName}`);
    } catch {
      // Sound asset not available yet — fail silently.
    }
  }

  static async stopEffect(): Promise<void> {
    try {
      await SoundService._effectsPlayer.stop();
    } catch {
      // ignore
    }
  }

  /**
   * Rings so a new order is audible with the app backgrounded and ducks other
   * audio. RN: expo-av cannot route to Android's alarm stream; it plays on the
   * media stream instead.
   */
  private static async _setRingtoneContext(): Promise<void> {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DuckOthers,
      interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
  }

  /**
   * The incoming-order ringtone, relative to assets/. Named here rather than
   * inline so swapping the file is a one-line change.
   */
  private static readonly _ringtoneAsset = 'audio/new_order.mp3';

  /**
   * True between [playRingtone] and [stopRingtone]. Used only to keep the log
   * honest about whether a stop actually silenced something.
   */
  private static _ringtonePlaying = false;

  static get isRingtonePlaying(): boolean {
    return SoundService._ringtonePlaying;
  }

  /**
   * Bumped by every play and stop. Starting takes several awaited steps; a
   * stop that lands in between (order accepted, screen closed) used to run
   * before anything played, after which the start finished and looped with
   * nothing left to stop it. A play now only proceeds while still current.
   */
  private static _ringGeneration = 0;

  /** Backstop: whatever path is missed, the ring cannot outlive this. */
  private static _ringWatchdog: ReturnType<typeof setTimeout> | null = null;
  private static readonly _maxRing = 5 * 60 * 1000;

  /**
   * Every ringtone transition is logged under this tag. It loops until
   * stopped, so when it won't shut up the log says exactly who started it and
   * whether a stop ever ran: `adb logcat | grep RINGTONE`.
   */
  private static _log(message: string): void {
    console.log(`[RINGTONE] ${message}`);
  }

  /**
   * Looping ringtone for the incoming-order alert. Plays until
   * [stopRingtone] — accept, reject and countdown-expiry all stop it.
   *
   * [source] names the caller, so when it rings twice or won't stop, the log
   * has to say which.
   */
  static async playRingtone({ source = 'unknown' }: { source?: string } = {}): Promise<void> {
    SoundService._log(`play requested by ${source} (already playing: ${SoundService._ringtonePlaying})`);
    const generation = ++SoundService._ringGeneration;
    const superseded = () => generation !== SoundService._ringGeneration;
    try {
      await SoundService._ringtonePlayer.stop();
      await SoundService._setRingtoneContext();
      if (superseded()) {
        SoundService._log(`play by ${source} dropped — stopped before it began`);
        return;
      }
      await SoundService._ringtonePlayer.play(SoundService._ringtoneAsset, { loop: true, volume: 1.0 });
      if (superseded()) {
        await SoundService._ringtonePlayer.stop();
        SoundService._log(`play by ${source} undone — stopped while starting`);
        return;
      }
      SoundService._ringtonePlaying = true;
      if (SoundService._ringWatchdog) clearTimeout(SoundService._ringWatchdog);
      SoundService._ringWatchdog = setTimeout(() => {
        if (generation === SoundService._ringGeneration) void SoundService.stopRingtone({ source: 'watchdog' });
      }, SoundService._maxRing);
      SoundService._log(`playing ${SoundService._ringtoneAsset} (looping) — started by ${source}`);
    } catch (e) {
      // Never let a missing or undecodable asset take down the order alert —
      // but say so. Swallowing this silently is how a dead ringtone survives.
      SoundService._ringtonePlaying = false;
      SoundService._log(`FAILED to start: ${e}`);
      if (e instanceof Error && e.stack) console.log(`[RINGTONE] ${e.stack}`);
    }
  }

  static async stopRingtone({ source = 'unknown' }: { source?: string } = {}): Promise<void> {
    SoundService._log(`stop requested by ${source} (was playing: ${SoundService._ringtonePlaying})`);
    SoundService._ringGeneration++;
    if (SoundService._ringWatchdog) clearTimeout(SoundService._ringWatchdog);
    SoundService._ringWatchdog = null;
    try {
      await SoundService._ringtonePlayer.stop();
      SoundService._ringtonePlaying = false;
      SoundService._log(`stopped by ${source}`);
    } catch (e) {
      SoundService._log(`FAILED to stop: ${e}`);
    }
  }

  /** The built-in platform click sound. RN: no system click API; silent. */
  static tapClick(): void {}

  /** Refresh sound effect */
  static async playRefresh(): Promise<void> {
    try {
      await SoundService._tapPlayer.stop();
      await SoundService._tapPlayer.play('audio/refresh.mp4');
    } catch {
      // Sound asset not available yet — fail silently.
    }
  }
}
