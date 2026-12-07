import { ApiConfig } from '../../core/config/api_config';
import { asString, str, type Json } from './json_utils';

export class CategoryModel {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;

  constructor(p: { id: string; name: string; imageUrl: string }) {
    this.id = p.id;
    this.name = p.name;
    this.imageUrl = p.imageUrl;
  }

  /**
   * Maps a backend category (`/food/restaurant/categories/public`) or an
   * explore icon (`/food/explore-icons/public`, which uses `iconUrl`/`label`).
   */
  static fromApi(json: Json): CategoryModel {
    return new CategoryModel({
      id: str(json['_id'] ?? json['id'] ?? ''),
      name: str(json['name'] ?? json['label'] ?? ''),
      imageUrl: ApiConfig.resolveMedia(asString(json['image'] ?? json['iconUrl'])),
    });
  }

  static fromJson(json: Json): CategoryModel {
    return new CategoryModel({
      id: json['id'] as string,
      name: json['name'] as string,
      imageUrl: json['imageUrl'] as string,
    });
  }

  toJson(): Json {
    return {
      id: this.id,
      name: this.name,
      imageUrl: this.imageUrl,
    };
  }
}
