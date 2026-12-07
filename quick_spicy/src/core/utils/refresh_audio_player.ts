import { Audio, type AVPlaybackStatus } from 'expo-av';

/**
 * A singleton audio player for the pull-to-refresh sound
 * ('assets/audio/refresh.mp4'). Dart used `video_player`; this uses expo-av.
 *
 * `new RefreshAudioPlayer()` always returns the same instance (Dart factory).
 */
export class RefreshAudioPlayer {
  private static _instance: RefreshAudioPlayer | null = null;

  private _controller: Audio.Sound | null = null;
  private _isInitialized = false;
  private _isPlaying = false;

  constructor() {
    if (RefreshAudioPlayer._instance != null) return RefreshAudioPlayer._instance;
    RefreshAudioPlayer._instance = this;
  }

  static get instance(): RefreshAudioPlayer {
    return new RefreshAudioPlayer();
  }

  /**
   * Initializes the audio controller. Call this early (e.g. in main or home
   * screen init) so there's no delay when pull-to-refresh happens.
   */
  async init(): Promise<void> {
    if (this._isInitialized) return;
    try {
      const { sound } = await Audio.Sound.createAsync(require('../../../assets/audio/refresh.mp4'), {
        isLooping: false,
        shouldPlay: false,
      });
      this._controller = sound;
      this._isInitialized = true;

      sound.setOnPlaybackStatusUpdate((status: AVPlaybackStatus) => {
        if (status.isLoaded) {
          if (status.didJustFinish) {
            this._isPlaying = false;
          }
        }
      });
    } catch (e) {
      if (__DEV__) console.log(`Failed to initialize refresh audio: ${e}`);
    }
  }

  /**
   * Plays the refresh sound from the beginning.
   * If it's already playing, it won't restart.
   */
  async play(): Promise<void> {
    if (!this._isInitialized || this._controller == null) {
      await this.init();
    }
    if (this._controller == null || !this._isInitialized) return;

    if (this._isPlaying) return; // Prevent overlapping audio

    this._isPlaying = true;
    try {
      await this._controller.setPositionAsync(0);
      await this._controller.playAsync();
    } catch (e) {
      this._isPlaying = false;
      if (__DEV__) console.log(`Error playing refresh audio: ${e}`);
    }
  }

  dispose(): void {
    void this._controller?.unloadAsync().catch(() => {});
    this._controller = null;
    this._isInitialized = false;
  }
}
