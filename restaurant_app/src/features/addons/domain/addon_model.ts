export class AddonModel {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly foodType: string; // veg | non-veg (lowercase, unlike food items)
  readonly price: number;
  readonly image: string;
  readonly isAvailable: boolean;
  readonly approvalStatus: string; // pending | approved | rejected
  readonly rejectionReason: string;

  /** Dishes it is offered on; empty means the whole menu. */
  readonly foodIds: string[];

  /**
   * A named choice group ("Choose your crust") and how many the customer
   * must / may pick from it. Unnamed add-ons are free extras.
   */
  readonly groupName: string;
  readonly minSelect: number;
  readonly maxSelect: number;

  constructor(p: {
    id: string;
    name: string;
    description: string;
    foodType: string;
    price: number;
    image: string;
    isAvailable: boolean;
    approvalStatus: string;
    rejectionReason: string;
    foodIds?: string[];
    groupName?: string;
    minSelect?: number;
    maxSelect?: number;
  }) {
    this.id = p.id;
    this.name = p.name;
    this.description = p.description;
    this.foodType = p.foodType;
    this.price = p.price;
    this.image = p.image;
    this.isAvailable = p.isAvailable;
    this.approvalStatus = p.approvalStatus;
    this.rejectionReason = p.rejectionReason;
    this.foodIds = p.foodIds ?? [];
    this.groupName = p.groupName ?? '';
    this.minSelect = p.minSelect ?? 0;
    this.maxSelect = p.maxSelect ?? 1;
  }

  static fromJson(json: Record<string, any>): AddonModel {
    const asNum = (v: any): number | null => {
      if (typeof v === 'number') return v;
      const s = String(v ?? '').trim();
      if (s === '') return null;
      const n = Number(s);
      return Number.isNaN(n) ? null : n;
    };
    const group = json['group'] != null && typeof json['group'] === 'object' ? json['group'] : null;
    const minSelect = asNum(group?.['minSelect']);
    const maxSelect = asNum(group?.['maxSelect']);
    return new AddonModel({
      id: String(json['id'] ?? json['_id'] ?? ''),
      name: String(json['name'] ?? ''),
      description: String(json['description'] ?? ''),
      foodType: String(json['foodType'] ?? 'veg'),
      price: asNum(json['price']) ?? 0,
      image: String(json['image'] ?? ''),
      isAvailable: json['isAvailable'] !== false,
      approvalStatus: String(json['approvalStatus'] ?? 'pending'),
      rejectionReason: String(json['rejectionReason'] ?? ''),
      foodIds: (Array.isArray(json['foodIds']) ? json['foodIds'] : []).map((e: any) => String(e)),
      groupName: String(group?.['name'] ?? ''),
      minSelect: minSelect != null ? Math.trunc(minSelect) : 0,
      maxSelect: maxSelect != null ? Math.trunc(maxSelect) : 1,
    });
  }

  get isVeg(): boolean {
    return this.foodType === 'veg';
  }
  get isPending(): boolean {
    return this.approvalStatus === 'pending';
  }
  get isApproved(): boolean {
    return this.approvalStatus === 'approved';
  }
}
