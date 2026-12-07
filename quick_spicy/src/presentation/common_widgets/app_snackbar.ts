import { TopToast, TopToastType } from './top_toast';

export enum AppSnackbarType {
  success = 'success',
  error = 'error',
  warning = 'warning',
  info = 'info',
}

/** Flutter `SnackBarAction(label:, onPressed:)`. */
export interface SnackBarAction {
  label: string;
  onPressed: () => void;
}

/** Options shared by every AppSnackbar call. [duration] is in milliseconds (default 2000). */
export interface AppSnackbarOptions {
  duration?: number;
  action?: SnackBarAction | null;
}

/**
 * Every app message, shown as the themed top toast — never a bottom
 * SnackBar. An [action] (e.g. Undo) becomes a button on the toast.
 */
export class AppSnackbar {
  private constructor() {}

  static show(
    message: string,
    { type = AppSnackbarType.info, duration = 2000, action }: AppSnackbarOptions & { type?: AppSnackbarType } = {},
  ) {
    const toastType =
      type === AppSnackbarType.success
        ? TopToastType.success
        : type === AppSnackbarType.error
          ? TopToastType.error
          : type === AppSnackbarType.warning
            ? TopToastType.warning
            : TopToastType.info;
    TopToast.show(message, {
      type: toastType,
      // An action needs time to be read and tapped.
      duration: action != null && duration < 4000 ? 4000 : duration,
      actionLabel: action?.label,
      onAction: action?.onPressed,
    });
  }

  static success(message: string, { duration = 2000, action }: AppSnackbarOptions = {}) {
    AppSnackbar.show(message, { type: AppSnackbarType.success, duration, action });
  }

  static error(message: string, { duration = 2000, action }: AppSnackbarOptions = {}) {
    AppSnackbar.show(message, { type: AppSnackbarType.error, duration, action });
  }

  static warning(message: string, { duration = 2000, action }: AppSnackbarOptions = {}) {
    AppSnackbar.show(message, { type: AppSnackbarType.warning, duration, action });
  }

  static info(message: string, { duration = 2000, action }: AppSnackbarOptions = {}) {
    AppSnackbar.show(message, { type: AppSnackbarType.info, duration, action });
  }
}
