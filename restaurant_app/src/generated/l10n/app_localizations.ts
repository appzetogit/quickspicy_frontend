/**
 * Port of the gen-l10n output. Callers look up strings with
 * `AppLocalizations.of()` (Dart `AppLocalizations.of(context)`).
 * RN: no LocalizationsDelegate — English is the only locale, so `of()`
 * returns the English instance directly.
 */
export abstract class AppLocalizations {
  readonly localeName: string;

  constructor(locale: string) {
    this.localeName = locale;
  }

  static of(): AppLocalizations | null {
    return lookupAppLocalizations("en");
  }

  /** A list of this localizations delegate's supported locales. */
  static readonly supportedLocales: readonly string[] = ["en"];

  /** In en, this message translates to: **'QuickSpicy Restaurant Partner'** */
  abstract get appName(): string;

  /** In en, this message translates to: **'Hello {user}'** */
  abstract exitMessage(user: unknown): string;
}

export function lookupAppLocalizations(locale: string): AppLocalizations {
  // Lookup logic when only language code is specified.
  switch (locale.split(/[-_]/)[0]) {
    case "en": {
      // Required lazily: app_localizations_en extends this module's class.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { AppLocalizationsEn } =
        require("./app_localizations_en") as typeof import("./app_localizations_en");
      return new AppLocalizationsEn();
    }
  }
  throw new Error(
    `AppLocalizations.delegate failed to load unsupported locale "${locale}". This is likely ` +
      "an issue with the localizations generation tool. Please file an issue " +
      "on GitHub with a reproducible sample app and the gen-l10n configuration " +
      "that was used.",
  );
}
