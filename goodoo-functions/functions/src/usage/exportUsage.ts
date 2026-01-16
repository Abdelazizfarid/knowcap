import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance, getBigQueryProject } from "../utils/firebaseAdmin";
import { BigQuery } from "@google-cloud/bigquery";

// Define the request interface for the callable function
interface ExportUsageRequest {
  auth?: {
    uid: string;
  };
  data: {
    // Filtering options
    projectId?: string;
    organizationId?: string;
    actorUserId?: string;
    action?: "CHAT_MESSAGE" | "ARTIFACT_GENERATION" | "SOURCE_ANALYSIS" |
             "RECORDING_ANALYSIS" | "PROJECT_ASSET_GENERATION";
    modelId?: string;   // Filter by model ID
    startDate?: string; // ISO 8601 date string
    endDate?: string;   // ISO 8601 date string
  };
}

interface UsageRecord {
  id: string;
  organizationId: string;
  billedUserId?: string;
  actorUserId: string;
  projectId: string;
  actorUserEmail?: string;
  actorUserDisplayName?: string;
  actorUserFirstName?: string;
  actorUserLastName?: string;
  billedUserEmail?: string;
  billedUserDisplayName?: string;
  billedUserFirstName?: string;
  billedUserLastName?: string;
  projectName?: string;
  action: string;
  modelId: string;
  modelName: string;
  contextSourceId?: string;
  contextSourceType?: string;
  contextChatId?: string;
  contextMessageId?: string;
  contextArtifactId?: string;
  contextPromptId?: string;
  contextRecordingId?: string;
  contextChunkId?: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  inputCost: number;   // Cost in USD for input tokens
  outputCost: number;  // Cost in USD for output tokens
  totalCost: number;   // Total cost in USD
  timestamp: string;   // ISO 8601 string
}

/**
 * Converts usage data to CSV format
 */
function convertToCSV(records: UsageRecord[]): string {
  if (records.length === 0) {
    return "No data available";
  }

  // Define CSV headers
  const headers = [
    "ID",
    "Organization ID",
    "Billed User",
    "Actor User",
    "Project",
    "Action",
    "Model ID",
    "Model Name",
    "Context Source ID",
    "Context Source Type",
    "Context Chat ID",
    "Context Message ID",
    "Context Artifact ID",
    "Context Prompt ID",
    "Context Recording ID",
    "Context Chunk ID",
    "Input Tokens",
    "Output Tokens",
    "Total Tokens",
    "Input Cost (USD)",
    "Output Cost (USD)",
    "Total Cost (USD)",
    "Timestamp",
  ];

  // Escape CSV field (handle commas, quotes, and newlines)
  const escapeField = (field: any): string => {
    if (field === null || field === undefined) {
      return "";
    }
    const stringField = String(field);
    if (stringField.includes(",") || stringField.includes('"') || stringField.includes("\n")) {
      return `"${stringField.replace(/"/g, '""')}"`;
    }
    return stringField;
  };

  // Build CSV content
  const csvRows = [headers.map(escapeField).join(",")];

  for (const record of records) {
    // Actor User display priority:
    // 1) displayName
    // 2) firstName + lastName
    // 3) email
    // 4) raw actorUserId
    const actorDisplayName =
      record.actorUserDisplayName && record.actorUserDisplayName.trim().length > 0
        ? record.actorUserDisplayName.trim()
        : "";
    const actorFullName = `${record.actorUserFirstName ?? ""} ${record.actorUserLastName ?? ""}`.trim();
    const actorUserDisplay =
      actorDisplayName ||
      actorFullName ||
      record.actorUserEmail ||
      record.actorUserId;

    // Billed User display priority (same as Actor User, but based on billedUser* fields):
    // 1) displayName
    // 2) firstName + lastName
    // 3) email
    // 4) raw billedUserId
    const billedDisplayName =
      record.billedUserDisplayName && record.billedUserDisplayName.trim().length > 0
        ? record.billedUserDisplayName.trim()
        : "";
    const billedFullName = `${record.billedUserFirstName ?? ""} ${record.billedUserLastName ?? ""}`.trim();
    const billedUserDisplay =
      billedDisplayName ||
      billedFullName ||
      record.billedUserEmail ||
      record.billedUserId ||
      "";

    const projectDisplay = record.projectName && record.projectName.trim().length > 0
      ? record.projectName
      : record.projectId;

    const row = [
      record.id,
      record.organizationId,
      billedUserDisplay,
      actorUserDisplay,
      projectDisplay,
      record.action,
      record.modelId,
      record.modelName,
      record.contextSourceId || "",
      record.contextSourceType || "",
      record.contextChatId || "",
      record.contextMessageId || "",
      record.contextArtifactId || "",
      record.contextPromptId || "",
      record.contextRecordingId || "",
      record.contextChunkId || "",
      record.inputTokens,
      record.outputTokens,
      record.totalTokens,
      record.inputCost.toFixed(6),
      record.outputCost.toFixed(6),
      record.totalCost.toFixed(6),
      record.timestamp,
    ];
    csvRows.push(row.map(escapeField).join(","));
  }

  return csvRows.join("\n");
}

