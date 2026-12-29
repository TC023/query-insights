import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts'

export interface ActivityDataPoint {
  time: string
  reads: number
  listens: number
  writes: number
  deletes: number
}

interface ActivityChartPanelProps {
  data: ActivityDataPoint[]
  totalOperations: number
}

function ActivityChartPanel({ data, totalOperations }: ActivityChartPanelProps) {
  return (
    <article className="panel activity-panel">
      <div className="panel-heading">
        <div>
          <h2>Actividad de la base de datos</h2>
          <p>Operaciones procesadas durante el periodo seleccionado</p>
        </div>
        <div className="chart-legend">
          <span><i className="legend-dot reads-dot" /> Lecturas</span>
          <span><i className="legend-dot listens-dot" /> Listen</span>
          <span><i className="legend-dot writes-dot" /> Escrituras</span>
          <span><i className="legend-dot deletes-dot" /> Eliminaciones</span>
        </div>
      </div>
      <div className="chart-summary">
        <strong>{new Intl.NumberFormat('es-MX').format(totalOperations)}</strong>
        <span>operaciones totales</span>
      </div>
      <div className="activity-chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="readsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#795de7" stopOpacity={0.19} />
                <stop offset="95%" stopColor="#795de7" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="writesFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#45a7e8" stopOpacity={0.16} />
                <stop offset="95%" stopColor="#45a7e8" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="deletesFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ed9b42" stopOpacity={0.16} />
                <stop offset="95%" stopColor="#ed9b42" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#eeedf3" strokeDasharray="3 5" />
            <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: '#9998a9', fontSize: 11 }} dy={10} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9998a9', fontSize: 11 }} tickFormatter={(value: number) => `${value}`} />
            <ChartTooltip
              contentStyle={{ border: '1px solid #eeedf3', borderRadius: 10, boxShadow: '0 8px 24px #29204412', fontSize: 12 }}
              labelStyle={{ color: '#77758a', marginBottom: 5 }}
            />
            <Area type="monotone" dataKey="reads" name="Lecturas" stroke="#795de7" strokeWidth={2.5} fill="url(#readsFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="listens" name="Listen" stroke="#159a83" strokeWidth={2} fill="none" />
            <Area type="monotone" dataKey="writes" name="Escrituras" stroke="#45a7e8" strokeWidth={2} fill="url(#writesFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="deletes" name="Eliminaciones" stroke="#ed9b42" strokeWidth={2} fill="url(#deletesFill)" activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </article>
  )
}

export default ActivityChartPanel
