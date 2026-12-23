export class FoodItemModel {
  readonly id: string;
  /** Size/portion choices: `{ id, name, price, otherPrice }`. */
  readonly variants: Array<Record<string, any>>;

  /** Customers' rating of this dish, and how many rated it. */
  readonly rating: number;
  readonly totalRatings: number;
  readonly categoryId: string | null;
  readonly categoryName: string;
  readonly name: string;
  readonly description: string;
  readonly price: number;
  readonly otherPrice: number;
  readonly image: string;
  /** Every photo of the dish, primary first. */
  readonly images: string[];
  /** One short MP4/WebM clip, or '' for none. */
  readonly videoUrl: string;
  readonly foodType: string; // Veg | Non-Veg
  readonly isAvailable: boolean;
  readonly isRecommended: boolean;
  /** Picked for the "Must Try" strip on this restaurant's card in the customer app. */
  readonly isMustTry: boolean;
  readonly approvalStatus: string; // pending | approved | rejected
  readonly rejectionReason: string;
  readonly preparationTime: string;

  constructor(p: {
    id: string;
    categoryId: string | null;
    categoryName: string;
    name: string;
    description: string;
    price: number;
    otherPrice: number;
    image: string;
    images?: string[];
    videoUrl?: string;
    foodType: string;
    isAvailable: boolean;
    isRecommended: boolean;
    isMustTry?: boolean;
    approvalStatus: string;
    rejectionReason: string;
    preparationTime: string;
    variants?: Array<Record<string, any>>;
    rating?: number;
    totalRatings?: number;
  }) {
    this.id = p.id;
    this.categoryId = p.categoryId;
    this.categoryName = p.categoryName;
    this.name = p.name;
    this.description = p.description;
    this.price = p.price;
    this.otherPrice = p.otherPrice;
    this.image = p.image;
    this.images = p.images ?? [];
    this.videoUrl = p.videoUrl ?? '';
    this.foodType = p.foodType;
    this.isAvailable = p.isAvailable;
    this.isRecommended = p.isRecommended;
    this.isMustTry = p.isMustTry ?? false;
    this.approvalStatus = p.approvalStatus;
    this.rejectionReason = p.rejectionReason;
    this.preparationTime = p.preparationTime;
    this.variants = p.variants ?? [];
    this.rating = p.rating ?? 0;
    this.totalRatings = p.totalRatings ?? 0;
  }

  /** This dish with [changes] applied: for a switch that flips before the server answers. */
  copyWith(changes: { isAvailable?: boolean; isMustTry?: boolean }): FoodItemModel {
    return new FoodItemModel({ ...this, ...changes });
  }

  static fromJson(json: Record<string, any>): FoodItemModel {
    const asNum = (v: any): number | null => {
      if (typeof v === 'number') return v;
      const n = Number(String(v ?? '').trim());
      return String(v ?? '').trim() === '' || Number.isNaN(n) ? null : n;
    };
    return new FoodItemModel({
      id: String(json['id'] ?? json['_id'] ?? ''),
      categoryId: json['categoryId'] == null ? null : String(json['categoryId']),
      categoryName: String(json['categoryName'] ?? json['category'] ?? ''),
      name: String(json['name'] ?? ''),
      description: String(json['description'] ?? ''),
      price: asNum(json['price']) ?? 0,
      otherPrice: asNum(json['otherPrice']) ?? 0,
      image: String(json['image'] ?? ''),
      // The whole gallery, primary first. Dishes saved before galleries only
      // have `image`, so that becomes a one-photo gallery.
      images: (() => {
        const list = (Array.isArray(json['images']) ? json['images'] : [])
          .map((e: any) => String(e ?? ''))
          .filter((e: string) => e.length > 0);
        const primary = String(json['image'] ?? '');
        if (list.length === 0 && primary.length > 0) list.push(primary);
        return list;
      })(),
      videoUrl: String(json['videoUrl'] ?? ''),
      foodType: String(json['foodType'] ?? 'Non-Veg'),
      isAvailable: json['isAvailable'] !== false,
      isRecommended: json['isRecommended'] === true,
      isMustTry: json['isMustTry'] === true,
      approvalStatus: String(json['approvalStatus'] ?? 'pending'),
      rejectionReason: String(json['rejectionReason'] ?? ''),
      preparationTime: String(json['preparationTime'] ?? ''),
      rating: asNum(json['rating']) ?? 0,
      totalRatings: Math.trunc(asNum(json['totalRatings']) ?? 0),
      // Size/portion choices (Small, Medium, Large), each with its server id
      // so an edit updates the row instead of replacing it.
      variants: ((Array.isArray(json['variants'] ?? json['variations']) ? (json['variants'] ?? json['variations']) : []) as any[])
        .filter((v) => v != null && typeof v === 'object' && !Array.isArray(v))
        .map((v) => ({
          id: String(v['id'] ?? v['_id'] ?? ''),
          name: String(v['name'] ?? ''),
          price: asNum(v['price']) ?? 0,
          otherPrice: asNum(v['otherPrice']) ?? 0,
        }))
        .filter((v) => v.name.length > 0),
    });
  }

  get isVeg(): boolean {
    return this.foodType === 'Veg';
  }
  get isPending(): boolean {
    return this.approvalStatus === 'pending';
  }
  get isApproved(): boolean {
    return this.approvalStatus === 'approved';
  }
}
