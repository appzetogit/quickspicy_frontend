import { AppLocalizations } from '../../generated/l10n/app_localizations';

/**
 * Port of `extension LocalizationsExtension on BuildContext`
 * (`context.l10n` / `context.localization`). BuildContext is dropped, so the
 * getters become plain functions returning the (English) localizations.
 */
export function l10n(): AppLocalizations {
  return AppLocalizations.of()!;
}

export function localization(): AppLocalizations {
  return AppLocalizations.of()!;
}

/** Extension-style aliases (`<extensionName><Member>`). */
export const localizationsExtensionL10n = l10n;
export const localizationsExtensionLocalization = localization;
