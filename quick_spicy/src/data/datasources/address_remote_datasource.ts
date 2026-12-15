import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiPaths } from '../../core/config/api_config';
import { ApiClient } from '../../core/network/api_client';
import { AddressModel } from '../models/address_model';

function isMap(v: unknown): v is Record<string, any> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** `/food/user/addresses` (Bearer). */
export class AddressRemoteDataSource {
  constructor(private readonly _client: ApiClient) {}

  async getAddresses(): Promise<AddressModel[]> {
    const data = await this._client.get<Record<string, any>>(ApiPaths.addresses, {
      cacheTtl: ApiClient.keepForOffline,
    });
    const list = ((Array.isArray(data['addresses']) ? data['addresses'] : []) as unknown[])
      .filter(isMap)
      .map((e) => AddressModel.fromApi(e));
    return this._withSavedNames(list);
  }

  // ponytail: "Save as" names are also kept on the phone, because the live
  // server has no column for them yet and drops the field. Once it returns
  // `customLabel`, the server's value wins and this copy is just a fallback.
  private static readonly _namesKey = 'address_custom_names_v1';

  // ponytail: the receiver's name is also kept on the phone, for a server that
  // has no `contactName` yet. The server's value wins when there is one.
  private static readonly _contactsKey = 'address_contact_names_v1';

  private async _savedNames(key = AddressRemoteDataSource._namesKey): Promise<Record<string, string>> {
    const raw = await AsyncStorage.getItem(key);
    if (raw == null) return {};
    try {
      const decoded = JSON.parse(raw) as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(decoded)) out[`${k}`] = `${v}`;
      return out;
    } catch (_) {
      return {};
    }
  }

  private async _rememberName(id: string, title: string, type: string): Promise<void> {
    if (id.length === 0) return;
    const names = await this._savedNames();
    const custom = title.trim().length > 0 && title.trim().toLowerCase() !== type.toLowerCase();
    if (custom) {
      names[id] = title.trim();
    } else {
      delete names[id];
    }
    await AsyncStorage.setItem(AddressRemoteDataSource._namesKey, JSON.stringify(names));
  }

  private async _rememberContact(id: string, name: string | null): Promise<void> {
    if (id.length === 0) return;
    const names = await this._savedNames(AddressRemoteDataSource._contactsKey);
    if (name != null && name.trim().length > 0) names[id] = name.trim();
    else delete names[id];
    await AsyncStorage.setItem(AddressRemoteDataSource._contactsKey, JSON.stringify(names));
  }

  /** Puts the remembered name on any address the server returned without one. */
  private async _withSavedNames(list: AddressModel[]): Promise<AddressModel[]> {
    const names = await this._savedNames();
    const contacts = await this._savedNames(AddressRemoteDataSource._contactsKey);
    return list.map((a) =>
      a.copyWith({
        title: names[a.id] != null && a.title.toLowerCase() === a.type.toLowerCase() ? names[a.id] : a.title,
        contactName: a.contactName ?? contacts[a.id],
      }),
    );
  }

  private async _named(saved: AddressModel, sent: AddressModel): Promise<AddressModel> {
    await this._rememberName(saved.id, sent.title, sent.type);
    await this._rememberContact(saved.id, sent.contactName);
    return (await this._withSavedNames([saved]))[0];
  }

  async addAddress(address: AddressModel): Promise<AddressModel> {
    const data = await this._client.post<Record<string, any>>(ApiPaths.addresses, {
      body: address.toApiPayload(),
    });
    return this._named(AddressModel.fromApi(data['address'] as Record<string, any>), address);
  }

  async updateAddress(address: AddressModel): Promise<AddressModel> {
    const data = await this._client.patch<Record<string, any>>(`${ApiPaths.addresses}/${address.id}`, {
      // An explicit null, so clearing "Save as" clears it on the server too.
      body: { customLabel: null, ...address.toApiPayload() },
    });
    return this._named(AddressModel.fromApi(data['address'] as Record<string, any>), address);
  }

  async deleteAddress(id: string): Promise<void> {
    await this._client.delete<any>(`${ApiPaths.addresses}/${id}`);
  }

  async setDefault(id: string): Promise<AddressModel> {
    const data = await this._client.patch<Record<string, any>>(`${ApiPaths.addresses}/${id}/default`);
    return AddressModel.fromApi(data['address'] as Record<string, any>);
  }
}
