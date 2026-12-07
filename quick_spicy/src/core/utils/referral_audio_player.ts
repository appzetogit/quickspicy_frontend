import { Audio, type AVPlaybackStatus } from 'expo-av';

/**
 * Singleton audio player for playing the ticket dispensing sound effect
 * ('assets/audio/refferticketcomeout.mp3') exactly once per card creation.
 *
 * `new ReferralAudioPlayer()` always returns the same instance (Dart factory).
 */
export class ReferralAudioPlayer {
  private static _instance: ReferralAudioPlayer | null = null;

  private _controller: Audio.Sound | null = null;
  private _isInitialized = false;
  private _isPlaying = false;

  constructor() {
    if (ReferralAudioPlayer._instance != null) return ReferralAudioPlayer._instance;
    ReferralAudioPlayer._instance = this;
  }

  static get instance(): ReferralAudioPlayer {
    return new ReferralAudioPlayer();
  }

  /** Initializes the audio controller for referral ticket sound. */
  async init(): Promise<void> {
    if (this._isInitialized) return;
    try {
      const { sound } = await Audio.Sound.createAsync(require('../../../assets/audio/refferticketcomeout.mp3'), {
        isLooping: false,
        shouldPlay: false,
      });
      this._controller = sound;
      this._isInitialized = true;

      sound.setOnPlaybackStatusUpdate((status: AVPlaybackStatus) => {
        if (this._controller != null && status.isLoaded) {
          if (status.didJustFinish) {
            this._isPlaying = false;
          }
        }
      });
    } catch (e) {
      if (__DEV__) console.log(`Failed to initialize referral ticket audio: ${e}`);
    }
  }

  /** Plays the ticket dispensing sound effect from the beginning exactly once. */
  async playOnce(): Promise<void> {
    if (!this._isInitialized || this._controller == null) {
      await this.init();
    }
    if (this._controller == null || !this._isInitialized) return;

    if (this._isPlaying) return; // Prevent duplicate overlapping playback

    this._isPlaying = true;
    try {
      await this._controller.setPositionAsync(0);
      await this._controller.playAsync();
    } catch (e) {
      this._isPlaying = false;
      if (__DEV__) console.log(`Error playing referral ticket audio: ${e}`);
    }
  }

  /** Stops playback immediately. */
  async stop(): Promise<void> {
    if (this._controller != null && this._isInitialized) {
      try {
        await this._controller.pauseAsync();
        await this._controller.setPositionAsync(0);
        this._isPlaying = false;
      } catch (e) {
        if (__DEV__) console.log(`Error stopping referral ticket audio: ${e}`);
      }
    }
  }

  /** Releases resources. */
  dispose(): void {
    void this._controller?.unloadAsync().catch(() => {});
    this._controller = null;
    this._isInitialized = false;
    this._isPlaying = false;
  }
}
