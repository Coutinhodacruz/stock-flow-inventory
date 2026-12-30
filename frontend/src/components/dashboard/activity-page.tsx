import { Filter, Zap } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import type { ActivityItem } from '@/components/dashboard/types'

export function ActivityPage({ activities }: { activities: ActivityItem[] }) {
  return (
    <>
      <PageHeading title="Activity" subtitle="See what changed, when it happened, and who made the update.">
        <ActionButton icon={Filter}>Filter activity</ActionButton>
      </PageHeading>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Today and earlier</h2>
            <div className="panel-caption">Recent actions by your team</div>
          </div>
          <span className="ai-badge">Live feed</span>
        </div>
        <div className="activity-feed" style={{ padding: '0 18px 10px' }}>
          {activities.map((item, index) => {
            const Icon = item.icon
            return (
              <div className="activity-item" key={`${item.title}-${index}`}>
                <div className="activity-dot">
                  <Icon />
                </div>
                <div className="activity-text">
                  <strong>{item.title}</strong>
                  <div>{item.detail}</div>
                </div>
                <span className="activity-time">{item.time}</span>
              </div>
            )
          })}
        </div>
      </section>
      <section className="panel section-spacer">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Webhook events</h2>
            <div className="panel-caption">Demo endpoint activity · ready to connect to your POS</div>
          </div>
          <ActionButton icon={Zap}>Configure endpoint</ActionButton>
        </div>
        <div className="table-toolbar">
          <span className="mono">POST /api/v1/events/inventory</span>
          <Status value="Active" />
        </div>
        <div className="activity-feed" style={{ padding: '0 18px 10px' }}>
          <div className="activity-item">
            <div className="activity-dot">
              <Zap />
            </div>
            <div className="activity-text">
              <strong>pos.sale.completed</strong>
              <div>Payload accepted · 2 SKUs updated</div>
            </div>
            <span className="activity-time">Today, 8:42 AM</span>
          </div>
          <div className="activity-item">
            <div className="activity-dot">
              <Zap />
            </div>
            <div className="activity-text">
              <strong>inventory.count.adjusted</strong>
              <div>Payload accepted · 1 SKU updated</div>
            </div>
            <span className="activity-time">Yesterday, 6:15 PM</span>
          </div>
        </div>
      </section>
    </>
  )
}
