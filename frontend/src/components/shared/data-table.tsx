import type { ReactNode } from 'react'

type DataTableProps = {
  children: ReactNode
  headers: string[]
}

export function DataTable({ children, headers }: DataTableProps) {
  return (
    <div className="data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header}>{header}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}
