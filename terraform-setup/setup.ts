import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const INFRA = join(import.meta.dirname, "infra");
const PROJECTS = join(import.meta.dirname, "projects");

interface Config {
  project_id: string;
  log_bucket_enabled: boolean;
  log_bucket_id: string;
  log_bucket_location: string;
  log_bucket_retention_days: number;
  log_bucket_analytics: boolean;
  log_linked_dataset_enabled: boolean;
  log_linked_dataset_id: string;
}

interface ExistingBucket {
  id: string;
  location: string;
  retentionDays: number;
  analyticsEnabled: boolean;
  system: boolean; // _Default o _Required
}

const rl = createInterface({ input: stdin, output: stdout });

async function ask(
  question: string,
  valid: (v: string) => boolean,
  fallback: string,
): Promise<string> {
  while (true) {
    const answer =
      (await rl.question(`${question} [${fallback}]: `)).trim() || fallback;
    if (valid(answer)) return answer;
    console.log("Valor no válido, intenta de nuevo.");
  }
}

async function askBool(question: string, fallback: boolean): Promise<boolean> {
  const answer = await ask(
    `${question} (s/n)`,
    (v) => /^[sn]$/i.test(v),
    fallback ? "s" : "n",
  );
  return answer.toLowerCase() === "s";
}

