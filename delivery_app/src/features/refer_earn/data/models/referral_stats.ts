const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const int = (v: unknown): number => (typeof v === 'number' ? Math.trunc(v) : 0);

type InvitedPartnerFields = {
  id: string;
  name: string;
  phone: string;
  /** pending|approved|rejected */
  partnerStatus: string;
  deliveriesCompleted: number;
  /** credited|pending|rejected */
  status: string;
  reason: string;
  rewardAmount: number;
  earnedAmount: number;
  invitedAt: string;
};

export class InvitedPartner implements InvitedPartnerFields {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly partnerStatus: string;
  readonly deliveriesCompleted: number;
  readonly status: string;
  readonly reason: string;
  readonly rewardAmount: number;
  readonly earnedAmount: number;
  readonly invitedAt: string;

  constructor(p: Partial<InvitedPartnerFields> = {}) {
    this.id = p.id ?? '';
    this.name = p.name ?? '';
    this.phone = p.phone ?? '';
    this.partnerStatus = p.partnerStatus ?? '';
    this.deliveriesCompleted = p.deliveriesCompleted ?? 0;
    this.status = p.status ?? '';
    this.reason = p.reason ?? '';
    this.rewardAmount = p.rewardAmount ?? 0;
    this.earnedAmount = p.earnedAmount ?? 0;
    this.invitedAt = p.invitedAt ?? '';
  }

  static fromJson(json: Record<string, any>): InvitedPartner {
    return new InvitedPartner({
      id: str(json['id']),
      name: str(json['name']),
      phone: str(json['phone']),
      partnerStatus: str(json['partnerStatus']),
      deliveriesCompleted: int(json['deliveriesCompleted']),
      status: str(json['status']),
      reason: str(json['reason']),
      rewardAmount: int(json['rewardAmount']),
      earnedAmount: int(json['earnedAmount']),
      invitedAt: str(json['invitedAt']),
    });
  }

  toJson(): Record<string, any> {
    return {
      id: this.id,
      name: this.name,
      phone: this.phone,
      partnerStatus: this.partnerStatus,
      deliveriesCompleted: this.deliveriesCompleted,
      status: this.status,
      reason: this.reason,
      rewardAmount: this.rewardAmount,
      earnedAmount: this.earnedAmount,
      invitedAt: this.invitedAt,
    };
  }

  copyWith(p: Partial<InvitedPartnerFields>): InvitedPartner {
    return new InvitedPartner({ ...this.toJson(), ...p });
  }
}

type ReferralStatsFields = {
  referralCode: string;
  referralLink: string;
  rewardAmount: number;
  referralLimit: number;
  remainingReferrals: number;
  referralCount: number;
  totalReferralEarnings: number;
  totalInvited: number;
  creditedCount: number;
  pendingCount: number;
  rejectedCount: number;
  rewardCondition: string;
  invitedPartners: InvitedPartner[];
};

export class ReferralStats implements ReferralStatsFields {
  readonly referralCode: string;
  readonly referralLink: string;
  readonly rewardAmount: number;
  readonly referralLimit: number;
  readonly remainingReferrals: number;
  readonly referralCount: number;
  readonly totalReferralEarnings: number;
  readonly totalInvited: number;
  readonly creditedCount: number;
  readonly pendingCount: number;
  readonly rejectedCount: number;
  readonly rewardCondition: string;
  readonly invitedPartners: InvitedPartner[];

  constructor(p: Partial<ReferralStatsFields> = {}) {
    this.referralCode = p.referralCode ?? '';
    this.referralLink = p.referralLink ?? '';
    this.rewardAmount = p.rewardAmount ?? 0;
    this.referralLimit = p.referralLimit ?? 0;
    this.remainingReferrals = p.remainingReferrals ?? 0;
    this.referralCount = p.referralCount ?? 0;
    this.totalReferralEarnings = p.totalReferralEarnings ?? 0;
    this.totalInvited = p.totalInvited ?? 0;
    this.creditedCount = p.creditedCount ?? 0;
    this.pendingCount = p.pendingCount ?? 0;
    this.rejectedCount = p.rejectedCount ?? 0;
    this.rewardCondition = p.rewardCondition ?? '';
    this.invitedPartners = p.invitedPartners ?? [];
  }

  static fromJson(json: Record<string, any>): ReferralStats {
    const partners = json['invitedPartners'];
    return new ReferralStats({
      referralCode: str(json['referralCode']),
      referralLink: str(json['referralLink']),
      rewardAmount: int(json['rewardAmount']),
      referralLimit: int(json['referralLimit']),
      remainingReferrals: int(json['remainingReferrals']),
      referralCount: int(json['referralCount']),
      totalReferralEarnings: int(json['totalReferralEarnings']),
      totalInvited: int(json['totalInvited']),
      creditedCount: int(json['creditedCount']),
      pendingCount: int(json['pendingCount']),
      rejectedCount: int(json['rejectedCount']),
      rewardCondition: str(json['rewardCondition']),
      invitedPartners: Array.isArray(partners)
        ? partners.map((e) => InvitedPartner.fromJson(e as Record<string, any>))
        : [],
    });
  }

  toJson(): Record<string, any> {
    return {
      referralCode: this.referralCode,
      referralLink: this.referralLink,
      rewardAmount: this.rewardAmount,
      referralLimit: this.referralLimit,
      remainingReferrals: this.remainingReferrals,
      referralCount: this.referralCount,
      totalReferralEarnings: this.totalReferralEarnings,
      totalInvited: this.totalInvited,
      creditedCount: this.creditedCount,
      pendingCount: this.pendingCount,
      rejectedCount: this.rejectedCount,
      rewardCondition: this.rewardCondition,
      invitedPartners: this.invitedPartners,
    };
  }

  copyWith(p: Partial<ReferralStatsFields>): ReferralStats {
    return new ReferralStats({ ...this.toJson(), invitedPartners: this.invitedPartners, ...p });
  }
}
