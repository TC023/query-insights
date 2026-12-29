import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import express from "express";

interface GcloudProject {
  projectId: string;
  name?: string;
}

type QueryBucketStatus =
  | "ready"
  | "missing"
  | "analytics-disabled"
  | "dataset-not-linked"
  | "unavailable";

interface QueryBucket {
  bucketId: string | null;
  location: string | null;
  linkedDatasetId: string | null;
  status: QueryBucketStatus;
  error?: string;
}

interface GcloudBucket {
  bucketId: string;
  location: string;
  analyticsEnabled: boolean;
}

const execFileAsync = promisify(execFile);
const app = express();
const port = Number(process.env.PORT ?? 3001);
const projectIdPattern = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const bucketIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
const locationPattern = /^[a-z0-9-]+$/;
const datasetIdPattern = /^[A-Za-z0-9_]{1,100}$/;

function runWindowsCliWithStdin(
  binary: "gcloud" | "bq",
  args: string[],
  input: string,
  timeout: number,
  maxBuffer: number,
): Promise<{ stdout: string; stderr: string }> {
  const command = process.env.ComSpec ?? "cmd.exe";
  const commandLine = `${binary} ${args.join(" ")}`;
  const child = spawn(command, ["/d", "/s", "/c", commandLine], {
    windowsHide: true,
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      child.kill();
      finishReject(
        new Error(`Command timed out after ${timeout} ms: ${commandLine}`),
      );
    }, timeout);

    function finishResolve() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr });
    }

    function finishReject(error: Error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, "utf8") > maxBuffer) {
        child.kill();
        finishReject(
          new Error(
            `Command output exceeded ${maxBuffer} bytes: ${commandLine}`,
          ),
        );
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      if (Buffer.byteLength(stderr, "utf8") > maxBuffer) {
        child.kill();
        finishReject(
          new Error(
            `Command error output exceeded ${maxBuffer} bytes: ${commandLine}`,
          ),
        );
      }
    });
    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") {
        child.kill();
        finishReject(error);
      }
    });
    child.on("error", finishReject);
    child.on("close", (code, signal) => {
      if (code === 0) {
        finishResolve();
        return;
      }
      const error = new Error(`Command failed: ${commandLine}\n${stderr}`);
      Object.assign(error, {
        code,
        signal,
        stdout,
        stderr,
        cmd: `${command} ${commandLine}`,
      });
      finishReject(error);
    });
    child.stdin.end(input);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGcloudProject(value: unknown): value is GcloudProject {
  return (
    isRecord(value) &&
    typeof value.projectId === "string" &&
    projectIdPattern.test(value.projectId) &&
    (!("name" in value) || typeof value.name === "string")
  );
}

function parseJsonArray(stdout: string, command: string): unknown[] {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error(`${command} returned an invalid response`);
  }
  return parsed;
}

function getResourceId(
  name: unknown,
  resource: "buckets" | "links",
): string | undefined {
  if (typeof name !== "string") return undefined;
  const match = name.match(new RegExp(`/${resource}/([^/]+)$`));
  return match?.[1];
}

