export class ComplaintModel {
  readonly id: string;
  readonly customerName: string;
  readonly orderDisplayId: string;
  readonly orderStatus: string;
  readonly issueType: string;
  readonly description: string;
  readonly status: string; // open | in-progress | resolved
  readonly adminResponse: string;
  readonly createdAt: Date;

  constructor(p: {
    id: string;
    customerName: string;
    orderDisplayId: string;
    orderStatus: string;
    issueType: string;
    description: string;
    status: string;
    adminResponse: string;
    createdAt: Date;
  }) {
    this.id = p.id;
    this.customerName = p.customerName;
    this.orderDisplayId = p.orderDisplayId;
    this.orderStatus = p.orderStatus;
    this.issueType = p.issueType;
    this.description = p.description;
    this.status = p.status;
    this.adminResponse = p.adminResponse;
    this.createdAt = p.createdAt;
  }

  static fromJson(json: Record<string, any>): ComplaintModel {
    const user = json['userId'];
    const order = json['orderId'];
    const userMap = user != null && typeof user === 'object' ? user : null;
    const orderMap = order != null && typeof order === 'object' ? order : null;
    const created = new Date(String(json['createdAt'] ?? ''));

    return new ComplaintModel({
      id: String(json['_id'] ?? json['id'] ?? ''),
      customerName: String(userMap?.['name'] ?? 'Customer'),
      orderDisplayId: String(orderMap?.['orderId'] ?? ''),
      orderStatus: String(orderMap?.['orderStatus'] ?? ''),
      issueType: String(json['issueType'] ?? ''),
      description: String(json['description'] ?? ''),
      status: String(json['status'] ?? 'open'),
      adminResponse: String(json['adminResponse'] ?? ''),
      createdAt: isNaN(created.getTime()) ? new Date() : created,
    });
  }
}
