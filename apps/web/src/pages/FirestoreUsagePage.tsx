import { useState } from 'react'
import { Button, ConfigProvider, Select } from 'antd'
import { Activity, Clock3, Database, Layers3, ShieldCheck } from 'lucide-react'
import ActivityChartPanel, { type ActivityDataPoint } from '../components/ActivityChartPanel'
import CollectionsPanel, { type CollectionUsage } from '../components/CollectionsPanel'
import DashboardTopbar from '../components/DashboardTopbar'
import MetricCard from '../components/MetricCard'
import ProjectListenBar from '../components/ProjectListenBar'
import RecentActivityPanel, { type RecentActivity } from '../components/RecentActivityPanel'
import '../App.css'

type UsageRange = '24h' | '7d' | '30d'

const chartData: Record<UsageRange, ActivityDataPoint[]> = {
  '24h': [
    { time: '00:00', reads: 180, writes: 70 },
    { time: '04:00', reads: 130, writes: 55 },
    { time: '08:00', reads: 310, writes: 110 },
    { time: '12:00', reads: 420, writes: 160 },
    { time: '16:00', reads: 360, writes: 140 },
    { time: '20:00', reads: 520, writes: 190 },
    { time: 'Ahora', reads: 460, writes: 170 },
  ],
  '7d': [
    { time: 'Lun', reads: 230, writes: 105 },
    { time: 'Mar', reads: 340, writes: 130 },
    { time: 'Mié', reads: 290, writes: 112 },
    { time: 'Jue', reads: 480, writes: 180 },
    { time: 'Vie', reads: 395, writes: 150 },
    { time: 'Sáb', reads: 570, writes: 205 },
    { time: 'Dom', reads: 430, writes: 168 },
  ],
  '30d': [
    { time: '17 nov', reads: 220, writes: 88 },
    { time: '22 nov', reads: 310, writes: 120 },
    { time: '27 nov', reads: 280, writes: 105 },
    { time: '02 dic', reads: 420, writes: 154 },
    { time: '07 dic', reads: 360, writes: 132 },
    { time: '12 dic', reads: 540, writes: 192 },
    { time: 'Hoy', reads: 460, writes: 170 },
  ],
}

const collections: CollectionUsage[] = [
  { name: 'users', reads: '184.2 mil', writes: '12.8 mil', share: 72, color: '#7658e8' },
  { name: 'orders', reads: '92.6 mil', writes: '8.4 mil', share: 54, color: '#3e9ee8' },
  { name: 'products', reads: '68.1 mil', writes: '2.1 mil', share: 39, color: '#33b89a' },
  { name: 'activity_logs', reads: '41.7 mil', writes: '19.3 mil', share: 26, color: '#f1a94e' },
]

const recentActivity: RecentActivity[] = [
  { collection: 'users', operation: 'Lectura', path: '/users/{userId}', time: 'hace 2 min', status: 'Correcta' },
  { collection: 'orders', operation: 'Escritura', path: '/orders/{orderId}', time: 'hace 8 min', status: 'Correcta' },
  { collection: 'products', operation: 'Lectura', path: '/products/{productId}', time: 'hace 13 min', status: 'Correcta' },
  { collection: 'activity_logs', operation: 'Lectura', path: '/activity_logs/{logId}', time: 'hace 21 min', status: 'Lenta' },
]

function FirestoreUsagePage() {
  const [range, setRange] = useState<UsageRange>('7d')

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
            <ProjectListenBar listenConnections={12} />

            <section className="page-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> MONITOREO DE BASE DE DATOS</div>
                <h1>Resumen de uso</h1>
                <p className="page-subtitle">Un vistazo a la actividad de tu proyecto en Firestore.</p>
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
                <Button className="export-button" icon={<Activity size={15} />}>Exportar</Button>
              </div>
            </section>

            <section className="metrics-grid" aria-label="Métricas principales">
              <MetricCard
                label="LECTURAS"
                value="1.28"
                unit="M"
                icon={<Database size={16} />}
                accent="purple"
                change="12.8%"
                changeDirection="up"
                changeTone="positive"
                chartClass="purple-chart"
              />
              <MetricCard
                label="ESCRITURAS"
                value="248.6"
                unit="K"
                icon={<Activity size={16} />}
                accent="blue"
                change="8.2%"
                changeDirection="up"
                changeTone="positive"
                chartClass="blue-chart"
              />
              <MetricCard
                label="ELIMINACIONES"
                value="18.4"
                unit="K"
                icon={<Layers3 size={16} />}
                accent="orange"
                change="2.4%"
                changeDirection="down"
                changeTone="negative"
                chartClass="orange-chart"
              />
              <MetricCard
                label="LATENCIA PROMEDIO"
                value="42"
                unit=" ms"
                icon={<Clock3 size={16} />}
                accent="green"
                change="6.1%"
                changeDirection="down"
                changeTone="positive"
                chartClass="green-chart"
              />
            </section>

            <section className="main-grid">
              <ActivityChartPanel data={chartData[range]} />
              <CollectionsPanel collections={collections} />
            </section>

            <RecentActivityPanel activity={recentActivity} />

            <footer className="dashboard-footer">
              <span><ShieldCheck size={14} /> Datos actualizados automáticamente</span>
              <span>Última sincronización: hace menos de 1 min <span className="footer-dot">·</span> <a href="#">Estado del sistema</a></span>
            </footer>
          </div>
        </main>
      </div>
    </ConfigProvider>
  )
}

export default FirestoreUsagePage