function parseBucket(value: unknown): GcloudBucket | undefined {
  if (!isRecord(value)) return undefined;
  if (
    typeof value.lifecycleState === "string" &&
    value.lifecycleState !== "ACTIVE"
  ) {
    return undefined;
  }
  const bucketId =
    (typeof value.bucketId === "string" && value.bucketId) ||
    getResourceId(value.name, "buckets");
  const location =
    (typeof value.location === "string" && value.location) ||
    (typeof value.name === "string"
      ? value.name.match(/\/locations\/([^/]+)\//)?.[1]
      : undefined);
  const analyticsEnabledValue = value.analyticsEnabled ?? value.enableAnalytics;
  const analyticsEnabled =
    analyticsEnabledValue === undefined ? false : analyticsEnabledValue;

  if (
    !bucketId ||
    !bucketIdPattern.test(bucketId) ||
    !location ||
    !locationPattern.test(location) ||
    typeof analyticsEnabled !== "boolean"
  ) {
    return undefined;
  }

  return { bucketId, location, analyticsEnabled };
}

function parseLinkedDatasetId(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined;
  const bigqueryDataset = value.bigqueryDataset;
  if (typeof bigqueryDataset === "string") {
    const datasetMatch = bigqueryDataset.match(/\/datasets\/([A-Za-z0-9_]+)$/);
    if (datasetMatch && datasetIdPattern.test(datasetMatch[1]))
      return datasetMatch[1];
    if (datasetIdPattern.test(bigqueryDataset)) return bigqueryDataset;
  }

  const linkId =
    (typeof value.linkId === "string" && value.linkId) ||
    (typeof value.link_id === "string" && value.link_id) ||
    getResourceId(value.name, "links");
  return linkId && datasetIdPattern.test(linkId) ? linkId : undefined;
}

async function runCli(binary: "gcloud" | "bq", args: string[], sql?: string) {
  const timeout = 120_000;
  const options = { maxBuffer: 20 * 1024 * 1024, timeout };

  if (process.platform !== "win32") {
    return execFileAsync(
      binary,
      sql === undefined ? args : [...args, sql],
      options,
    );
  }

  if (sql !== undefined) {
    return runWindowsCliWithStdin(
      binary,
      args,
      sql,
      timeout,
      options.maxBuffer,
    );
  }

  const command = process.env.ComSpec ?? "cmd.exe";
  return execFileAsync(
    command,
    ["/d", "/s", "/c", `${binary} ${args.join(" ")}`],
    options,
  );
}

async function listProjectBuckets(projectId: string): Promise<GcloudBucket[]> {
  const { stdout } = await runCli("gcloud", [
    "logging",
    "buckets",
    "list",
    `--project=${projectId}`,
    "--format=json",
  ]);
  return parseJsonArray(stdout, "gcloud logging buckets list")
    .map(parseBucket)
    .filter((bucket): bucket is GcloudBucket => bucket !== undefined);
}

async function findLinkedDataset(
  projectId: string,
  bucket: GcloudBucket,
): Promise<string | undefined> {
  const { stdout } = await runCli("gcloud", [
    "logging",
    "links",
    "list",
    `--bucket=${bucket.bucketId}`,
    `--location=${bucket.location}`,
    `--project=${projectId}`,
    "--format=json",
  ]);
  const links = parseJsonArray(stdout, "gcloud logging links list");
  for (const link of links) {
    const datasetId = parseLinkedDatasetId(link);
    if (datasetId) return datasetId;
  }
  return undefined;
}

// Caches en memoria acotadas: solo guardan resultados válidos y comparten cargas simultáneas.
function createAsyncCache<T>(ttlMs: number, maxEntries: number) {
  const values = new Map<string, { value: T; expiresAt: number }>();
  const inFlight = new Map<string, Promise<T>>();
  return async (
    key: string,
    load: () => Promise<T>,
    shouldCache: (value: T) => boolean = () => true,
  ): Promise<T> => {
    const cached = values.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    values.delete(key);
    const existing = inFlight.get(key);
    if (existing) return existing;
    const task = load();
    inFlight.set(key, task);
    try {
      const value = await task;
      if (shouldCache(value)) {
        if (values.size >= maxEntries) {
          const oldest = values.keys().next().value;
          if (oldest !== undefined) values.delete(oldest);
        }
        values.set(key, { value, expiresAt: Date.now() + ttlMs });
      }
      return value;
    } finally {
      inFlight.delete(key);
    }
  };
}
const bucketCache = createAsyncCache<QueryBucket>(5 * 60_000, 50);
function inspectProjectQueryBucket(projectId: string): Promise<QueryBucket> {
  return bucketCache(
    projectId,
    () => loadProjectQueryBucket(projectId),
    (bucket) => bucket.status === "ready" && !!bucket.linkedDatasetId,
  );
}
async function loadProjectQueryBucket(projectId: string): Promise<QueryBucket> {
  try {
    const buckets = await listProjectBuckets(projectId);
    if (buckets.length === 0) {
      return {
        bucketId: null,
        location: null,
        linkedDatasetId: null,
        status: "missing",
      };
    }

    const analyticsBuckets = buckets.filter(
      (bucket) => bucket.analyticsEnabled,
    );
    if (analyticsBuckets.length === 0) {
      const bucket = buckets[0];
      return {
        bucketId: bucket.bucketId,
        location: bucket.location,
        linkedDatasetId: null,
        status: "analytics-disabled",
      };
    }

    for (const bucket of analyticsBuckets) {
      const linkedDatasetId = await findLinkedDataset(projectId, bucket);
      if (linkedDatasetId) {
        return {
          bucketId: bucket.bucketId,
          location: bucket.location,
          linkedDatasetId,
          status: "ready",
        };
      }
    }

    const bucket = analyticsBuckets[0];
    return {
      bucketId: bucket.bucketId,
      location: bucket.location,
      linkedDatasetId: null,
      status: "dataset-not-linked",
    };
  } catch (error) {
    console.error(
      `Failed to inspect query bucket for project ${projectId}:`,
      error,
    );
    return {
      bucketId: null,
      location: null,
      linkedDatasetId: null,
      status: "unavailable",
      error:
        "No se pudo consultar la configuración de Logging para este proyecto.",
    };
  }
}

function buildUsageQuery(
  projectId: string,
  datasetId: string,
  range: "24h" | "7d" | "30d",
) {
  const hours = range === "24h" ? 24 : range === "7d" ? 168 : 720;
  const interval = range === "24h" ? "HOUR" : "DAY";
  const chartFormat = range === "24h" ? "%H:%M" : "%d %b";

  return `
WITH source AS (
  SELECT
    timestamp,
    proto_payload,
    http_request,
    COALESCE(
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.method_name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.methodName'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.method_name')
    ) AS method_name,
    COALESCE(
-- Batch requests are attributed to their first document.
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.addTarget.documents.documents[0]'),
            JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.documents[0]'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.writes[0].update.name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.writes[0].delete'),
      IF(CONTAINS_SUBSTR(JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.name'), '/documents/'), JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.name'), NULL),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.resource_name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.resourceName'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.resource_name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.request.name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.request.documents[0].name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.request.document.name')
    ) AS resource_name,
    SAFE_CAST(
      COALESCE(JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.status.code'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.status.code')) AS INT64
    ) AS status_code,
    SAFE_CAST(
      REGEXP_EXTRACT(
        COALESCE(
          JSON_VALUE(TO_JSON_STRING(http_request), '$.latency'),
          JSON_VALUE(TO_JSON_STRING(proto_payload), '$.metadata.latency')
        ),
        r'^([0-9]+(?:\\.[0-9]+)?)s$'
      ) AS FLOAT64
    ) * 1000 AS latency_ms
  FROM \`${projectId}.${datasetId}._AllLogs\`
  WHERE timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL ${hours} HOUR)
    AND COALESCE(
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.service_name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.serviceName'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.service_name')
    )
      IN ('firestore.googleapis.com', 'datastore.googleapis.com')
    AND COALESCE(
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.method_name'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.methodName'),
      JSON_VALUE(TO_JSON_STRING(proto_payload), '$.method_name')
    ) IS NOT NULL
),
classified AS (
  SELECT
    timestamp,
    method_name,
    resource_name,
    status_code,
    latency_ms,
    CASE
      WHEN REGEXP_CONTAINS(LOWER(method_name), r'(^|[.])listen$') THEN 'listen'
            WHEN REGEXP_CONTAINS(LOWER(method_name), r'delete|remove') THEN 'delete'
      WHEN REGEXP_CONTAINS(LOWER(method_name), r'create|update|write|commit|set|patch') THEN 'write'
      ELSE 'read'
    END AS operation,
    COALESCE(
      NULLIF(JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.addTarget.query.structuredQuery.from[0].collectionId'), ''),
      REGEXP_EXTRACT(resource_name, r'/documents/([^/]+)'),
      'Sin colección'
    ) AS collection_name,
    COALESCE(
      CONCAT('Consulta: ', NULLIF(JSON_VALUE(TO_JSON_STRING(proto_payload), '$.audit_log.request.addTarget.query.structuredQuery.from[0].collectionId'), '')),
      CONCAT('/', REGEXP_EXTRACT(resource_name, r'/documents/(.*)$')),
      'Ruta no identificada'
    ) AS document_path
  FROM source
)
SELECT
  COUNTIF(operation = 'read') AS reads, COUNTIF(operation = 'listen') AS listens,
  COUNTIF(operation = 'write') AS writes,
  COUNTIF(operation = 'delete') AS deletes,
  AVG(latency_ms) AS averageLatencyMs,
  ARRAY(
    SELECT AS STRUCT
      FORMAT_TIMESTAMP('${chartFormat}', bucket_time) AS time,
      reads, listens,
      writes,
      deletes
    FROM (
      SELECT
        TIMESTAMP_TRUNC(timestamp, ${interval}) AS bucket_time,
        COUNTIF(operation = 'read') AS reads, COUNTIF(operation = 'listen') AS listens,
        COUNTIF(operation = 'write') AS writes,
        COUNTIF(operation = 'delete') AS deletes
      FROM classified
      GROUP BY bucket_time
    )
    ORDER BY bucket_time
  ) AS chart,
  ARRAY(
    SELECT AS STRUCT
      metrics.collection_name AS name,
      metrics.reads, metrics.listens,
      metrics.writes,
      metrics.deletes,
      metrics.share
    FROM (
      SELECT
        collection_name,
        COUNTIF(operation = 'read') AS reads, COUNTIF(operation = 'listen') AS listens,
        COUNTIF(operation = 'write') AS writes,
        COUNTIF(operation = 'delete') AS deletes,
        SAFE_DIVIDE(COUNT(*), SUM(COUNT(*)) OVER ()) * 100 AS share
      FROM classified
      GROUP BY collection_name
    ) AS metrics
    ORDER BY metrics.reads + metrics.listens + metrics.writes + metrics.deletes DESC
    LIMIT 8
  ) AS collections,
  ARRAY(
    SELECT AS STRUCT
      collection_name AS collection,
      CASE operation
        WHEN 'listen' THEN 'Listen'
        WHEN 'read' THEN 'Lectura'
        WHEN 'write' THEN 'Escritura'
        ELSE 'Eliminación'
      END AS operation,
      document_path AS path,
      FORMAT_TIMESTAMP('%Y-%m-%dT%H:%M:%SZ', timestamp) AS time,
      CASE
        WHEN status_code > 0 THEN 'Error'
        WHEN latency_ms > 500 THEN 'Lenta'
        ELSE 'Correcta'
      END AS status
    FROM classified
    ORDER BY timestamp DESC
    LIMIT 10
  ) AS activity
FROM classified`;
}

function parseCount(value: unknown, field: string): number {
  const count = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(count) || count < 0) {
    throw new Error(`BigQuery returned an invalid ${field} value`);
  }
  return count;
}

