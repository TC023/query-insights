import LogExplorer from '../components/LogExplorer'
import { ConfigProvider, Select } from 'antd'
import { Activity, Database, Layers3, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import '../App.css'
import ActivityChartPanel, { type ActivityDataPoint } from '../components/ActivityChartPanel'
import CollectionsPanel, { type CollectionUsage } from '../components/CollectionsPanel'
import DashboardTopbar from '../components/DashboardTopbar'
import MetricCard from '../components/MetricCard'
import ProjectListenBar, {
  type GcloudProject,
  type QueryBucket,
} from '../components/ProjectListenBar'
import RecentActivityPanel, { type RecentActivity } from '../components/RecentActivityPanel'

type UsageRange = '24h' | '7d' | '30d'

interface UsageData {
  projectId: string
  range: UsageRange
  reads: number
  listens: number
  writes: number
  deletes: number
  averageLatencyMs: number | null
  chart: ActivityDataPoint[]
  collections: CollectionUsage[]
  activity: RecentActivity[]
  fetchedAt: string
}

const collectionColors = [
  '#7658e8',
  '#3e9ee8',
  '#33b89a',
  '#f1a94e',
  '#e87575',
  '#8a72d6',
  '#56a7a0',
  '#ce8b45',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isQueryBucket(value: unknown): value is QueryBucket {
  return (
    isRecord(value) &&
    (value.bucketId === null || typeof value.bucketId === 'string') &&
    (value.location === null || typeof value.location === 'string') &&
    (value.linkedDatasetId === null || typeof value.linkedDatasetId === 'string') &&
    ['ready', 'missing', 'analytics-disabled', 'dataset-not-linked', 'unavailable'].includes(
      String(value.status),
    )
  )
}

function isProject(value: unknown): value is GcloudProject {
  return (
    isRecord(value) &&
    typeof value.projectId === 'string' &&
    (!('name' in value) || typeof value.name === 'string') &&
    isQueryBucket(value.queryBucket)
  )
}

function isUsageData(value: unknown): value is UsageData {
  return (
    isRecord(value) &&
    typeof value.projectId === 'string' &&
    ['24h', '7d', '30d'].includes(String(value.range)) &&
    isNumber(value.reads) && isNumber(value.listens) &&
    isNumber(value.writes) &&
    isNumber(value.deletes) &&
    (value.averageLatencyMs === null || isNumber(value.averageLatencyMs)) &&
    typeof value.fetchedAt === 'string' &&
    Array.isArray(value.chart) &&
    value.chart.every(
      (point) =>
        isRecord(point) &&
        typeof point.time === 'string' &&
        isNumber(point.reads) && isNumber(point.listens) &&
        isNumber(point.writes) &&
        isNumber(point.deletes),
    ) &&
    Array.isArray(value.collections) &&
    value.collections.every(
      (collection) =>
        isRecord(collection) &&
        typeof collection.name === 'string' &&
        isNumber(collection.reads) && isNumber(collection.listens) &&
        isNumber(collection.writes) &&
        isNumber(collection.deletes) &&
        isNumber(collection.share),
    ) &&
    Array.isArray(value.activity) &&
    value.activity.every(
      (event) =>
        isRecord(event) &&
        typeof event.collection === 'string' &&
        ['Listen', 'Lectura', 'Escritura', 'Eliminación'].includes(String(event.operation)) &&
        typeof event.path === 'string' &&
        typeof event.time === 'string' &&
        ['Correcta', 'Lenta', 'Error'].includes(String(event.status)),
    )
  )
}

function getErrorMessage(payload: unknown, fallback: string): string {
  return isRecord(payload) && typeof payload.error === 'string' ? payload.error : fallback
}

function formatCompact(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

function FirestoreUsagePage() {
  const [range, setRange] = useState<UsageRange>('7d')
  const [projects, setProjects] = useState<GcloudProject[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [isLoadingProjects, setIsLoadingProjects] = useState(true)
  const [projectsError, setProjectsError] = useState<string | null>(null)
  const [usage, setUsage] = useState<UsageData | null>(null)
  const [isLoadingUsage, setIsLoadingUsage] = useState(false)
  const [usageError, setUsageError] = useState<string | null>(null)

  const [projectRequest, setProjectRequest] = useState(0)
  useEffect(() => {
    if (!selectedProjectId) { setProjects([]); setIsLoadingProjects(false); setProjectsError(null); return }
    const controller = new AbortController()
    setProjects([]); setProjectsError(null); setIsLoadingProjects(true)
    void (async () => {
      try {
        const response = await fetch(`/api/projects/${encodeURIComponent(selectedProjectId)}`, { signal: controller.signal })
        const payload: unknown = await response.json()
        if (!response.ok) throw new Error(getErrorMessage(payload, 'No se pudo verificar el proyecto.'))
        if (!isProject(payload)) throw new Error('El servidor devolvió un proyecto no válido.')
        if (!controller.signal.aborted) setProjects([payload])
      } catch (error) {
        if (!controller.signal.aborted) setProjectsError(error instanceof Error ? error.message : 'No se pudo verificar el proyecto.')
      } finally {
        if (!controller.signal.aborted) setIsLoadingProjects(false)
      }
    })()
    return () => controller.abort()
  }, [selectedProjectId, projectRequest])
  useEffect(() => {
    const project = projects.find((item) => item.projectId === selectedProjectId)
    if (!project || project.queryBucket.status !== 'ready') {
      setUsage(null)
      setUsageError(null)
      setIsLoadingUsage(false)
      return
    }

    const controller = new AbortController()
    setUsage(null)
    setUsageError(null)
    setIsLoadingUsage(true)

    async function loadUsage() {
      try {
        const response = await fetch(
          `/api/projects/${encodeURIComponent(selectedProjectId)}/usage?range=${range}`,
          { signal: controller.signal },
        )
        const payload: unknown = await response.json()
        if (!response.ok) {
          throw new Error(getErrorMessage(payload, 'No se pudieron consultar los logs.'))
        }
        if (!isUsageData(payload)) {
          throw new Error('El servidor devolvió métricas no válidas.')
        }
        setUsage({
          ...payload,
          collections: payload.collections.map((collection, index) => ({
            ...collection,
            color: collectionColors[index % collectionColors.length],
          })),
        })
      } catch (error) {
        if (!controller.signal.aborted) {
          setUsageError(error instanceof Error ? error.message : 'No se pudieron consultar los logs.')
        }
      } finally {
        if (!controller.signal.aborted) setIsLoadingUsage(false)
      }
    }

    void loadUsage()
    return () => controller.abort()
  }, [projects, range, selectedProjectId])


  const selectedProject = projects.find((project) => project.projectId === selectedProjectId)
  const totalOperations = usage ? usage.reads + usage.listens + usage.writes + usage.deletes : 0
  const chartData = usage?.chart ?? []
  const collections = usage?.collections ?? []
  const recentActivity = usage?.activity ?? []

  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#7057df',
          borderRadius: 9,
          fontFamily: "'Inter', 'Segoe UI', sans-serif",
          colorText: '#25243a',
          colorBorder: '#e9e8f0',
        },
      }}
    >
      <div className="app-shell">
        <main className="dashboard">
          <DashboardTopbar />
          <div className="page-content">
            <ProjectListenBar
              projects={projects}
              selectedProjectId={selectedProjectId}
              isLoadingProjects={isLoadingProjects}
              error={projectsError}
              onProjectChange={(id) => { setSelectedProjectId(id); setProjectRequest((n) => n + 1) }}
            />

            <section className="page-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> MONITOREO DE BASE DE DATOS</div>
                <h1>Resumen de uso</h1>
                <p className="page-subtitle">Actividad de Firestore basada en los logs de auditoría del proyecto.</p>
              </div>
              <div className="heading-controls">
                <Select
                  className="range-select"
                  value={range}
                  onChange={(value: UsageRange) => setRange(value)}
                  options={[
                    { value: '24h', label: 'Últimas 24 horas' },
                    { value: '7d', label: 'Últimos 7 días' },
                    { value: '30d', label: 'Últimos 30 días' },
                  ]}
                />
              </div>
            </section>

            {isLoadingUsage && <p className="dashboard-state" role="status">Consultando logs de Firestore...</p>}
            {usageError && <p className="dashboard-state dashboard-state-error" role="alert">{usageError}</p>}
            {!isLoadingUsage && !usageError && selectedProject &&
              selectedProject.queryBucket.status !== 'ready' && (
                <p className="dashboard-state" role="status">
                  {selectedProject.queryBucket.error ??
                    'Configura Analytics y un dataset de BigQuery enlazado en el bucket de Cloud Logging para consultar este proyecto.'}
                </p>
              )}
            {usage && totalOperations === 0 && (
              <p className="dashboard-state" role="status">
                No se encontraron eventos de Firestore en el periodo seleccionado.
              </p>
            )}

            <section className="metrics-grid" aria-label="Métricas principales">
              <MetricCard
                label="LECTURAS"
                value={usage ? formatCompact(usage.reads) : '—'}
                icon={<Database size={16} />}
                accent="purple"
                detail="Eventos de lectura registrados"
              />
              <MetricCard
                label="ESCRITURAS"
                value={usage ? formatCompact(usage.writes) : '—'}
                icon={<Activity size={16} />}
                accent="blue"
                detail="Eventos de escritura registrados"
              />
              <MetricCard
                label="ELIMINACIONES"
                value={usage ? formatCompact(usage.deletes) : '—'}
                icon={<Layers3 size={16} />}
                accent="orange"
                detail="Eventos de eliminación registrados"
              />
              <MetricCard label="LISTEN" value={usage ? formatCompact(usage.listens) : '—'} icon={<Activity size={16} />} accent="blue" detail="Eventos de escucha; no equivalen a lecturas facturadas" />
            </section>

            <section className="main-grid">
              <ActivityChartPanel data={chartData} totalOperations={totalOperations} />
              <CollectionsPanel collections={collections} />
            </section>

            <RecentActivityPanel activity={recentActivity} />
            <LogExplorer key={`${selectedProjectId}-${range}`} projectId={selectedProjectId} range={range} collections={collections.map((item) => item.name)} />

            <footer className="dashboard-footer">
              <span><ShieldCheck size={14} /> Datos consultados desde Cloud Logging + BigQuery</span>
              <span>
                {usage
                  ? `Última consulta: ${new Date(usage.fetchedAt).toLocaleString('es-MX')}`
                  : 'Sin consulta completada'}
                {selectedProject ? ` · Proyecto: ${selectedProject.projectId}` : ''}
              </span>
            </footer>
          </div>
        </main>
      </div>
    </ConfigProvider>
  )
}

export default FirestoreUsagePage