/**
 * Enriches usage records with human-readable names for users and projects.
 * - actorUserId -> actorUserEmail / actorUserDisplayName
 * - projectId   -> projectName
 */
async function enrichRecordsWithNames(records: UsageRecord[]): Promise<void> {
  if (records.length === 0) return;

  const db = getFirestoreInstance();

  const actorUserIds = Array.from(
    new Set(records.map((r) => r.actorUserId).filter((id) => !!id)),
  );
  const billedUserIds = Array.from(
    new Set(records.map((r) => r.billedUserId).filter((id) => !!id)),
  );
  const allUserIds: string[] = Array.from(
    new Set([...actorUserIds, ...billedUserIds]),
  ) as string[];
  const projectIds = Array.from(
    new Set(records.map((r) => r.projectId).filter((id) => !!id)),
  );

  const userMap = new Map<
    string,
    {
      email?: string;
      displayName?: string;
      firstName?: string;
      lastName?: string;
    }
  >();
  const projectMap = new Map<string, string>();

  // Fetch users in parallel
  await Promise.all(
    allUserIds.map(async (uid) => {
      try {
        const usersRef = db.collection("Users");

        // 1) Try to load by document ID (most common case)
        let snap = await usersRef.doc(uid).get();

        // 2) If no document with that ID, fall back to querying by the `uid` field
        //    This supports schemas where the auth UID is stored in a field instead
        if (!snap.exists) {
          const querySnap = await usersRef.where("uid", "==", uid as string).limit(1).get();
          if (!querySnap.empty) {
            snap = querySnap.docs[0];
          }
        }

        if (snap.exists) {
          const data = snap.data() || {};
          userMap.set(uid, {
            email: (data as any).email,
            displayName: (data as any).displayName,
            firstName: (data as any).firstName,
            lastName: (data as any).lastName,
          });
        }
      } catch (e) {
        // Log and continue without blocking export
        logger.warn(`Failed to load user ${uid} while enriching usage export`, {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }),
  );

  // Fetch projects in parallel
  await Promise.all(
    projectIds.map(async (pid) => {
      try {
        const snap = await db.collection("Projects").doc(pid).get();
        if (snap.exists) {
          const data = snap.data() || {};
          projectMap.set(pid, (data as any).name || "");
        }
      } catch (e) {
        logger.warn(
          `Failed to load project ${pid} while enriching usage export`,
          {
            error: e instanceof Error ? e.message : String(e),
          },
        );
      }
    }),
  );

  // Attach enriched fields back onto records
  for (const record of records) {
    const actorInfo = record.actorUserId
      ? userMap.get(record.actorUserId)
      : undefined;
    if (actorInfo) {
      record.actorUserEmail = actorInfo.email;
      record.actorUserDisplayName = actorInfo.displayName;
      record.actorUserFirstName = actorInfo.firstName;
      record.actorUserLastName = actorInfo.lastName;
    }

    const billedInfo = record.billedUserId
      ? userMap.get(record.billedUserId)
      : undefined;
    if (billedInfo) {
      record.billedUserEmail = billedInfo.email;
      record.billedUserDisplayName = billedInfo.displayName;
      record.billedUserFirstName = billedInfo.firstName;
      record.billedUserLastName = billedInfo.lastName;
    }

    const projectName = projectMap.get(record.projectId);
    if (projectName) {
      record.projectName = projectName;
    }
  }
}

/**
 * Generates a signed URL for a file in Cloud Storage
 */
async function generateSignedUrl(storagePath: string): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(storagePath);

  const [exists] = await file.exists();
  if (!exists) {
    throw new HttpsError("not-found", "The specified file does not exist in storage.");
  }

  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 15 * 60 * 1000, // 15 minutes
  });
  return url;
}