function parseQueryRecords(
  value: unknown,
  field: string,
): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(isRecord)) {
    throw new Error(`BigQuery returned invalid ${field} data`);
  }
  return value;
}

function parseUsageRow(value: unknown) {
  if (!isRecord(value))
    throw new Error("BigQuery returned an invalid usage result");

  const averageLatencyMs =
    value.averageLatencyMs == null ? null : Number(value.averageLatencyMs);

  if (averageLatencyMs !== null && !Number.isFinite(averageLatencyMs)) {
    throw new Error("BigQuery returned an invalid latency value");
  }

  const chart = parseQueryRecords(value.chart, "chart").map((point) => {
    if (typeof point.time !== "string")
      throw new Error("BigQuery returned an invalid chart label");
    return {
      time: point.time,
      reads: parseCount(point.reads, "chart reads"),
      listens: parseCount(point.listens, "chart listens"),
      writes: parseCount(point.writes, "chart writes"),
      deletes: parseCount(point.deletes, "chart deletes"),
    };
  });

  const collections = parseQueryRecords(value.collections, "collections").map(
    (collection) => {
      if (typeof collection.name !== "string") {
        throw new Error("BigQuery returned an invalid collection name");
      }
      return {
        name: collection.name,
        reads: parseCount(collection.reads, "collection reads"),
        listens: parseCount(collection.listens, "collection listens"),
        writes: parseCount(collection.writes, "collection writes"),
        deletes: parseCount(collection.deletes, "collection deletes"),
        share: parseCount(collection.share, "collection share"),
      };
    },
  );

  const activity = parseQueryRecords(value.activity, "activity").map(
    (event) => {
      if (
        typeof event.collection !== "string" ||
        typeof event.operation !== "string" ||
        typeof event.path !== "string" ||
        typeof event.time !== "string" ||
        !["Correcta", "Lenta", "Error"].includes(String(event.status))
      ) {
        throw new Error("BigQuery returned an invalid recent activity record");
      }
      return {
        collection: event.collection,
        operation: event.operation,
        path: event.path,
        time: event.time,
        status: event.status,
      };
    },
  );

  return {
    reads: parseCount(value.reads, "reads"),
    listens: parseCount(value.listens, "listens"),
    writes: parseCount(value.writes, "writes"),
    deletes: parseCount(value.deletes, "deletes"),
    averageLatencyMs,
    chart,
    collections,
    activity,
  };
}

