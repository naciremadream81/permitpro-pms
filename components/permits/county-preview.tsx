'use client'

import { useEffect, useState } from 'react'

type Item = { id: string; documentName: string; isRequired: boolean; helpText: string | null }

export function CountyPreview({ county, permitType }: { county: string; permitType: string }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams({ county, permitType })
    fetch(`/api/permits/checklist-preview?${query}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const { data } = await response.json()
        if (!controller.signal.aborted) setItems(data)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [county, permitType])

  return (
    <section className="col-span-full rounded-md border border-gray-200 p-4 text-sm">
      <h3 className="font-semibold">{county} County · {permitType === 'MobileHome' ? 'Mobile home' : permitType} checklist</h3>
      <p role="status" className="mt-1">
        {failed ? 'Checklist preview unavailable. Check the county settings.'
          : !items ? 'Loading checklist…'
          : !items.length ? 'No active requirements for this permit type.'
          : `${items.filter(item => item.isRequired).length} required of ${items.length} items. The checklist will be added when you create the permit.`}
      </p>
      {!!items?.length && (
        <details className="mt-2">
          <summary className="cursor-pointer font-medium">View checklist</summary>
          <ul className="mt-2 space-y-2">
            {items.map(item => (
              <li key={item.id}>
                {item.documentName} · {item.isRequired ? 'Required' : 'Optional'}
                {item.helpText && <p className="text-gray-600">{item.helpText}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