/**
 * Checks if the user is a superadmin
 */
async function isSuperAdmin(uid: string): Promise<boolean> {
  const db = getFirestoreInstance();
  const userDoc = await db.collection("Users").doc(uid).get();
  if (!userDoc.exists) {
    return false;
  }
  const userData = userDoc.data();
  return userData?.type === "superadmin";
}

/**
 * Validates that the user has permission to export usage data
 * Only superadmins are allowed to export usage data
 */
async function validatePermissions(uid: string): Promise<void> {
  const isAdmin = await isSuperAdmin(uid);
  if (!isAdmin) {
    throw new HttpsError(
      "permission-denied",
      "Only superadmins can export usage data.",
    );
  }
  logger.info(`User ${uid} is a superadmin, granting access to export usage data.`);
}

/**
 * Builds the UDF for calculating tiered costs in BigQuery
 */
function buildCostCalculationUDF(): string {
  return `
    CREATE TEMP FUNCTION CalculateTieredCost(
      tokens INT64,
      pricing_tiers ARRAY<STRUCT<upTo INT64, price FLOAT64>>
    )
    RETURNS FLOAT64
    AS ((
      SELECT
        IFNULL(SUM(
          (LEAST(
             GREATEST(0, tokens - tier_start),
             tier_end - tier_start
           ) / 1000000.0) * price
        ), 0)
      FROM (
        SELECT
          tier.price,
          LAG(IF(tier.upTo = 0, 9223372036854775807, tier.upTo), 1, 0) OVER (
            ORDER BY IF(tier.upTo = 0, 9223372036854775807, tier.upTo)
          ) AS tier_start,
          IF(tier.upTo = 0, 9223372036854775807, tier.upTo) AS tier_end
        FROM
          UNNEST(pricing_tiers) AS tier
      )
    ));
  `;
}

/**
 * Builds a BigQuery SQL query with the provided filters
 * Includes UDF for calculating costs per record
 */
