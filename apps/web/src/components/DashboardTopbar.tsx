import { Command } from 'lucide-react'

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
    </header>
  )
}

export default DashboardTopbar
