import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getBigQueryProject } from "../utils/firebaseAdmin";
import { BigQuery } from "@google-cloud/bigquery";

// Define the request interface for the callable function
interface GetUsageRequest {
  auth?: {
    uid: string;
  };
  data: {
    // Filtering options
    projectId?: string;
    organizationId?: string; // Replaces billedUserId
    actorUserId?: string;
    action?: "CHAT_MESSAGE" | "ARTIFACT_GENERATION" | "SOURCE_ANALYSIS" |
             "RECORDING_ANALYSIS" | "PROJECT_ASSET_GENERATION";
    modelId?: string;   // Filter by model ID
    startDate?: string; // ISO 8601 date string
    endDate?: string;   // ISO 8601 date string

    // Pagination options (page-based)
    page?: number;      // Page number (1-indexed, default: 1)
    pageSize?: number;  // Records per page (default: 100, max: 1000)

    // Sorting options
    orderBy?: "timestamp" | "organizationId" | "actorUserId" | "projectId" | "action" | "totalTokens" | "totalCost";
    orderDirection?: "asc" | "desc"; // Default: desc
  };
}

interface PricingTier {
  upTo: number;
  price: number;
}

interface AIModel {
  id: string;
  name: string;
  modelId: string;
  pricing: {
    input: PricingTier[];
    output: PricingTier[];
  };
  tokenLimits: {
    input: number;
    output: number;
  };
  updatedAt?: string;
}