app.get("/api/projects", async (_request, response) => {
  try {
    const { stdout } = await runCli("gcloud", [
      "projects",
      "list",
      "--filter=lifecycleState:ACTIVE",
      "--format=json",
    ]);
    const projects = parseJsonArray(stdout, "gcloud projects list");

    if (!projects.every(isGcloudProject)) {
      throw new Error("gcloud returned an invalid projects response");
    }

    const projectsWithBuckets = [];
    for (let index = 0; index < projects.length; index += 5) {
      const batch = projects.slice(index, index + 5);
      const inspectedBatch = await Promise.all(
        batch.map(async (project) => ({
          ...project,
          queryBucket: await inspectProjectQueryBucket(project.projectId),
        })),
      );
      projectsWithBuckets.push(...inspectedBatch);
    }

    response.json(projectsWithBuckets);
  } catch (error) {
    console.error("Failed to load Google Cloud projects:", error);
    response.status(500).json({
      error:
        "No se pudieron cargar los proyectos. Verifica gcloud y tu autenticación.",
    });
  }
});

app.get("/api/projects/:projectId", async (request, response) => {
  const { projectId } = request.params;
  if (!projectIdPattern.test(projectId)) {
    response
      .status(400)
      .json({ error: "El identificador del proyecto no es válido." });
    return;
  }
  try {
    response.json({
      projectId,
      name: projectId,
      queryBucket: await inspectProjectQueryBucket(projectId),
    });
  } catch (error) {
    console.error("Failed to inspect project:", error);
    response.status(500).json({ error: "No se pudo verificar el proyecto." });
  }
});
const usageCache = createAsyncCache<{
  data: ReturnType<typeof parseUsageRow>;
  fetchedAt: string;
}>(30_000, 50);
app.get("/api/projects/:projectId/usage", async (request, response) => {
  const { projectId } = request.params;
  const range = request.query.range;

  if (!projectIdPattern.test(projectId)) {
    response
      .status(400)
      .json({ error: "El identificador del proyecto no es válido." });
    return;
  }

  if (range !== "24h" && range !== "7d" && range !== "30d") {
    response
      .status(400)
      .json({ error: "El periodo seleccionado no es válido." });
    return;
  }

  const bucket = await inspectProjectQueryBucket(projectId);
  if (bucket.status !== "ready" || !bucket.linkedDatasetId) {
    response.status(bucket.status === "unavailable" ? 502 : 409).json({
      error:
        bucket.error ??
        "Este proyecto no tiene un query bucket con dataset de BigQuery enlazado.",
      queryBucket: bucket,
    });
    return;
  }

  try {
    const datasetId = bucket.linkedDatasetId;
    const result = await usageCache(
      JSON.stringify([projectId, datasetId, range]),
      async () => {
        const sql = buildUsageQuery(projectId, datasetId, range);
        const { stdout } = await runCli(
          "bq",
          [
            "query",
            `--project_id=${projectId}`,
            "--use_legacy_sql=false",
            "--format=json",
          ],
          sql,
        );
        const rows = parseJsonArray(stdout, "bq query");
        if (rows.length === 0)
          throw new Error("BigQuery returned no usage result");
        return {
          data: parseUsageRow(rows[0]),
          fetchedAt: new Date().toISOString(),
        };
      },
    );
    response.json({
      projectId,
      range,
      queryBucket: bucket,
      ...result.data,
      fetchedAt: result.fetchedAt,
    });
  } catch (error) {
    console.error(
      `Failed to query Firestore audit logs for project ${projectId}:`,
      error,
    );
    response.status(502).json({
      error:
        "No se pudieron consultar los logs con BigQuery. Verifica los permisos y la configuración del dataset.",
    });
  }
});

