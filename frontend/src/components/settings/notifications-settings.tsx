'use client'

import { useState } from 'react'
import { Bell } from 'lucide-react'
import { SaveButton, SettingSwitch } from '@/components/settings/setting-controls'

export function NotificationsSettings() {
  const [preferences, setPreferences] = useState([true, true, false, true])
  const items = [
    ['Low-stock alerts', 'When a product reaches or falls below its reorder point.'],
    ['Order updates', 'When a sales or purchase order changes status.'],
    ['Daily inventory summary', 'A weekday summary of stock and order activity.'],
    ['Team activity', 'When a teammate makes changes in this workspace.'],
  ]

  return (
    <>
      <div className="panel-title">Notifications</div>
      <p className="page-subtitle settings-description">Choose which updates your workspace receives.</p>
      <div className="settings-channel">
        <Bell size={16} />
        <div>
          <strong>Email and in-app alerts</strong>
          <span>Manage the notifications sent to workspace members.</span>
        </div>
      </div>
      {items.map(([label, description], index) => (
        <SettingSwitch
          key={label}
          label={label}
          description={description}
          checked={preferences[index]}
          onChange={() =>
            setPreferences((current) => current.map((value, itemIndex) => (itemIndex === index ? !value : value)))
          }
        />
      ))}
      <SaveButton />
    </>
  )
}