export interface UsageRecord {
  id: string;
  organizationId: string;
  actorUserId: string;
  projectId: string;
  action: string;
  model: AIModel;  // Changed from string to AIModel object
  context: {
    sourceId?: string;
    sourceType?: string;
    chatId?: string;
    messageId?: string;
    artifactId?: string;
    promptId?: string;
    recordingId?: string;
    chunkId?: string;
  };
  cost: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  calculatedCost: {
    inputCost: number;      // Cost in USD for input tokens
    outputCost: number;     // Cost in USD for output tokens
    totalCost: number;      // Total cost in USD
  };
  timestamp: string; // ISO 8601 string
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
 * Validates that the user has permission to access usage data
 * Only superadmins are allowed to access usage data
 */
async function validatePermissions(uid: string): Promise<void> {
  const isAdmin = await isSuperAdmin(uid);
  if (!isAdmin) {
    throw new HttpsError(
      "permission-denied",
      "Only superadmins can access usage data.",
    );
  }
  logger.info(`User ${uid} is a superadmin, granting access to usage data.`);
}

/**
 * Maps orderBy field to BigQuery column or JSON path
 */
function getOrderByColumn(orderBy: string): string {
  switch (orderBy) {
    case "timestamp":
      return "CAST(JSON_VALUE(data, '$.timestamp._seconds') AS INT64)";
    case "organizationId":
      return "JSON_VALUE(data, '$.billedOrganizationId')";
    case "actorUserId":
      return "JSON_VALUE(data, '$.actorUserId')";
    case "projectId":
      return "JSON_VALUE(data, '$.projectId')";
    case "action":
      return "JSON_VALUE(data, '$.action')";
    case "totalTokens":
      return "CAST(JSON_VALUE(data, '$.cost.totalTokens') AS INT64)";
    case "totalCost":
      // For cost sorting, we'll need to calculate it in the query or sort in memory
      return "timestamp"; // Default to timestamp for now, will sort in memory
    default:
      return "timestamp";
  }
}

/**
 * Builds WHERE clause conditions array
 */
function buildWhereConditions(
  projectId?: string,
  organizationId?: string,
  actorUserId?: string,
  action?: string,
  modelId?: string,
  startDate?: string,
  endDate?: string,
): string[] {
  const conditions: string[] = [
    "operation != 'DELETE'",
    "data IS NOT NULL",
  ];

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

  return conditions;
}

/**
 * Builds query parameters object (only includes defined values)
 */
function buildQueryParams(
  projectId?: string,
  organizationId?: string,
  actorUserId?: string,
  action?: string,
  modelId?: string,
  startDate?: string,
  endDate?: string,
): Record<string, any> {
  const params: Record<string, any> = {};

  if (projectId !== undefined) params.projectId = projectId;
  if (organizationId !== undefined) params.organizationId = organizationId;
  if (actorUserId !== undefined) params.actorUserId = actorUserId;
  if (action !== undefined) params.action = action;
  if (modelId !== undefined) params.modelId = modelId;
  if (startDate !== undefined) params.startDate = startDate;
  if (endDate !== undefined) params.endDate = endDate;

  return params;
}

/**
 * Builds a BigQuery SQL query with the provided filters and sorting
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
  limit: number = 100,
  offset: number = 0,
  orderBy: string = "timestamp",
  orderDirection: string = "desc",
): string {
  const conditions = buildWhereConditions(
    projectId,
    organizationId,
    actorUserId,
    action,
    modelId,
    startDate,
    endDate,
  );

  const whereClause = conditions.join(" AND ");
  const orderByColumn = getOrderByColumn(orderBy);
  const direction = orderDirection.toUpperCase();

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
      ${orderByColumn} ${direction}
    LIMIT
      @limit
    OFFSET
      @offset
  `;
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
 * Builds an aggregate query to calculate all statistics including costs using BigQuery UDF
 */
function buildAggregateSQL(
  projectId?: string,
  organizationId?: string,
  actorUserId?: string,
  action?: string,
  modelId?: string,
  startDate?: string,
  endDate?: string,
): string {
  const conditions = buildWhereConditions(
    projectId,
    organizationId,
    actorUserId,
    action,
    modelId,
    startDate,
    endDate,
  );

  const whereClause = conditions.join(" AND ");

  return `
    ${buildCostCalculationUDF()}

    SELECT
      COUNT(*) as totalRecords,
      SUM(CAST(JSON_VALUE(data, '$.cost.inputTokens') AS INT64)) as totalInputTokens,
      SUM(CAST(JSON_VALUE(data, '$.cost.outputTokens') AS INT64)) as totalOutputTokens,
      SUM(CAST(JSON_VALUE(data, '$.cost.totalTokens') AS INT64)) as totalTokens,
      SUM(
        CalculateTieredCost(
          CAST(JSON_VALUE(data, '$.cost.inputTokens') AS INT64),
          ARRAY(
            SELECT AS STRUCT
              CAST(JSON_VALUE(tier, '$.upTo') AS INT64) as upTo,
              CAST(JSON_VALUE(tier, '$.price') AS FLOAT64) as price
            FROM UNNEST(JSON_QUERY_ARRAY(data, '$.model.pricing.input')) as tier
          )
        )
      ) as totalInputCost,
      SUM(
        CalculateTieredCost(
          CAST(JSON_VALUE(data, '$.cost.outputTokens') AS INT64),
          ARRAY(
            SELECT AS STRUCT
              CAST(JSON_VALUE(tier, '$.upTo') AS INT64) as upTo,
              CAST(JSON_VALUE(tier, '$.price') AS FLOAT64) as price
            FROM UNNEST(JSON_QUERY_ARRAY(data, '$.model.pricing.output')) as tier
          )
        )
      ) as totalOutputCost
    FROM
      \`${getBigQueryProject()}.usage_export.Usage_raw_latest\`
    WHERE
      ${whereClause}
  `;
}

/**
 * Parses a BigQuery row into a UsageRecord
 * Costs are already calculated by BigQuery UDF
 */
function parseBigQueryRow(row: any): UsageRecord {
  const data = JSON.parse(row.data);

  // Parse model object (handle both old string format and new object format)
  let model: AIModel;
  if (typeof data.model === 'string') {
    // Legacy format: model is a string, use default pricing
    model = {
      id: data.model,
      name: data.model,
      modelId: data.model,
      pricing: {
        input: [{ upTo: 0, price: 0 }],
        output: [{ upTo: 0, price: 0 }],
      },
      tokenLimits: {
        input: 0,
        output: 0,
      },
    };
  } else {
    // New format: model is an object
    model = data.model;
  }

  const inputTokens = data.cost?.inputTokens || 0;
  const outputTokens = data.cost?.outputTokens || 0;

  // Use costs calculated by BigQuery UDF
  const inputCost = row.calculatedInputCost || 0;
  const outputCost = row.calculatedOutputCost || 0;
  const totalCost = inputCost + outputCost;

  return {
    id: row.document_id,
    organizationId: data.billedOrganizationId || "", 
    actorUserId: data.actorUserId || "",
    projectId: data.projectId || "",
    action: data.action || "",
    model: model,
    context: {
      sourceId: data.context?.sourceId,
      sourceType: data.context?.sourceType,
      chatId: data.context?.chatId,
      messageId: data.context?.messageId,
      artifactId: data.context?.artifactId,
      promptId: data.context?.promptId,
      recordingId: data.context?.recordingId,
      chunkId: data.context?.chunkId,
    },
    cost: {
      inputTokens: inputTokens,
      outputTokens: outputTokens,
      totalTokens: data.cost?.totalTokens || 0,
    },
    calculatedCost: {
      inputCost: inputCost,
      outputCost: outputCost,
      totalCost: totalCost,
    },
    timestamp: data.timestamp?._seconds
      ? new Date(data.timestamp._seconds * 1000).toISOString()
      : (row.timestamp?.value || new Date(row.timestamp).toISOString()),
  };
}

/**
 * Callable function to fetch usage data from BigQuery
 *
 * This function queries usage data from BigQuery and returns it as JSON
 * with support for filtering, page-based pagination, sorting, and cost calculations.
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
 * - action: Filter by action type
 * - modelId: Filter by AI model ID
 * - startDate: Filter by start date (ISO 8601 format)
 * - endDate: Filter by end date (ISO 8601 format)
 *
 * Pagination (page-based):
 * - page: Page number (1-indexed, default: 1)
 * - pageSize: Records per page (default: 100, max: 1000)
 *
 * Sorting:
 * - orderBy: Field to sort by (timestamp, organizationId, actorUserId, projectId, action, totalTokens, totalCost)
 * - orderDirection: Sort direction (asc, desc) - default: desc
 *
 * Returns:
 * - records: Array of usage records with calculated costs
 * - pagination: { page, pageSize, totalPages, totalRecords, hasNextPage, hasPreviousPage }
 * - sorting: { orderBy, orderDirection }
 * - aggregates: { totalInputTokens, totalOutputTokens, totalTokens, totalInputCost, totalOutputCost, totalCost }
 */
export const getUsage = onCall(
  { memory: "1GiB", timeoutSeconds: 60, minInstances: 0 },
  async (request: GetUsageRequest) => {
    // 1. Validate authentication
    if (!request.auth) {
      logger.error("Authentication required for getUsage.");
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
      page = 1,
      pageSize = 100,
      orderBy = "timestamp",
      orderDirection = "desc",
    } = request.data;

    // Validate page
    if (page < 1) {
      throw new HttpsError(
        "invalid-argument",
        "Page must be 1 or greater.",
      );
    }

    // Validate pageSize
    if (pageSize <= 0 || pageSize > 1000) {
      throw new HttpsError(
        "invalid-argument",
        "Page size must be between 1 and 1000.",
      );
    }

    // Validate orderBy
    const validOrderByFields = ["timestamp", "organizationId", "actorUserId", "projectId", "action", "totalTokens", "totalCost"];
    if (orderBy && !validOrderByFields.includes(orderBy)) {
      throw new HttpsError(
        "invalid-argument",
        `orderBy must be one of: ${validOrderByFields.join(", ")}.`,
      );
    }

    // Validate orderDirection
    if (orderDirection && !["asc", "desc"].includes(orderDirection)) {
      throw new HttpsError(
        "invalid-argument",
        "orderDirection must be either 'asc' or 'desc'.",
      );
    }

    // Calculate offset from page number
    const offset = (page - 1) * pageSize;

    const bigquery = new BigQuery();

    try {
      // 2. Validate permissions (superadmin only)
      await validatePermissions(uid);

      // 3. Build query parameters (only include defined values)
      const queryParams = buildQueryParams(
        projectId,
        organizationId,
        actorUserId,
        action,
        modelId,
        startDate,
        endDate,
      );

      logger.info(`Fetching usage data from BigQuery with parameters:`, {
        projectId,
        organizationId,
        actorUserId,
        action,
        modelId,
        startDate,
        endDate,
        page,
        pageSize,
        orderBy,
        orderDirection,
      });

      // 4. Get aggregate statistics for all filtered records
      let aggregates = {
        totalRecords: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
        totalInputCost: 0,
        totalOutputCost: 0,
        totalCost: 0,
      };

      try {
        // Calculate aggregates using BigQuery UDF
        const aggregateSql = buildAggregateSQL(
          projectId,
          organizationId,
          actorUserId,
          action,
          modelId,
          startDate,
          endDate,
        );

        logger.info("Calculating aggregates in BigQuery...");
        const [aggregateRows] = await bigquery.query({
          query: aggregateSql,
          params: queryParams,
        });

        if (aggregateRows && aggregateRows.length > 0) {
          const aggRow = aggregateRows[0];
          aggregates.totalRecords = typeof aggRow.totalRecords === 'string' ? parseInt(aggRow.totalRecords, 10) : (aggRow.totalRecords || 0);
          aggregates.totalInputTokens = typeof aggRow.totalInputTokens === 'string' ? parseInt(aggRow.totalInputTokens, 10) : (aggRow.totalInputTokens || 0);
          aggregates.totalOutputTokens = typeof aggRow.totalOutputTokens === 'string' ? parseInt(aggRow.totalOutputTokens, 10) : (aggRow.totalOutputTokens || 0);
          aggregates.totalTokens = typeof aggRow.totalTokens === 'string' ? parseInt(aggRow.totalTokens, 10) : (aggRow.totalTokens || 0);
          aggregates.totalInputCost = aggRow.totalInputCost || 0;
          aggregates.totalOutputCost = aggRow.totalOutputCost || 0;
          aggregates.totalCost = (aggRow.totalInputCost || 0) + (aggRow.totalOutputCost || 0);
        }

        logger.info(`Aggregate statistics:`, aggregates);
      } catch (error) {
        logger.error("Failed to calculate aggregate statistics:", error);
        throw new HttpsError("internal", "Failed to calculate aggregate statistics.");
      }

      // 5. Calculate total pages
      const totalPages = Math.ceil(aggregates.totalRecords / pageSize);

      // 6. Validate that the requested page exists
      if (page > totalPages && totalPages > 0) {
        throw new HttpsError(
          "invalid-argument",
          `Page ${page} does not exist. Total pages: ${totalPages}.`,
        );
      }

      // 7. Build and execute main query
      const sql = buildBigQuerySQL(
        projectId,
        organizationId,
        actorUserId,
        action,
        modelId,
        startDate,
        endDate,
        pageSize,
        offset,
        orderBy,
        orderDirection,
      );

      const mainQueryParams = {
        ...queryParams,
        limit: pageSize,
        offset: offset,
      };

      const [rows] = await bigquery.query({
        query: sql,
        params: mainQueryParams,
      });

      logger.info(`Found ${rows.length} usage records for page ${page}.`);

      // 8. Transform BigQuery data to UsageRecords with cost calculations
      let records: UsageRecord[] = rows.map(parseBigQueryRow);

      // 9. If sorting by totalCost, sort in memory
      if (orderBy === "totalCost") {
        records.sort((a, b) => {
          const diff = a.calculatedCost.totalCost - b.calculatedCost.totalCost;
          return orderDirection === "asc" ? diff : -diff;
        });
      }

      // 10. Build pagination info
      const hasNextPage = page < totalPages;
      const hasPreviousPage = page > 1;

      return {
        success: true,
        records,
        pagination: {
          page,
          pageSize,
          totalPages,
          totalRecords: aggregates.totalRecords,
          hasNextPage,
          hasPreviousPage,
        },
        sorting: {
          orderBy,
          orderDirection,
        },
        aggregates: {
          totalInputTokens: aggregates.totalInputTokens,
          totalOutputTokens: aggregates.totalOutputTokens,
          totalTokens: aggregates.totalTokens,
          totalInputCost: aggregates.totalInputCost,
          totalOutputCost: aggregates.totalOutputCost,
          totalCost: aggregates.totalCost,
        },
      };
    } catch (error) {
      logger.error("Failed to fetch usage data from BigQuery:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "Failed to fetch usage data.");
    }
  },
);
