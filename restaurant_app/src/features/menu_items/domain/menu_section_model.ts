import { FoodItemModel } from './food_item_model';

export class MenuSectionModel {
  readonly id: string;
  readonly categoryId: string | null;
  readonly name: string;
  readonly image: string;
  readonly items: FoodItemModel[];

  constructor(p: { id: string; categoryId: string | null; name: string; image: string; items: FoodItemModel[] }) {
    this.id = p.id;
    this.categoryId = p.categoryId;
    this.name = p.name;
    this.image = p.image;
    this.items = p.items;
  }

  static fromJson(json: Record<string, any>): MenuSectionModel {
    const items = (Array.isArray(json['items']) ? json['items'] : []).map((e: any) =>
      FoodItemModel.fromJson({ ...e }),
    );
    return new MenuSectionModel({
      id: String(json['id'] ?? ''),
      categoryId: json['categoryId'] == null ? null : String(json['categoryId']),
      name: String(json['name'] ?? 'Menu'),
      image: String(json['image'] ?? ''),
      items,
    });
  }
}
