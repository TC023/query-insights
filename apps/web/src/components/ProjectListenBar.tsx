import { Flame, Radio } from 'lucide-react'

export interface QueryBucket {
  bucketId: string | null
  location: string | null
  linkedDatasetId: string | null
  status: 'ready' | 'missing' | 'analytics-disabled' | 'dataset-not-linked' | 'unavailable'
  error?: string
}

export interface GcloudProject {
  projectId: string
  name?: string
  queryBucket: QueryBucket
}

interface ProjectListenBarProps {
  projects: GcloudProject[]
  selectedProjectId: string
  isLoadingProjects: boolean
  error: string | null
  onProjectChange: (projectId: string) => void
}

const bucketStatusText: Record<QueryBucket['status'], string> = {
  ready: 'SQL disponible',
  missing: 'Sin bucket de logs',
  'analytics-disabled': 'Analytics desactivado',
  'dataset-not-linked': 'Dataset sin enlazar',
  unavailable: 'No se pudo verificar',
}

function ProjectListenBar({
  projects,
  selectedProjectId,
  isLoadingProjects,
  error,
  onProjectChange,
}: ProjectListenBarProps) {
  const selectedProject = projects.find((project) => project.projectId === selectedProjectId)
  const bucket = selectedProject?.queryBucket

  return (
    <div className="project-toolbar">
      <form className="content-project-switcher" onSubmit={(event) => { event.preventDefault(); onProjectChange(String(new FormData(event.currentTarget).get('projectId') ?? '').trim()) }}><span className="project-avatar"><Flame size={17} fill="currentColor" /></span><label className="project-copy"><span className="project-label">ID DEL PROYECTO</span><input className="project-select" name="projectId" aria-label="ID del proyecto de Google Cloud" placeholder="ej. palacio-pwa" required /></label><button type="submit">Consultar</button></form>
      {error && <span className="project-error" role="alert">{error}</span>}
      <div
        className={`listen-indicator ${bucket?.status === 'ready' ? '' : 'query-bucket-unavailable'}`}
        role="status"
        aria-label={`Query bucket: ${bucket ? bucketStatusText[bucket.status] : 'pendiente'}`}
      >
        <span className="listen-icon"><Radio size={17} /></span>
        <span className="listen-copy">
          <strong>Query bucket: {bucket ? bucketStatusText[bucket.status] : isLoadingProjects ? 'verificando...' : selectedProjectId ? 'Sin datos' : 'Introduce un proyecto'}</strong>
          <small>
            {bucket?.bucketId
              ? `${bucket.bucketId}${bucket.linkedDatasetId ? ` · ${bucket.linkedDatasetId}` : ''}`
              : 'Cloud Logging · BigQuery'}
          </small>
        </span>
        <span className="listen-live">
          <i />{bucket?.status === 'ready' ? 'Listo' : 'Revisar'}
        </span>
      </div>
    </div>
  )
}

export default ProjectListenBar
