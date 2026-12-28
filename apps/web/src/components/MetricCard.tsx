import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'

interface MetricCardProps {
  label: string
  value: string
  unit?: string
  icon: ReactNode
  accent: 'purple' | 'blue' | 'orange' | 'green'
  change: string
  changeDirection: 'up' | 'down'
  changeTone: 'positive' | 'negative'
  chartClass: string
}

function MetricCard({
  label,
  value,
  unit,
  icon,
  accent,
  change,
  changeDirection,
  changeTone,
  chartClass,
}: MetricCardProps) {
  const TrendIcon = changeDirection === 'up' ? ArrowUpRight : ArrowDownRight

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
        <span className={`trend ${changeTone}`}><TrendIcon size={14} /> {change}</span>
        <span>vs. periodo anterior</span>
      </div>
      <div className={`mini-chart ${chartClass}`} aria-hidden="true">
        <i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i />
      </div>
    </article>
  )
}

export default MetricCard
