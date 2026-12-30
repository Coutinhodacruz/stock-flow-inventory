export function Status({ value }: { value: string }) {
  const kind =
    value === 'In stock' || value === 'Fulfilled' || value === 'Active' || value === 'Stock in'
      ? ''
      : value === 'Low stock' || value === 'Confirmed' || value === 'Stock out' || value === 'Adjustment'
        ? 'warning'
        : 'neutral'

  return <span className={`status-pill ${kind}`}>{value}</span>
}
