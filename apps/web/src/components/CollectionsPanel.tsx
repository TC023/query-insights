import { Button } from 'antd'
import { ArrowUpRight, Ellipsis } from 'lucide-react'

export interface CollectionUsage {
  name: string
  reads: string
  writes: string
  share: number
  color: string
}

interface CollectionsPanelProps {
  collections: CollectionUsage[]
}

function CollectionsPanel({ collections }: CollectionsPanelProps) {
  return (
    <article className="panel collections-panel">
      <div className="panel-heading">
        <div><h2>Colecciones principales</h2><p>Actividad por colección</p></div>
        <Button type="text" className="more-button" aria-label="Más opciones"><Ellipsis size={19} /></Button>
      </div>
      <div className="collections-total"><strong>386.6 mil</strong><span>operaciones</span></div>
      <div className="collection-list">
        {collections.map((collection) => (
          <div className="collection-row" key={collection.name}>
            <div className="collection-title">
              <span className="collection-color" style={{ backgroundColor: collection.color }} />
              <span className="collection-name">{collection.name}</span>
              <span className="collection-share">{collection.share}%</span>
            </div>
            <div className="collection-bar">
              <span style={{ width: `${collection.share}%`, backgroundColor: collection.color }} />
            </div>
            <div className="collection-numbers">
              <span><b>{collection.reads}</b> lecturas</span>
              <span><b>{collection.writes}</b> escrituras</span>
            </div>
          </div>
        ))}
      </div>
      <Button className="all-collections-button">Ver todas las colecciones <ArrowUpRight size={14} /></Button>
    </article>
  )
}

export default CollectionsPanel
