import { exploringHereProvider } from '../../home/viewmodels/user_location_provider';
import { Notifier, NotifierProvider } from '../../../core/state/riverpod';

import { Failure, NotFoundFailure, ValidationFailure } from '../../../core/error/failures';
import type { AddressRemoteDataSource } from '../../../data/datasources/address_remote_datasource';
import { AddressModel } from '../../../data/models/address_model';
import { addressRemoteDataSourceProvider } from '../../../di/address_providers';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';

/// Saved addresses, backed by `/food/user/addresses`.
///
/// Guests hold an empty list — the endpoint is Bearer-only — and the list
/// reloads automatically when the user logs in or out.
export class AddressViewModel extends Notifier<AddressModel[]> {
  private get _remote(): AddressRemoteDataSource {
    return this.ref.read(addressRemoteDataSourceProvider);
  }

  isLoading = false;
  error: string | null = null;

  /// Goes up when the customer signs in or out, so an answer for the last one
  /// is not shown to the next.
  private _session = 0;
  private _loading: Promise<void> | null = null;
  /// The address picked here that the server has not confirmed yet.
  private _picked: string | null = null;
  private _saving: Promise<unknown> = Promise.resolve();

  build(): AddressModel[] {
    // Reload whenever the session changes.
    this.ref.listen(authViewModelProvider, (previous, next) => {
      if (previous?.value?.id !== next.value?.id) {
        this._session++;
        this._loading = null;
        this._picked = null;
        if (next.value == null) {
          this.state = [];
        } else {
          void this.load();
        }
      }
    });

    if (this.ref.read(authViewModelProvider).value != null) {
      void this.load();
    }
    return [];
  }

  /// Calls made while one is running share it.
  load(): Promise<void> {
    if (this._loading != null) return this._loading;
    const run: Promise<void> = this._load().finally(() => {
      if (this._loading === run) this._loading = null;
    });
    this._loading = run;
    return run;
  }

  private async _load(): Promise<void> {
    const session = this._session;
    this.isLoading = true;
    this.error = null;
    try {
      const list = await this._remote.getAddresses();
      if (session !== this._session) return;
      const picked = this._picked;
      this.state =
        picked != null && list.some((a) => a.id === picked)
          ? list.map((a) => a.copyWith({ isDefault: a.id === picked }))
          : list;
    } catch (e) {
      if (session !== this._session) return;
      // Keep the last-known-good list on a transient failure (e.g. a timeout)
      // instead of wiping it — that made checkout think there was no address.
      this.error = this._messageOf(e);
      this._log(`load() failed: ${e}`);
    } finally {
      this.isLoading = false;
    }
  }

  /// Case- and whitespace-insensitive identity of a place, matching the
  /// server's duplicate check.
  private static _placeKey(a: AddressModel): string {
    return [a.type, a.street, a.city, a.state, a.zipCode]
      .map((v) => v.trim().toLowerCase().replace(/\s+/g, ' '))
      .join('|');
  }

  /// Saves [address] and returns the saved copy, or null on failure.
  ///
  /// [makeDefault] false keeps the customer's own selected address — for a
  /// place they are ordering to for someone else.
  async addAddress(address: AddressModel, { makeDefault = true }: { makeDefault?: boolean } = {}): Promise<AddressModel | null> {
    // Saving a place that is already saved used to add a second, identical row.
    // Pick the existing one instead.
    const key = AddressViewModel._placeKey(address);
    for (const existing of this.state) {
      if (AddressViewModel._placeKey(existing) === key) {
        // Same place, but perhaps a new person or name for it: keep the new one.
        const updated = address.copyWith({ id: existing.id, isDefault: existing.isDefault });
        if (!(await this.editAddress(updated))) return null;
        if (makeDefault) {
          void this.setDefaultAddress(existing.id);
          this.ref.read(exploringHereProvider.notifier).set(false);
        }
        return updated;
      }
    }

    try {
      const created = await this._remote.addAddress(address);
      if (!makeDefault) {
        this.state = [...this.state.filter((a) => a.id !== created.id), created.copyWith({ isDefault: false })];
        return created;
      }
      const defaultCreated = created.copyWith({ isDefault: true });
      // The server answers a duplicate with the address it already has, so an
      // id already in the list must replace that row rather than be appended.
      this.state = [
        ...this.state.filter((a) => a.id !== created.id).map((a) => a.copyWith({ isDefault: false })),
        defaultCreated,
      ];
      // A newly saved delivery address is where the customer is now ordering
      // to, which ends browsing by "current location". After the list, so the
      // app moves once and not to the old address first.
      this.ref.read(exploringHereProvider.notifier).set(false);
      if (created.id.length > 0) {
        void this.setDefaultAddress(created.id);
      }
      return defaultCreated;
    } catch (e) {
      this.error = this._messageOf(e);
      this._log(`addAddress() failed: ${e}`);
      return null;
    }
  }

  async editAddress(address: AddressModel): Promise<boolean> {
    try {
      const updated = await this._remote.updateAddress(address);
      this.state = this.state.map((a) => (a.id === updated.id ? updated.copyWith({ isDefault: a.isDefault }) : a));
      return true;
    } catch (e) {
      this.error = this._messageOf(e);
      this._log(`editAddress() failed: ${e}`);
      return false;
    }
  }

  async deleteAddress(id: string): Promise<boolean> {
    try {
      await this._remote.deleteAddress(id);
      if (this._picked === id) this._picked = null;
      const wasDefault = this.state.some((a) => a.id === id && a.isDefault);
      const left = this.state.filter((a) => a.id !== id);
      // The server makes the newest remaining address the default; mirror it.
      this.state = wasDefault ? left.map((a, i) => a.copyWith({ isDefault: i === left.length - 1 })) : left;
      return true;
    } catch (e) {
      this.error = this._messageOf(e);
      this._log(`deleteAddress() failed: ${e}`);
      return false;
    }
  }

  /// Moves the order to [id] at once; the server is told behind it. Waiting
  /// for the answer left the app on the old address after the tap. The pick is
  /// kept when the connection drops: the bill and the order both name it.
  setDefaultAddress(id: string): Promise<boolean> {
    this._picked = id;
    if (!this.state.some((a) => a.id === id && a.isDefault)) {
      this.state = this.state.map((a) => a.copyWith({ isDefault: a.id === id }));
    }
    const session = this._session;
    // One at a time, so quick taps end on the last one on the server too.
    const run = this._saving.then(async () => {
      if (session !== this._session || this._picked !== id) return true;
      try {
        await this._remote.setDefault(id);
        if (this._picked === id) this._picked = null;
        return true;
      } catch (e) {
        if (session !== this._session) return false;
        this.error = this._messageOf(e);
        this._log(`setDefaultAddress() failed: ${e}`);
        // Deleted on another phone: show the addresses there really are.
        if (e instanceof ValidationFailure || e instanceof NotFoundFailure) {
          if (this._picked === id) this._picked = null;
          await this.load();
        }
        return false;
      }
    });
    this._saving = run;
    return run;
  }

  private _messageOf(e: unknown): string {
    return e instanceof Failure ? e.message : 'Something went wrong. Please try again.';
  }

  private _log(msg: string) {
    if (__DEV__) console.log(`[Address] ${msg}`);
  }

  get defaultAddress(): AddressModel | null {
    for (const a of this.state) {
      if (a.isDefault) return a;
    }
    return this.state.length === 0 ? null : this.state[this.state.length - 1];
  }
}

export const addressViewModelProvider = NotifierProvider<AddressViewModel, AddressModel[]>(
  () => new AddressViewModel(),
);
