import { PermissionsAndroid, Platform } from 'react-native';
import Voice, { type SpeechErrorEvent, type SpeechResultsEvent } from '@react-native-voice/voice';

function deviceLocale(): string {
  try {
    const l = Intl.DateTimeFormat().resolvedOptions().locale;
    if (l && l.length > 0) return l;
  } catch (_) {}
  return 'en-IN';
}

/** Platform service encapsulating Speech-to-Text and microphone permissions. */
export class SpeechService {
  private _isInitialized = false;
  private _isListening = false;

  get isListening(): boolean {
    return this._isListening;
  }
  get isInitialized(): boolean {
    return this._isInitialized;
  }

  async hasPermission(): Promise<boolean> {
    try {
      if (Platform.OS === 'web') {
        console.log('[VOICE] Permission status: granted (Web)');
        return true;
      }
      if (Platform.OS !== 'android') {
        // RN: iOS asks for microphone + speech recognition itself on the
        // first Voice.start(); there is no separate status to read here.
        console.log('[VOICE] Permission status: granted');
        return true;
      }
      const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      console.log(`[VOICE] Permission status: ${granted ? 'granted' : 'denied'}`);
      return granted;
    } catch (e) {
      console.log(`[VOICE] Permission status check exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      return true;
    }
  }

  async requestPermission(): Promise<boolean> {
    try {
      if (Platform.OS !== 'android') return true;
      const status = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      const name =
        status === PermissionsAndroid.RESULTS.GRANTED
          ? 'granted'
          : status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
            ? 'permanentlyDenied'
            : 'denied';
      console.log(`[VOICE] Permission status after request: ${name}`);
      return status === PermissionsAndroid.RESULTS.GRANTED;
    } catch (e) {
      console.log(`[VOICE] Permission request exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      return true;
    }
  }

  async initialize(): Promise<boolean> {
    if (this._isInitialized) {
      console.log('[VOICE] Speech initialized: true (already initialized)');
      return true;
    }
    try {
      Voice.onSpeechError = (e: SpeechErrorEvent) => {
        console.log(`[VOICE] onError: ${e.error?.message ?? e.error?.code ?? 'unknown'}`);
      };
      Voice.onSpeechStart = () => {
        this._isListening = true;
        console.log('[VOICE] onStatus: listening');
      };
      Voice.onSpeechEnd = () => {
        this._isListening = false;
        console.log('[VOICE] onStatus: notListening');
      };
      const available = await Voice.isAvailable();
      this._isInitialized = !!available;
      console.log(`[VOICE] Speech initialized: ${this._isInitialized}`);
      return this._isInitialized;
    } catch (e) {
      console.log(`[VOICE] Speech init exception: ${e}\n${(e as Error)?.stack ?? ''}`);
      this._isInitialized = false;
      return false;
    }
  }

  async startListening({
    onResult,
    onError,
    onDone,
  }: {
    onResult: (recognizedText: string) => void;
    onError: (error: string) => void;
    onDone: () => void;
  }): Promise<void> {
    try {
      const hasPerm = await this.hasPermission();
      if (!hasPerm) {
        const granted = await this.requestPermission();
        if (!granted) {
          onError('Microphone permission denied. Please enable it in device Settings.');
          return;
        }
      }

      const initialized = await this.initialize();
      if (!initialized) {
        onError('Voice recognition unavailable on this device/browser.');
        return;
      }

      // Partial results stream in as the customer speaks; the final one ends
      // the session (speech_to_text's `finalResult`).
      Voice.onSpeechPartialResults = (e: SpeechResultsEvent) => {
        const words = e.value?.[0] ?? '';
        console.log(`[VOICE] Recognized text: "${words}"`);
        onResult(words);
      };
      Voice.onSpeechResults = (e: SpeechResultsEvent) => {
        const words = e.value?.[0] ?? '';
        console.log(`[VOICE] Recognized text: "${words}"`);
        onResult(words);
        this._isListening = false;
        console.log('[VOICE] Listening stopped');
        onDone();
      };
      // cancelOnError: false — errors are logged, the session is not torn down here.
      Voice.onSpeechError = (e: SpeechErrorEvent) => {
        this._isListening = false;
        console.log(`[VOICE] onError: ${e.error?.message ?? e.error?.code ?? 'unknown'}`);
      };

      console.log('[VOICE] Listening started');
      this._isListening = true;
      await Voice.start(deviceLocale(), {
        // Android: partial results + "search" style (short query) recognition.
        EXTRA_PARTIAL_RESULTS: true,
        EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_WEB_SEARCH',
      });
    } catch (e) {
      this._isListening = false;
      console.log(`[VOICE] Caught exception in startListening: ${e}\n${(e as Error)?.stack ?? ''}`);
      onError(`Unable to start speech recognition: ${e}`);
    }
  }

  async stopListening(): Promise<void> {
    try {
      if (this._isListening) {
        console.log('[VOICE] Listening stopped');
        this._isListening = false;
        await Voice.stop();
      }
    } catch (e) {
      console.log(`[VOICE] Caught exception in stopListening: ${e}\n${(e as Error)?.stack ?? ''}`);
    }
  }

  async cancelListening(): Promise<void> {
    try {
      if (this._isListening) {
        console.log('[VOICE] Listening stopped (canceled)');
        this._isListening = false;
        await Voice.cancel();
      }
    } catch (e) {
      console.log(`[VOICE] Caught exception in cancelListening: ${e}\n${(e as Error)?.stack ?? ''}`);
    }
  }
}
