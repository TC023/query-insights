import { useEffect, useState } from 'react'
import { ChevronDown, Flame, Radio } from 'lucide-react'

interface GcloudProject {
  projectId: string
  name?: string
}

interface ProjectListenBarProps {
  listenConnections: number
}

function isGcloudProject(value: unknown): value is GcloudProject {
  return (
    typeof value === 'object' &&
    value !== null &&
    'projectId' in value &&
    typeof value.projectId === 'string' &&
    (!('name' in value) || typeof value.name === 'string')
  )
}

function ProjectListenBar({ listenConnections }: ProjectListenBarProps) {
  const [projects, setProjects] = useState<GcloudProject[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    async function loadProjects() {
      try {
        const response = await fetch('/api/projects')
        const payload: unknown = await response.json()

        if (!response.ok) {
          const message =
            typeof payload === 'object' &&
            payload !== null &&
            'error' in payload &&
            typeof payload.error === 'string'
              ? payload.error
              : 'No se pudieron cargar los proyectos.'
          throw new Error(message)
        }

        if (!Array.isArray(payload) || !payload.every(isGcloudProject)) {
          throw new Error('El servidor devolvió una lista de proyectos no válida.')
        }

        if (isMounted) {
          setProjects(payload)
          setSelectedProjectId(payload[0]?.projectId ?? '')
        }
      } catch (loadError) {
        if (isMounted) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'No se pudieron cargar los proyectos.',
          )
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    void loadProjects()
    return () => {
      isMounted = false
    }
  }, [])

  return (
    <div className="project-toolbar">
      <label className="content-project-switcher">
        <span className="project-avatar"><Flame size={17} fill="currentColor" /></span>
        <span className="project-copy">
          <span className="project-label">PROYECTO ACTUAL</span>
          <select
            className="project-select"
            aria-label="Seleccionar proyecto de Google Cloud"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            disabled={isLoading || projects.length === 0}
          >
            <option value="" disabled>
              {isLoading ? 'Cargando proyectos...' : 'No hay proyectos disponibles'}
            </option>
            {projects.map((project) => (
              <option key={project.projectId} value={project.projectId}>
                {project.name && project.name !== project.projectId
                  ? `${project.name} (${project.projectId})`
                  : project.projectId}
              </option>
            ))}
          </select>
        </span>
        <ChevronDown size={15} className="project-chevron" />
      </label>
      {error && <span className="project-error" role="alert">{error}</span>}
      <div
        className="listen-indicator"
        role="status"
        aria-label={`${listenConnections} conexiones de listen activas`}
      >
        <span className="listen-icon"><Radio size={17} /></span>
        <span className="listen-copy">
          <strong>{listenConnections} conexiones de listen activas</strong>
          <small>Escuchas en tiempo real de Firestore</small>
        </span>
        <span className="listen-live"><i /> Conectado</span>
      </div>
    </div>
  )
}

export default ProjectListenBar
