import { Audio, InterruptionModeAndroid, InterruptionModeIOS, type AVPlaybackSource } from 'expo-av';

import { Provider } from '../state/riverpod';

export const audioServiceProvider = Provider<AudioService>(() => {
  return new AudioService();
});

/** Bundled sounds, keyed by their path under assets/ (RN cannot `require` a runtime path). */
const _assets: Record<string, AVPlaybackSource> = {
  'audio/new_order.mp3': require('../../../assets/audio/new_order.mp3'),
  'audio/refresh.mp4': require('../../../assets/audio/refresh.mp4'),
};

/**
 * Alarm-style playback: still audible with the app backgrounded and ducks
 * other audio. RN: expo-av cannot route to Android's alarm stream
 * (usageType: alarm); it plays on the media stream instead.
 */
async function _setAlarmContext(): Promise<void> {
  await Audio.setAudioModeAsync({
    playsInSilentModeIOS: true,
    staysActiveInBackground: true,
    interruptionModeIOS: InterruptionModeIOS.DuckOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });
}

/** One reusable player (audioplayers' `AudioPlayer`). */
class AudioPlayer {
  private _sound: Audio.Sound | null = null;
  private _loop = false;
  private _volume = 1.0;

  setReleaseModeLoop(): void {
    this._loop = true;
  }

  setVolume(v: number): void {
    this._volume = v;
  }

  async play(asset: string): Promise<void> {
    const source = _assets[asset];
    if (source == null) throw new Error(`Unable to load asset: assets/${asset}`);
    await this.stop();
    const { sound } = await Audio.Sound.createAsync(source, {
      shouldPlay: true,
      isLooping: this._loop,
      volume: this._volume,
    });
    this._sound = sound;
    if (!this._loop) {
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish && this._sound === sound) {
          this._sound = null;
          void sound.unloadAsync().catch(() => {});
        }
      });
    }
  }

  async stop(): Promise<void> {
    const s = this._sound;
    this._sound = null;
    if (s) {
      try {
        await s.stopAsync();
      } finally {
        await s.unloadAsync().catch(() => {});
      }
    }
  }
}

export class AudioService {
  private readonly _player = new AudioPlayer();

  /** Its own player, so a refresh chime mid-order cannot cut the ring off. */
  private readonly _ringPlayer = new AudioPlayer();

  /**
   * The "order cancelled" alarm. Separate from [_ringPlayer]: the new-order
   * dialog stops that one when the order is withdrawn — the very moment this
   * alarm starts — and it used to silence the alarm after a few seconds.
   */
  private readonly _cancelPlayer = new AudioPlayer();

  /** Loops until [stopCancelAlarm]; no time limit, the owner must confirm. */
  async playCancelAlarm(): Promise<void> {
    try {
      await _setAlarmContext();
      this._cancelPlayer.setReleaseModeLoop();
      this._cancelPlayer.setVolume(1.0);
      await this._cancelPlayer.play('audio/new_order.mp3');
    } catch (e) {
      console.log(`[AudioService] cancel alarm failed to start: ${e}`);
    }
  }

  async stopCancelAlarm(): Promise<void> {
    try {
      await this._cancelPlayer.stop();
    } catch (e) {
      console.log(`[AudioService] cancel alarm failed to stop: ${e}`);
    }
  }

  async playRefreshSound(): Promise<void> {
    try {
      await this._player.play('audio/refresh.mp4');
    } catch {
      // Ignore errors for sound playback
    }
  }

  /**
   * The incoming-order ringtone. Loops until [stopNewOrderRing] — accepting
   * or rejecting is the only thing that stops it, which is the whole point:
   * an alert that goes quiet by itself is one nobody notices.
   *
   * Same file the native overlay uses (`res/raw/new_order.mp3`); this copy
   * covers the foreground case, where the in-app dialog shows instead.
   *
   * Bumped by every play and stop. Starting takes several awaited steps; a
   * stop landing in between (order accepted, dialog closed) used to run
   * before anything played, and the start then looped with nothing left to
   * stop it. A play only proceeds while it is still the current one.
   */
  private _ringGeneration = 0;

  /** Backstop: whatever path is missed, the ring cannot outlive this. */
  private _ringWatchdog: ReturnType<typeof setTimeout> | null = null;
  private static readonly _maxRingMs = 5 * 60 * 1000;

  async playNewOrderRing(): Promise<void> {
    const generation = ++this._ringGeneration;
    try {
      await _setAlarmContext();
      this._ringPlayer.setReleaseModeLoop();
      this._ringPlayer.setVolume(1.0);
      if (generation !== this._ringGeneration) return; // stopped before it began
      await this._ringPlayer.play('audio/new_order.mp3');
      if (generation !== this._ringGeneration) {
        await this._ringPlayer.stop(); // stopped while it was starting
        return;
      }
      if (this._ringWatchdog) clearTimeout(this._ringWatchdog);
      this._ringWatchdog = setTimeout(() => {
        if (generation === this._ringGeneration) void this.stopNewOrderRing();
      }, AudioService._maxRingMs);
    } catch (e) {
      // Never let a bad asset take the order dialog down with it — but say so,
      // because a silently dead ringtone is exactly the bug being fixed here.
      console.log(`[AudioService] new-order ring failed to start: ${e}`);
    }
  }

  async stopNewOrderRing(): Promise<void> {
    this._ringGeneration++;
    if (this._ringWatchdog) clearTimeout(this._ringWatchdog);
    this._ringWatchdog = null;
    try {
      await this._ringPlayer.stop();
    } catch (e) {
      console.log(`[AudioService] new-order ring failed to stop: ${e}`);
    }
  }
}
