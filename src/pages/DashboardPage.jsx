import { useAuth } from '../context/useAuth'
import AdminDashboardView from './dashboard/AdminDashboardView'
import RMDashboardView from './dashboard/RMDashboardView'

function DashboardPage({
  customers,
  appointments,
  processes = [],
  followUps = [],
  onSaveVisit,
  onNotify,
  onNavigate,
  isAdmin,
}) {
  const { profile, role } = useAuth()
  const isUserAdmin = isAdmin ?? (role === 'admin')

  if (isUserAdmin) {
    return (
      <AdminDashboardView
        customers={customers}
        appointments={appointments}
        processes={processes}
        followUps={followUps}
        onNavigate={onNavigate}
        userProfile={profile}
      />
    )
  }

  return (
    <RMDashboardView
      customers={customers}
      appointments={appointments}
      processes={processes}
      followUps={followUps}
      onSaveVisit={onSaveVisit}
      onNotify={onNotify}
      onNavigate={onNavigate}
      userProfile={profile}
    />
  )
}

export default DashboardPage
