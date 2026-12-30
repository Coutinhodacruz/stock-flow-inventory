import type { ReactNode } from 'react'

type PageHeadingProps = {
  title: string
  subtitle: string
  children?: ReactNode
}

export function PageHeading({ title, subtitle, children }: PageHeadingProps) {
  return (
    <div className="page-heading">
      <div>
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">{subtitle}</p>
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  )
}
