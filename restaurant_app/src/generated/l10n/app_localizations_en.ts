import { AppLocalizations } from "./app_localizations";

/** The translations for English (`en`). */
export class AppLocalizationsEn extends AppLocalizations {
  constructor(locale = "en") {
    super(locale);
  }

  get appName(): string {
    return "QuickSpicy Restaurant Partner";
  }

  exitMessage(user: unknown): string {
    return `Hello ${String(user)}`;
  }
}