app.get("/api/projects/:projectId/logs", async (request, response) => {
  const projectId = request.params.projectId;
  const range = request.query.range;
  const collection =
    typeof request.query.collection === "string"
      ? request.query.collection.trim()
      : "";
  const operation =
    typeof request.query.operation === "string"
      ? request.query.operation
      : "all";
  const page = Number(request.query.page ?? 0);
  const snapshot =
    request.query.snapshot === undefined
      ? Date.now()
      : Number(request.query.snapshot);
  if (
    !Number.isSafeInteger(snapshot) ||
    snapshot < 0 ||
    snapshot > Date.now() + 60000
  ) {
    response.status(400).json({ error: "Instantánea no válida." });
    return;
  }
  const before =
    typeof request.query.before === "string" ? request.query.before : "";
  const skip = Number(request.query.skip ?? 0);
  if (
    (page > 0 && !before) ||
    (before &&
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?\+00$/.test(
        before,
      )) ||
    !Number.isSafeInteger(skip) ||
    skip < 0 ||
    skip > 50000 ||
    (!before && skip !== 0)
  ) {
    response.status(400).json({ error: "Cursor no válido." });
    return;
  }
  const cursorClause = before
    ? `AND timestamp <= TIMESTAMP(CAST(FROM_BASE64('${Buffer.from(before, "utf8").toString("base64")}') AS STRING))`
    : "";

  if (
    !projectIdPattern.test(projectId) ||
    (range !== "24h" && range !== "7d" && range !== "30d") ||
    collection.length > 200 ||
    !["all", "read", "write", "delete", "listen"].includes(operation) ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 1000
  ) {
    response.status(400).json({ error: "Filtros no válidos." });
    return;
  }
  const bucket = await inspectProjectQueryBucket(projectId);
  if (bucket.status !== "ready" || !bucket.linkedDatasetId) {
    response.status(409).json({
      error: bucket.error ?? "No hay un dataset de BigQuery enlazado.",
    });
    return;
  }
  try {
    const usageSql = buildUsageQuery(
      projectId,
      bucket.linkedDatasetId,
      range,
    ).replace("CURRENT_TIMESTAMP()", `TIMESTAMP_MILLIS(${snapshot})`);
    const marker = "\nSELECT\n  COUNTIF(operation = 'read')";
    const end = usageSql.indexOf(marker);
    if (end < 0)
      throw new Error("No se pudo construir la consulta de registros");
    const encoded = Buffer.from(collection, "utf8").toString("base64");
    const sql =
      usageSql.slice(0, end) +
      `\nSELECT CAST(timestamp AS STRING) AS time, method_name AS method, operation, collection_name AS collection, document_path AS path, status_code AS status, latency_ms AS latency FROM classified WHERE (@@COLLECTION@@) AND (@@OPERATION@@) AND timestamp <= TIMESTAMP_MILLIS(${snapshot}) ${cursorClause} ORDER BY timestamp DESC, method_name, collection_name, document_path, status_code, latency_ms LIMIT 51 OFFSET ${skip}`
        .replace(
          "@@COLLECTION@@",
          collection
            ? `STRPOS(LOWER(collection_name), LOWER(CAST(FROM_BASE64('${encoded}') AS STRING))) > 0`
            : "TRUE",
        )
        .replace(
          "@@OPERATION@@",
          operation === "all" ? "TRUE" : `operation = '${operation}'`,
        );
    const { stdout } = await runCli(
      "bq",
      [
        "query",
        `--project_id=${projectId}`,
        "--use_legacy_sql=false",
        "--format=json",
      ],
      sql,
    );
    const rows = parseJsonArray(stdout, "bq query");
    response.json({
      rows: rows.slice(0, 50),
      hasMore: rows.length > 50,
      page,
      snapshot,
    });
  } catch (error) {
    console.error("Failed to explore Firestore logs:", error);
    response
      .status(502)
      .json({ error: "No se pudieron consultar los registros con BigQuery." });
  }
});
app.listen(port, () => {
  console.log(`Local API listening on http://localhost:${port}`);
});
