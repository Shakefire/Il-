"use client"

import {
  Home,
  Calendar,
  CalendarCheck,
  Wallet,
  LayoutDashboard,
  Settings,
} from "lucide-react"
import type { HostDashboardTab } from "./types"

type TabDef = {
  id: HostDashboardTab
  label: string
  icon: typeof Home
  count?: number
}

type Props = {
  activeTab: HostDashboardTab
  onChange: (tab: HostDashboardTab) => void
  counts: {
    properties: number
    bookings: number
    alerts: number
  }
}

/**
 * Host primary nav — Home, Properties, Bookings, Calendar, Earnings.
 * Notifications live in the top bell; Settings stays available as a quiet end tab.
 */
const HostDashboardTabs = ({ activeTab, onChange, counts }: Props) => {
  const tabs: TabDef[] = [
    { id: "overview", label: "Home", icon: LayoutDashboard },
    {
      id: "properties",
      label: counts.properties > 0 ? `Properties (${counts.properties})` : "Properties",
      icon: Home,
    },
    {
      id: "bookings",
      label: counts.bookings > 0 ? `Bookings (${counts.bookings})` : "Bookings",
      icon: Calendar,
    },
    { id: "calendar", label: "Calendar", icon: CalendarCheck },
    { id: "financials", label: "Earnings", icon: Wallet },
    { id: "settings", label: "Settings", icon: Settings },
  ]

  return (
    <div
      className="flex border-b border-border gap-5 sm:gap-7 overflow-x-auto"
      role="tablist"
      aria-label="Host dashboard sections"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon
        const isActive = activeTab === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={0}
            aria-label={tab.label}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onChange(tab.id)
              }
            }}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer min-h-[44px] ${
              isActive
                ? "border-emerald text-emerald"
                : "border-transparent text-primary-secondary hover:text-primary"
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{tab.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export default HostDashboardTabs
