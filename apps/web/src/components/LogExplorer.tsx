import { useEffect, useRef, useState } from "react";
type LogRow = {
    time: string;
    method: string;
    operation: string;
    collection: string;
    path: string;
    status: string | number | null;
    latency: string | number | null;
};
type Result = { rows: LogRow[]; hasMore: boolean; page: number; snapshot: number; before: string; skip: number };
type Filters = { collection: string; operation: string };
type Props = { projectId: string; range: string; collections: string[] };
const labels: Record<string, string> = {
    read: "Lectura",
    write: "Escritura",
    delete: "Eliminación",
    listen: "Listen",
    all: "Todas",
};
export default function LogExplorer({ projectId, range, collections }: Props) {
    const [collection, setCollection] = useState("");
    const [operation, setOperation] = useState("all");
    const [applied, setApplied] = useState<Filters>({
        collection: "",
        operation: "all",
    });
    const [result, setResult] = useState<Result | null>(null);
    const [pages, setPages] = useState<Record<number, Result>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const controller = useRef<AbortController | null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    async function search(page: number, filters: Filters, snapshot?: number, before = "", skip = 0) {
        controller.current?.abort();
        const current = new AbortController();
        controller.current = current;
        setLoading(true);
        setError("");
        if (page === 0) setResult(null);
        if (page === 0) setPages({});
        setApplied(filters);
        try {
            const params = new URLSearchParams({
                range,
                collection: filters.collection,
                operation: filters.operation,
                page: String(page),
            });
            if (snapshot !== undefined) params.set("snapshot", String(snapshot));
            if (before) { params.set("before", before); params.set("skip", String(skip)); }
            const response = await fetch(
                `/api/projects/${encodeURIComponent(projectId)}/logs?${params}`,
                { signal: current.signal },
            );
            const payload = await response.json();
            if (!response.ok)
                throw new Error(
                    typeof payload.error === "string"
                        ? payload.error
                        : "No se pudieron consultar los registros.",
                );
            if (!Array.isArray(payload.rows) || typeof payload.hasMore !== "boolean" || !Number.isSafeInteger(payload.snapshot))
                throw new Error("Respuesta de registros no válida.");
            if (!current.signal.aborted) { const nextResult: Result = { rows: payload.rows, hasMore: payload.hasMore, page, snapshot: payload.snapshot, before, skip }; setPages((old) => ({ ...old, [page]: nextResult })); setResult(nextResult); }
        } catch (reason) {
            if (!current.signal.aborted)
                setError(
                    reason instanceof Error
                        ? reason.message
                        : "No se pudieron consultar los registros.",
                );
        } finally {
            if (!current.signal.aborted) setLoading(false);
        }
    }
    function nextPage() { if (!result) return; const cached = pages[result.page + 1]; if (cached) { setResult(cached); return; } const last = result.rows[result.rows.length - 1]?.time; if (!last) return; const count = result.rows.filter((row) => row.time === last).length + (result.before === last ? result.skip : 0); void search(result.page + 1, applied, result.snapshot, last, count); }

    return (
        <section className="log-explorer" aria-labelledby="explorer-title">
            <div className="explorer-heading">
                <div>
                    <h2 id="explorer-title">Explorar registros</h2>
                    <p>
                        Busca eventos en el proyecto y periodo seleccionados. Cada búsqueda
                        consulta BigQuery.
                    </p>
                </div>
            </div>
            <form
                className="explorer-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    void search(0, { collection: collection.trim(), operation });
                }}
            >
                <label>
                    Colección
                    <input
                        list="collection-options"
                        value={collection}
                        onChange={(event) => setCollection(event.target.value)}
                        placeholder="Todas las colecciones"
                        maxLength={200}
                    />
                </label>
                <datalist id="collection-options">
                    {collections.map((name) => (
                        <option key={name} value={name} />
                    ))}
                </datalist>
                <label>
                    Operación
                    <select
                        value={operation}
                        onChange={(event) => setOperation(event.target.value)}
                    >
                        <option value="all">Todas</option>
                        <option value="read">Lectura</option>
                        <option value="write">Escritura</option>
                        <option value="delete">Eliminación</option>
                        <option value="listen">Listen</option>
                    </select>
                </label>
                <button type="submit" disabled={!projectId || loading}>
                    Buscar registros
                </button>
            </form>
            {collections.length > 0 && (
                <div className="explorer-shortcuts">
                    <span>Colecciones frecuentes:</span>
                    {collections.slice(0, 6).map((name) => (
                        <button
                            type="button"
                            key={name}
                            disabled={!projectId || loading}
                            onClick={() => {
                                setCollection(name);
                                void search(0, { collection: name, operation });
                            }}
                        >
                            {name}
                        </button>
                    ))}
                </div>
            )}
            {loading && <p role="status">Consultando registros…</p>}
            {error && (
                <p className="explorer-error" role="alert">
                    {error}
                </p>
            )}
            {result && (
                <div className="explorer-results">
                    <p>
                        {result.rows.length} registros · Página {result.page + 1} ·{" "}
                        {applied.collection || "Todas las colecciones"} ·{" "}
                        {labels[applied.operation]}
                    </p>
                    {result.rows.length === 0 ? (
                        <p>No hay registros para estos filtros.</p>
                    ) : (
                        <div className="explorer-list" key={result.page}>
                            {result.rows.map((row, index) => (
                                <details className="explorer-row" key={`${row.time}-${index}`}>
                                    <summary>
                                        <time>{row.time}</time>
                                        <strong>{row.collection}</strong>
                                        <span className={`explorer-operation ${row.operation}`}>
                                            {labels[row.operation] ?? row.operation}
                                        </span>
                                        <span className="explorer-path">{row.path}</span>
                                    </summary>
                                    <div className="explorer-detail">
                                        <span>Método: {row.method}</span>
                                        <span>Estado: {row.status ?? "Sin datos"}</span>
                                        <span>
                                            Latencia:{" "}
                                            {row.latency == null ? "Sin datos" : `${row.latency} ms`}
                                        </span>
                                    </div>
                                </details>
                            ))}
                        </div>
                    )}
                    <div className="explorer-pagination">
                        <button
                            type="button"
                            disabled={loading || result.page === 0}
                            onClick={() => setResult(pages[result.page - 1] ?? null)}
                        >
                            Anterior
                        </button>
                        <button
                            type="button"
                            disabled={loading || !result.hasMore}
                            onClick={nextPage}
                        >
                            Siguiente
                        </button>
                    </div>
                </div>
            )}
            <p className="explorer-note">
                La colección y ruta pueden no identificarse; en operaciones por lotes se
                atribuye el primer documento. Los eventos no equivalen necesariamente a
                lecturas facturadas.
            </p>
        </section>
    );
}
