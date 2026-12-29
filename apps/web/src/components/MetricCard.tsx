import type { ReactNode } from 'react'

interface MetricCardProps {
  label: string
  value: string
  unit?: string
  icon: ReactNode
  accent: 'purple' | 'blue' | 'orange' | 'green'
  detail: string
}

function MetricCard({
  label,
  value,
  unit,
  icon,
  accent,
  detail,
}: MetricCardProps) {
  return (
    <article className="metric-card">
      <div className="metric-topline">
        <span>{label}</span>
        <span className={`metric-icon ${accent}`}>{icon}</span>
      </div>
      <div className="metric-value">
        {value}{unit && <span className="metric-unit">{unit}</span>}
      </div>
      <div className="metric-foot">
        <span>{detail}</span>
      </div>
    </article>
  )
}

export default MetricCard
