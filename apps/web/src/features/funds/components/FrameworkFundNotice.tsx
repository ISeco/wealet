import { LockIcon } from '../../../components/ui/icons'

/** Reemplaza Archivar/Eliminar en un fondo activo del framework de salud financiera. */
export function FrameworkFundNotice() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
      <span style={{ display: 'flex', flexShrink: 0 }}>
        <LockIcon size={13} />
      </span>
      <span>Este fondo pertenece a tu framework de salud financiera. Para quitarlo, cambia de framework en Salud financiera.</span>
    </div>
  )
}
