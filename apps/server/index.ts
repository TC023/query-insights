import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import express from 'express'

interface GcloudProject {
  projectId: string
  name?: string
}

const execFileAsync = promisify(execFile)
const app = express()
const port = Number(process.env.PORT ?? 3001)

function isGcloudProject(value: unknown): value is GcloudProject {
  return (
    typeof value === 'object' &&
    value !== null &&
    'projectId' in value &&
    typeof value.projectId === 'string' &&
    (!('name' in value) || typeof value.name === 'string')
  )
}

app.get('/api/projects', async (_request, response) => {
  try {
    const command = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'gcloud'
    const args =
      process.platform === 'win32'
        ? ['/d', '/s', '/c', 'gcloud projects list --format=json']
        : ['projects', 'list', '--format=json']
    const { stdout } = await execFileAsync(
      command,
      args,
      { maxBuffer: 10 * 1024 * 1024, timeout: 30_000 },
    )
    const projects: unknown = JSON.parse(stdout)

    if (!Array.isArray(projects) || !projects.every(isGcloudProject)) {
      throw new Error('gcloud returned an invalid projects response')
    }

    response.json(projects)
  } catch (error) {
    console.error('Failed to load Google Cloud projects:', error)
    response.status(500).json({
      error: 'No se pudieron cargar los proyectos. Verifica gcloud y tu autenticación.',
    })
  }
})

app.listen(port, () => {
  console.log(`Local API listening on http://localhost:${port}`)
})