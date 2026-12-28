import { Button, Input, Tooltip } from 'antd'
import { Bell, CircleHelp, Command, Search } from 'lucide-react'

function DashboardTopbar() {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <a className="brand" href="#" aria-label="Query Insights inicio">
          <span className="brand-mark"><Command size={18} strokeWidth={2.5} /></span>
          <span className="brand-name">query<span>insights</span></span>
        </a>
        <span className="brand-divider" />
        <div className="breadcrumb"><span>Proyectos</span><span className="breadcrumb-slash">/</span><strong>Resumen</strong></div>
      </div>
      <div className="topbar-actions">
        <Input
          className="global-search"
          prefix={<Search size={15} />}
          suffix={<kbd>⌘ K</kbd>}
          placeholder="Buscar..."
        />
        <Tooltip title="Ayuda">
          <Button className="icon-button" aria-label="Ayuda" icon={<CircleHelp size={17} />} />
        </Tooltip>
        <Tooltip title="Notificaciones">
          <Button className="icon-button notification-button" aria-label="Notificaciones" icon={<Bell size={17} />} />
        </Tooltip>
      </div>
    </header>
  )
}

export default DashboardTopbar
