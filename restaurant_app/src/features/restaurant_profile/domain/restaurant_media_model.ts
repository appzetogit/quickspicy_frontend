export class RestaurantMediaModel {
  readonly coverImage: string;
  readonly galleryImages: string[];
  readonly maxGalleryImages: number;

  constructor(p: { coverImage: string; galleryImages: string[]; maxGalleryImages: number }) {
    this.coverImage = p.coverImage;
    this.galleryImages = p.galleryImages;
    this.maxGalleryImages = p.maxGalleryImages;
  }

  static fromJson(json: Record<string, any>): RestaurantMediaModel {
    const gallery = json['galleryImages'];
    const max = json['maxGalleryImages'];
    return new RestaurantMediaModel({
      coverImage: (json['coverImage'] ?? '').toString(),
      galleryImages: Array.isArray(gallery) ? (gallery as any[]).map((e) => String(e)) : [],
      maxGalleryImages: typeof max === 'number' ? Math.trunc(max) : 10,
    });
  }
}
