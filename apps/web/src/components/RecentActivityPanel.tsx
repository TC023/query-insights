import { Button } from 'antd'
import { ArrowUpRight } from 'lucide-react'

export interface RecentActivity {
  collection: string
  operation: 'Lectura' | 'Escritura' | 'Eliminación' | 'Listen'
  path: string
  time: string
  status: 'Correcta' | 'Lenta' | 'Error'
}

interface RecentActivityPanelProps {
  activity: RecentActivity[]
}

function RecentActivityPanel({ activity }: RecentActivityPanelProps) {
  return (
    <section className="panel activity-table-panel">
      <div className="panel-heading table-heading">
        <div><h2>Actividad reciente</h2><p>Últimas operaciones registradas en tu proyecto</p></div>
        <Button className="view-all-button">Ver actividad <ArrowUpRight size={14} /></Button>
      </div>
      <div className="table-scroll">
        <table className="activity-table">
          <thead>
            <tr><th>COLECCIÓN</th><th>OPERACIÓN</th><th>RUTA DEL DOCUMENTO</th><th>HORA</th><th>ESTADO</th></tr>
          </thead>
          <tbody>
            {activity.map((item, index) => (
              <tr key={`${item.time}-${index}`}>
                <td><span className="table-collection-dot" />{item.collection}</td>
                <td>
                  <span className={`operation-badge ${item.operation === 'Listen' ? 'listen-badge' : item.operation === 'Lectura' ? 'read-badge' : 'write-badge'}`}>
                    {item.operation}
                  </span>
                </td>
                <td><code>{item.path}</code></td>
                <td className="time-cell">
                  {new Date(item.time).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}
                </td>
                <td>
                  <span className={`status-badge ${item.status === 'Lenta' ? 'slow-status' : item.status === 'Error' ? 'error-status' : ''}`}>
                    <span />{item.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default RecentActivityPanel