function run(
  cmd: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): void {
  const result = spawnSync(cmd, args, { stdio: "inherit", env, shell: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${cmd} ${args[0]} falló`);
}

/** Ejecuta un comando y devuelve su salida; no falla si el comando devuelve error. */
function capture(
  cmd: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): string {
  const result = spawnSync(cmd, args, { encoding: "utf8", env, shell: true });
  if (result.error) throw result.error;
  return result.stdout ?? "";
}

/** Ejecuta gcloud y parsea su JSON. Devuelve null si gcloud falla. */
function gcloudJson<T>(args: string[]): T[] | null {
  const result = spawnSync("gcloud", [...args, "--format=json"], {
    encoding: "utf8",
    shell: true
  });
  if (result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout) as T[];
  } catch {
    return null;
  }
}

function listProjects(): string[] {
  const items = gcloudJson<{ projectId: string }>([
    "projects",
    "list",
    "--filter=lifecycleState:ACTIVE",
  ]);
  return (items ?? []).map((p) => p.projectId).sort();
}

/** Log buckets del proyecto, incluidos _Default y _Required. */
function listLogBuckets(projectId: string): ExistingBucket[] | null {
  const items = gcloudJson<{
    name: string;
    retentionDays?: number;
    analyticsEnabled?: boolean;
    lifecycleState?: string;
  }>(["logging", "buckets", "list", `--project=${projectId}`]);
  if (!items) return null;
  return items.flatMap((b) => {
    const m = /^projects\/[^/]+\/locations\/([^/]+)\/buckets\/([^/]+)$/.exec(
      b.name,
    );
    if (!m) return [];
    if (b.lifecycleState && b.lifecycleState !== "ACTIVE") return [];
    return [
      {
        id: m[2],
        location: m[1],
        retentionDays: b.retentionDays ?? 30,
        analyticsEnabled: b.analyticsEnabled ?? false,
        system: m[2].startsWith("_"),
      },
    ];
  });
}

/** IDs de los datasets enlazados de un bucket. */
function listLinks(projectId: string, bucket: ExistingBucket): string[] {
  const items = gcloudJson<{ name: string }>([
    "logging",
    "links",
    "list",
    `--bucket=${bucket.id}`,
    `--location=${bucket.location}`,
    `--project=${projectId}`,
  ]);
  return (items ?? [])
    .map((l) => l.name.split("/").pop() ?? "")
    .filter(Boolean);
}

function sinkExists(projectId: string, name: string): boolean {
  const items = gcloudJson<{ name: string }>([
    "logging",
    "sinks",
    "list",
    `--project=${projectId}`,
  ]);
  return (items ?? []).some((s) => s.name.split("/").pop() === name);
}

async function chooseProject(): Promise<string> {
  const projects = listProjects();
  if (projects.length === 0) {
    console.log(
      "No pude listar tus proyectos con gcloud (¿hiciste 'gcloud auth login'?).",
    );
    return ask(
      "ID del proyecto",
      (v) => /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(v),
      "",
    );
  }
  projects.forEach((p, i) => {
    const configured = existsSync(join(PROJECTS, p, "terraform.tfvars.json"))
      ? "  (ya configurado)"
      : "";
    console.log(`  ${i + 1}) ${p}${configured}`);
  });
  while (true) {
    const answer = (
      await rl.question("Elige un proyecto (número o ID): ")
    ).trim();
    const byNumber = projects[Number(answer) - 1];
    if (byNumber) return byNumber;
    if (projects.includes(answer)) return answer;
    console.log("Opción no válida.");
  }
}

function loadConfig(projectId: string, file: string): Config {
  const defaults: Config = {
    project_id: projectId,
    log_bucket_enabled: false,
    log_bucket_id: "audit-logs",
    log_bucket_location: "global",
    log_bucket_retention_days: 30,
    log_bucket_analytics: false,
    log_linked_dataset_enabled: false,
    log_linked_dataset_id: "audit_logs",
  };
  if (!existsSync(file)) return defaults;
  return {
    ...defaults,
    ...JSON.parse(readFileSync(file, "utf8")),
    project_id: projectId,
  };
}

/** Si ya hay log buckets en el proyecto, deja elegir uno en vez de crear otro. */
async function chooseExistingBucket(
  projectId: string,
  current: Config,
): Promise<ExistingBucket | undefined> {
  const found = listLogBuckets(projectId);
  if (found === null) {
    console.log(
      "No pude consultar los log buckets existentes con gcloud; se asumirá que no hay ninguno.",
    );
    return undefined;
  }
  if (found.length === 0) return undefined;

  console.log("\nLog buckets que ya existen en el proyecto:");
  found.forEach((b, i) => {
    const sql = b.analyticsEnabled ? ", SQL activado" : "";
    const sys = b.system ? ", del sistema" : "";
    console.log(
      `  ${i + 1}) ${b.id} (${b.location}, ${b.retentionDays} días${sql}${sys})`,
    );
  });
  console.log("  0) Crear uno nuevo");
  const matching = found.findIndex((b) => b.id === current.log_bucket_id) + 1;
  const firstCustom = found.findIndex((b) => !b.system) + 1;
  const choice = Number(
    await ask(
      "Elige un bucket",
      (v) => /^\d+$/.test(v) && Number(v) <= found.length,
      String(matching || firstCustom || 1),
    ),
  );
  return choice > 0 ? found[choice - 1] : undefined;
}

async function main(): Promise<void> {
  const projectId = await chooseProject();
  const dir = join(PROJECTS, projectId);
  mkdirSync(dir, { recursive: true });

  const varFile = join(dir, "terraform.tfvars.json");
  const stateFile = join(dir, "terraform.tfstate");
  const planFile = join(dir, "plan.tfplan");
  const env = { ...process.env, TF_DATA_DIR: join(dir, ".terraform") };

  const current = loadConfig(projectId, varFile);
  console.log(`\nProyecto: ${projectId}. Enter conserva el valor actual.\n`);

  console.log(
    "Audit logs de Firebase: siempre activos (ADMIN_READ, DATA_READ, DATA_WRITE).\n",
  );

  // --- Log bucket ---
  const log_bucket_enabled = await askBool(
    "¿Activar log bucket en el proyecto?",
    current.log_bucket_enabled,
  );
  let {
    log_bucket_id,
    log_bucket_location,
    log_bucket_retention_days,
    log_bucket_analytics,
  } = current;
  let { log_linked_dataset_enabled, log_linked_dataset_id } = current;
  let existing: ExistingBucket | undefined;
  let existingLink: string | undefined;

  if (log_bucket_enabled) {
    existing = await chooseExistingBucket(projectId, current);

    if (existing) {
      // Se usa el bucket que ya existe: no se pregunta ID ni ubicación.
      log_bucket_id = existing.id;
      log_bucket_location = existing.location;
      console.log(
        `\nSe usará el bucket existente '${existing.id}' (${existing.location}).`,
      );
      if (existing.system) {
        console.log(
          "Es un bucket del sistema: no se crea ningún sink, porque Google ya enruta a _Default los audit logs de " +
            "acceso a datos. Los de actividad de administración van a _Required.",
        );
      } else {
        console.log(
          "Terraform pasará a administrarlo: si luego respondes 'n' a esta opción, el plan propondrá eliminarlo.",
        );
      }
    } else {
      log_bucket_id = await ask(
        "ID del bucket",
        (v) => /^[a-z][a-z0-9_-]{0,99}$/.test(v),
        current.log_bucket_id,
      );
      log_bucket_location = await ask(
        "Ubicación",
        (v) => /^[a-z0-9-]+$/.test(v),
        current.log_bucket_location,
      );
    }

    log_bucket_retention_days = Number(
      await ask(
        "Días de retención (1-3650)",
        (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 3650,
        String(existing?.retentionDays ?? current.log_bucket_retention_days),
      ),
    );

    if (existing?.analyticsEnabled) {
      console.log(
        "SQL (Log Analytics) ya está activado en este bucket y no se puede desactivar.",
      );
      log_bucket_analytics = true;
    } else {
      log_bucket_analytics = await askBool(
        "¿Activar SQL sobre los logs (Log Analytics)?",
        existing ? true : current.log_bucket_analytics,
      );
    }

    // Google no permite cambiar la retención y activar SQL en la misma operación.
    if (
      existing &&
      !existing.analyticsEnabled &&
      log_bucket_analytics &&
      log_bucket_retention_days !== existing.retentionDays
    ) {
      console.log(
        `No se puede cambiar la retención y activar SQL a la vez: se conserva ${existing.retentionDays} días. ` +
          "Cambia la retención en otra ejecución, después de activar SQL.",
      );
      log_bucket_retention_days = existing.retentionDays;
    }

    log_linked_dataset_enabled = false;
    if (log_bucket_analytics) {
      existingLink = existing ? listLinks(projectId, existing)[0] : undefined;
      if (existingLink) {
        console.log(
          `El bucket ya tiene un dataset enlazado de BigQuery: '${existingLink}' (solo se permite uno).`,
        );
        log_linked_dataset_enabled = await askBool("¿Mantenerlo?", true);
        log_linked_dataset_id = existingLink;
      } else {
        log_linked_dataset_enabled = await askBool(
          "¿Crear dataset enlazado de BigQuery (consultar desde BigQuery)?",
          current.log_linked_dataset_enabled,
        );
        if (log_linked_dataset_enabled) {
          log_linked_dataset_id = await ask(
            "ID del dataset (letras, números y _)",
            (v) => /^[A-Za-z0-9_]{1,100}$/.test(v),
            current.log_linked_dataset_id,
          );
        }
      }
    }
  }

  const config: Config = {
    project_id: projectId,
    log_bucket_enabled,
    log_bucket_id,
    log_bucket_location,
    log_bucket_retention_days,
    log_bucket_analytics,
    log_linked_dataset_enabled,
    log_linked_dataset_id,
  };
  writeFileSync(varFile, JSON.stringify(config, null, 2));

  run("terraform", [`-chdir=${INFRA}`, "init", "-input=false"], env);

  // Recursos que ya existen en GCP pero Terraform aún no conoce: se importan en vez de crearse.
  if (log_bucket_enabled && existing) {
    const inState = capture(
      "terraform",
      [`-chdir=${INFRA}`, "state", "list", `-state=${stateFile}`],
      env,
    );
    const bucketPath = `projects/${projectId}/locations/${existing.location}/buckets/${existing.id}`;
    const imports: [string, string][] = [];

    if (!inState.includes("google_logging_project_bucket_config.audit")) {
      imports.push([
        "google_logging_project_bucket_config.audit[0]",
        bucketPath,
      ]);
    }
    const sinkName = `${existing.id}-sink`;
    if (
      !existing.system &&
      !inState.includes("google_logging_project_sink.audit") &&
      sinkExists(projectId, sinkName)
    ) {
      imports.push([
        "google_logging_project_sink.audit[0]",
        `projects/${projectId}/sinks/${sinkName}`,
      ]);
    }
    if (
      existingLink &&
      !inState.includes("google_logging_linked_dataset.audit")
    ) {
      imports.push([
        "google_logging_linked_dataset.audit[0]",
        `${bucketPath}/links/${existingLink}`,
      ]);
    }

    for (const [address, id] of imports) {
      console.log(`\nImportando ${address} (ya existe en GCP)...`);
      run(
        "terraform",
        [
          `-chdir=${INFRA}`,
          "import",
          "-input=false",
          `-var-file=${varFile}`,
          `-state=${stateFile}`,
          address,
          id,
        ],
        env,
      );
    }
  }

  run(
    "terraform",
    [
      `-chdir=${INFRA}`,
      "plan",
      `-var-file=${varFile}`,
      `-state=${stateFile}`,
      `-out=${planFile}`,
    ],
    env,
  );

  const confirm = await rl.question(
    "\n¿Aplicar estos cambios? (escribe 'si'): ",
  );
  if (confirm.trim().toLowerCase() !== "si") {
    console.log(
      "Cancelado. No se cambió nada en GCP (tus respuestas quedaron guardadas).",
    );
    return;
  }
  run(
    "terraform",
    [`-chdir=${INFRA}`, "apply", `-state=${stateFile}`, planFile],
    env,
  );
}

main()
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
