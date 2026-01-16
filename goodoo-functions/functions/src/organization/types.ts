/**
 * Organization role types
 */
export type OrganizationRole = "owner" | "admin" | "member";

/**
 * Organization type
 */
export type OrganizationType = "free" | "paid";

/**
 * Organization invitation status
 */
export type OrganizationInvitationStatus = "pending" | "accepted" | "declined" | "revoked";

/**
 * Organization member interface
 */
export interface OrganizationMember {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: OrganizationRole;
  activityStatus?: "active" | "inactive";
}

/**
 * Organization interface
 */
export interface Organization {
  name: string;
  description?: string;
  ownedBy: string;
  members: string[];
  type: OrganizationType;
  stripeCustomerId?: string;
  subscription?: {
    id: string | null;
    planId: string;
    priceId: string | null;
    status: "active" | "past_due" | "canceled";
    credits: number;
    maxCredits: number;
    current_period_end: FirebaseFirestore.Timestamp | null;
    nextCreditRefill?: FirebaseFirestore.Timestamp;
  };
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
    createdBy: string;
  };
}

/**
 * Organization invitation interface
 */
export interface OrganizationInvitation {
  organizationId: string;
  organizationName: string;
  email: string;
  role: OrganizationRole;
  status: OrganizationInvitationStatus;
  metadata: {
    createdBy: string;
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}
