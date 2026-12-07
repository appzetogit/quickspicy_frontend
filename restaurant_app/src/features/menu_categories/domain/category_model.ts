export class CategoryModel {
  readonly id: string;
  readonly name: string;
  readonly image: string;
  readonly type: string;
  readonly foodTypeScope: string;
  readonly isActive: boolean;
  readonly approvalStatus: string;
  readonly rejectionReason: string;
  readonly itemCount: number;
  readonly sortOrder: number;
  readonly canEdit: boolean;
  readonly canDelete: boolean;
  /** Admin/global category (no owning restaurant). */
  readonly isGlobal: boolean;

  constructor(p: {
    id: string;
    name: string;
    image: string;
    type: string;
    foodTypeScope: string;
    isActive: boolean;
    approvalStatus: string;
    rejectionReason: string;
    itemCount: number;
    sortOrder: number;
    canEdit: boolean;
    canDelete: boolean;
    isGlobal?: boolean;
  }) {
    this.id = p.id;
    this.name = p.name;
    this.image = p.image;
    this.type = p.type;
    this.foodTypeScope = p.foodTypeScope;
    this.isActive = p.isActive;
    this.approvalStatus = p.approvalStatus;
    this.rejectionReason = p.rejectionReason;
    this.itemCount = p.itemCount;
    this.sortOrder = p.sortOrder;
    this.canEdit = p.canEdit;
    this.canDelete = p.canDelete;
    this.isGlobal = p.isGlobal ?? false;
  }

  static fromJson(json: Record<string, any>): CategoryModel {
    return new CategoryModel({
      id: String(json['_id'] ?? json['id'] ?? ''),
      name: String(json['name'] ?? ''),
      image: String(json['image'] ?? ''),
      type: String(json['type'] ?? ''),
      foodTypeScope: String(json['foodTypeScope'] ?? 'Both'),
      isActive: json['isActive'] !== false,
      approvalStatus: String(json['approvalStatus'] ?? 'pending'),
      rejectionReason: String(json['rejectionReason'] ?? ''),
      itemCount: typeof json['itemCount'] === 'number' ? Math.trunc(json['itemCount']) : 0,
      sortOrder: typeof json['sortOrder'] === 'number' ? Math.trunc(json['sortOrder']) : 0,
      canEdit: json['canEdit'] === true,
      canDelete: json['canDelete'] === true,
      isGlobal: json['isGlobal'] === true,
    });
  }

  get isPending(): boolean {
    return this.approvalStatus === 'pending';
  }
  get isApproved(): boolean {
    return this.approvalStatus === 'approved';
  }
}