function buildBigQuerySQL(
  projectId?: string,
  organizationId?: string,
  actorUserId?: string,
  action?: string,
  modelId?: string,
  startDate?: string,
  endDate?: string,
): string {
  const conditions: string[] = [
    // Only include non-deleted documents
    "operation != 'DELETE'",
    // Ensure data field is not null
    "data IS NOT NULL",
  ];

  // Add filters using JSON extraction
  if (projectId) {
    conditions.push(`JSON_VALUE(data, '$.projectId') = @projectId`);
  }

  if (organizationId) {
    conditions.push(`JSON_VALUE(data, '$.billedOrganizationId') = @organizationId`);
  }

  if (actorUserId) {
    conditions.push(`JSON_VALUE(data, '$.actorUserId') = @actorUserId`);
  }

  if (action) {
    conditions.push(`JSON_VALUE(data, '$.action') = @action`);
  }

  if (modelId) {
    conditions.push(`JSON_VALUE(data, '$.model.modelId') = @modelId`);
  }

  if (startDate) {
    conditions.push(`CAST(JSON_VALUE(data, '$.timestamp._seconds') AS INT64) >= UNIX_SECONDS(TIMESTAMP(@startDate))`);
  }

  if (endDate) {
    conditions.push(`CAST(JSON_VALUE(data, '$.timestamp._seconds') AS INT64) <= UNIX_SECONDS(TIMESTAMP(@endDate))`);
  }

  const whereClause = conditions.join(" AND ");

  return `
    ${buildCostCalculationUDF()}

    SELECT
      document_id,
      data,
      timestamp,
      CalculateTieredCost(
        CAST(JSON_VALUE(data, '$.cost.inputTokens') AS INT64),
        ARRAY(
          SELECT AS STRUCT
            CAST(JSON_VALUE(tier, '$.upTo') AS INT64) as upTo,
            CAST(JSON_VALUE(tier, '$.price') AS FLOAT64) as price
          FROM UNNEST(JSON_QUERY_ARRAY(data, '$.model.pricing.input')) as tier
        )
      ) as calculatedInputCost,
      CalculateTieredCost(
        CAST(JSON_VALUE(data, '$.cost.outputTokens') AS INT64),
        ARRAY(
          SELECT AS STRUCT
            CAST(JSON_VALUE(tier, '$.upTo') AS INT64) as upTo,
            CAST(JSON_VALUE(tier, '$.price') AS FLOAT64) as price
          FROM UNNEST(JSON_QUERY_ARRAY(data, '$.model.pricing.output')) as tier
        )
      ) as calculatedOutputCost
    FROM
      \`${getBigQueryProject()}.usage_export.Usage_raw_latest\`
    WHERE
      ${whereClause}
    ORDER BY
      CAST(JSON_VALUE(data, '$.timestamp._seconds') AS INT64) DESC
  `;
}

/**
 * Parses a BigQuery row into a UsageRecord
 * Costs are already calculated by BigQuery UDF
 */
function parseBigQueryRow(row: any): UsageRecord {
  const data = JSON.parse(row.data);

  // Parse model object (handle both old string format and new object format)
  let modelId: string;
  let modelName: string;

  if (typeof data.model === 'string') {
    // Legacy format: model is a string
    modelId = data.model;
    modelName = data.model;
  } else {
    // New format: model is an object
    modelId = data.model?.modelId || "";
    modelName = data.model?.name || "";
  }

  // Use costs calculated by BigQuery UDF
  const inputCost = row.calculatedInputCost || 0;
  const outputCost = row.calculatedOutputCost || 0;
  const totalCost = inputCost + outputCost;

  return {
    id: row.document_id,
    organizationId: data.billedOrganizationId || "",
    billedUserId: data.billedUserId || "",
    actorUserId: data.actorUserId || "",
    projectId: data.projectId || "",
    action: data.action || "",
    modelId: modelId,
    modelName: modelName,
    contextSourceId: data.context?.sourceId,
    contextSourceType: data.context?.sourceType,
    contextChatId: data.context?.chatId,
    contextMessageId: data.context?.messageId,
    contextArtifactId: data.context?.artifactId,
    contextPromptId: data.context?.promptId,
    contextRecordingId: data.context?.recordingId,
    contextChunkId: data.context?.chunkId,
    inputTokens: data.cost?.inputTokens || 0,
    outputTokens: data.cost?.outputTokens || 0,
    totalTokens: data.cost?.totalTokens || 0,
    inputCost: inputCost,
    outputCost: outputCost,
    totalCost: totalCost,
    timestamp: data.timestamp?._seconds
      ? new Date(data.timestamp._seconds * 1000).toISOString()
      : (row.timestamp?.value || new Date(row.timestamp).toISOString()),
  };
}

