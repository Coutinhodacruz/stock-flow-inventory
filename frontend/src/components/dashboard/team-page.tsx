'use client'

import { useState } from 'react'
import { Activity, Building2, Ellipsis, Plus, Settings, Users } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { DataTable } from '@/components/shared/data-table'
import { Metric } from '@/components/shared/metric-card'
import { Field, Modal } from '@/components/shared/modal-drawer'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import { team } from '@/lib/demo-data'

export function TeamPage() {
  const [members, setMembers] = useState(team)
  const [inviting, setInviting] = useState(false)

  return (
    <>
      <PageHeading title="Team & roles" subtitle="Give each teammate the access they need to keep work moving.">
        <ActionButton primary icon={Plus} onClick={() => setInviting(true)}>
          Invite member
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric
          title="Team members"
          value={String(members.length).padStart(2, '0')}
          note="3 of 3 seats used"
          icon={Users}
        />
        <Metric
          title="Admins"
          value={String(members.filter((m) => m.role === 'Admin').length).padStart(2, '0')}
          note="Full workspace access"
          icon={Settings}
        />
        <Metric title="Pending invites" value="00" note="No invites outstanding" icon={Activity} />
        <Metric title="Plan limit" value="3 seats" note="Growth plan" icon={Building2} />
      </div>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Members</h2>
            <div className="panel-caption">People with access to this sample workspace</div>
          </div>
          <span className="ai-badge">Role-based access</span>
        </div>
        <DataTable headers={['MEMBER', 'ROLE', 'STATUS', '']}>
          {members.map((member) => (
            <tr key={member.email}>
              <td>
                <div className="product-cell">
                  <div className="user-avatar">{member.initials}</div>
                  <div>
                    <span className="product-name">{member.name}</span>
                    <span className="product-variant">{member.email}</span>
                  </div>
                </div>
              </td>
              <td>
                <select
                  className="filter-button"
                  value={member.role}
                  aria-label={`Role for ${member.name}`}
                  onChange={(event) =>
                    setMembers((list) =>
                      list.map((item) =>
                        item.email === member.email ? { ...item, role: event.target.value } : item,
                      ),
                    )
                  }
                >
                  <option>Admin</option>
                  <option>Manager</option>
                  <option>Viewer</option>
                </select>
              </td>
              <td>
                <Status value="Active" />
              </td>
              <td>
                <button className="close-button" aria-label={`More options for ${member.name}`}>
                  <Ellipsis />
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
        <div className="table-footer">
          <span>Admins manage billing and team · Managers manage inventory and orders · Viewers can only view</span>
        </div>
      </section>
      {inviting && (
        <Modal
          title="Invite a teammate"
          subtitle="They’ll receive an invitation to join this sample workspace."
          onClose={() => setInviting(false)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setInviting(false)
              window.dispatchEvent(
                new CustomEvent('stockflow-toast', { detail: 'Invitation sent to your teammate.' }),
              )
            }}
          >
            <div className="form-grid">
              <Field label="Email address" placeholder="name@company.com" type="email" />
              <label className="form-field full">
                <span className="form-label">Workspace role</span>
                <select className="form-input">
                  <option>Manager</option>
                  <option>Viewer</option>
                  <option>Admin</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setInviting(false)}>
                Cancel
              </button>
              <button className="btn btn-primary">Send invite</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
