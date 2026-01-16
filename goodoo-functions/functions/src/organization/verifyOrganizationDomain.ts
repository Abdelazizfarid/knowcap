import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import * as dns from "dns";
import * as util from "util";

const resolveTxt = util.promisify(dns.resolveTxt);

interface VerifyOrganizationDomainRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string;
    domain: string;
  };
}

export const verifyOrganizationDomain = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: VerifyOrganizationDomainRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { organizationId, domain } = request.data;

    if (!organizationId || !domain) {
      throw new HttpsError(
        "invalid-argument",
        "Missing required fields: organizationId or domain."
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Verify user is an owner or admin of the organization
      const memberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(uid);
      const memberDoc = await memberRef.get();

      if (!memberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization."
        );
      }

      const memberData = memberDoc.data();
      if (memberData?.role !== "owner" && memberData?.role !== "admin") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners or admins can verify domains."
        );
      }

      // 2. Get organization to retrieve the verification code
      const organizationRef = db.collection("Organizations").doc(organizationId);
      const organizationDoc = await organizationRef.get();

      if (!organizationDoc.exists) {
        throw new HttpsError("not-found", "Organization not found.");
      }

      const organizationData = organizationDoc.data();
      const verificationCode = organizationData?.domainVerificationCode;
      const verifiedDomains = organizationData?.verifiedDomains || [];

      if (!verificationCode) {
        throw new HttpsError(
          "failed-precondition",
          "Organization does not have a domain verification code."
        );
      }

      if (verifiedDomains.includes(domain)) {
        return { success: true, message: "Domain is already verified." };
      }

      // 3. Perform DNS Lookup
      logger.info(`Verifying domain ${domain} for organization ${organizationId} with code ${verificationCode}`);
      let txtRecords: string[][] = [];
      try {
        txtRecords = await resolveTxt(domain);
      } catch (dnsError) {
        logger.error(`DNS lookup failed for ${domain}:`, dnsError);
        throw new HttpsError(
          "failed-precondition",
          `DNS lookup failed for ${domain}. Please ensure the domain exists and has TXT records.`
        );
      }

      // 4. Check for the verification code
      const isVerified = txtRecords.some((record) =>
        record.join("").includes(verificationCode)
      );

      if (!isVerified) {
        throw new HttpsError(
          "failed-precondition",
          `Verification failed. Could not find TXT record containing: ${verificationCode}`
        );
      }

      // 5. Update Organization with verified domain
      await organizationRef.update({
        verifiedDomains: FieldValue.arrayUnion(domain),
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      // 6. (Optional) Update existing members with matching email domains to 'internal'
      // This is a potentially heavy operation, so we might want to limit it or run it as a separate background job.
      // For now, we'll do a simple query and batch update.
      const membersSnapshot = await organizationRef.collection("Members").get();
      const batch = db.batch();
      let updatedCount = 0;

      membersSnapshot.docs.forEach((doc) => {
        const member = doc.data();
        if (member.email && member.email.endsWith(`@${domain}`) && member.membershipType !== "internal") {
          batch.update(doc.ref, { membershipType: "internal" });
          updatedCount++;
        }
      });

      if (updatedCount > 0) {
        await batch.commit();
        logger.info(`Updated ${updatedCount} members to 'internal' status for domain ${domain}.`);
      }

      logger.info(`Successfully verified domain ${domain} for organization ${organizationId}.`);

      return { success: true, message: "Domain verified successfully." };
    } catch (error) {
      logger.error("Error verifying domain:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to verify domain: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