/**
 * Callable function to export usage data as CSV from BigQuery
 *
 * This function queries usage data from BigQuery, generates a CSV file,
 * uploads it to Cloud Storage, and returns a signed URL for download.
 *
 * Authorization:
 * - SUPERADMIN ONLY: Only users with type="superadmin" can access this function
 *
 * Data Source:
 * - BigQuery dataset: {project}.usage_export.Usage_raw_latest
 *   - Staging: goodoai-staging.usage_export.Usage_raw_latest
 *   - Production: knowcap-ai.usage_export.Usage_raw_latest
 *
 * Filtering options:
 * - projectId: Filter by project
 * - organizationId: Filter by the organization that was billed
 * - actorUserId: Filter by the user who performed the action
 * - action: Filter by action type (CHAT_MESSAGE, ARTIFACT_GENERATION, SOURCE_ANALYSIS, RECORDING_ANALYSIS, PROJECT_ASSET_GENERATION)
 * - modelId: Filter by AI model ID
 * - startDate: Filter by start date (ISO 8601 format)
 * - endDate: Filter by end date (ISO 8601 format)
 *
 * CSV Output Includes:
 * - All usage record fields
 * - Calculated costs (Input Cost, Output Cost, Total Cost in USD)
 */
export const exportUsage = onCall(
  { memory: "1GiB", timeoutSeconds: 120, minInstances: 0 },
  async (request: ExportUsageRequest) => {
    // 1. Validate authentication
    if (!request.auth) {
      logger.error("Authentication required for exportUsage.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const {
      projectId,
      organizationId,
      actorUserId,
      action,
      modelId,
      startDate,
      endDate,
    } = request.data;

    const storage = getStorageInstance();
    const bucket = storage.bucket();
    const bigquery = new BigQuery();

    try {
      // 2. Validate permissions (superadmin only)
      await validatePermissions(uid);

      // 3. Build BigQuery SQL query with filters
      const sql = buildBigQuerySQL(
        projectId,
        organizationId,
        actorUserId,
        action,
        modelId,
        startDate,
        endDate,
      );

      // 4. Prepare query parameters
      const queryParams: any = {};

      if (projectId) queryParams.projectId = projectId;
      if (organizationId) queryParams.organizationId = organizationId;
      if (actorUserId) queryParams.actorUserId = actorUserId;
      if (action) queryParams.action = action;
      if (modelId) queryParams.modelId = modelId;
      if (startDate) queryParams.startDate = startDate;
      if (endDate) queryParams.endDate = endDate;

      logger.info(`Fetching usage data from BigQuery with filters:`, {
        projectId,
        organizationId,
        actorUserId,
        action,
        modelId,
        startDate,
        endDate,
      });

      // 5. Execute BigQuery query
      const [rows] = await bigquery.query({
        query: sql,
        params: queryParams,
      });

      if (!rows || rows.length === 0) {
        throw new HttpsError("not-found", "No usage data found with the specified filters.");
      }

      logger.info(`Found ${rows.length} usage records from BigQuery.`);

      // 6. Transform BigQuery data to UsageRecords
      const records: UsageRecord[] = rows.map(parseBigQueryRow);

      // 6b. Enrich records with human-readable names where possible
      await enrichRecordsWithNames(records);

      const csvContent = convertToCSV(records);

      // 7. Generate unique filename
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const filterSuffix = projectId ? `_project_${projectId}` :
                          organizationId ? `_org_${organizationId}` :
                          actorUserId ? `_actor_${actorUserId}` : "";
      const filename = `usage_export_${timestamp}${filterSuffix}.csv`;
      const filePath = `exports/usage/${uid}/${filename}`;

      // 8. Upload CSV to Cloud Storage
      const file = bucket.file(filePath);
      await file.save(csvContent, {
        metadata: {
          contentType: "text/csv",
          metadata: {
            exportedBy: uid,
            exportedAt: new Date().toISOString(),
            recordCount: String(records.length),
            dataSource: "BigQuery",
          },
        },
      });

      logger.info(`Successfully created and uploaded CSV file: ${filePath}`);

      // 9. Generate and return signed URL
      const url = await generateSignedUrl(filePath);

      return {
        success: true,
        url,
        recordCount: records.length,
        filename,
      };
    } catch (error) {
      logger.error("Failed to export usage data from BigQuery:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "Failed to export usage data.");
    }
  },
);
