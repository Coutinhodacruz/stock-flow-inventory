'use client'

import { useState } from 'react'
import { ArrowUpRight, Sparkles, Upload, X } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { PageHeading } from '@/components/shared/page-heading'

const suggestions = [
  'Which SKUs will run out in the next 14 days?',
  'Compare supplier costs for my top products',
  'What were my best-selling products this month?',
  'Draft a restock order for low-stock items',
]

export function AICopilotPage({ onClose }: { onClose: () => void }) {
  const [prompt, setPrompt] = useState('')
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([])
  const [documentName, setDocumentName] = useState('')

  const ask = (question: string) => {
    if (!question.trim()) return
    const lower = question.toLowerCase()
    let answer =
      'Based on your sample workspace data, I’ve reviewed your current inventory and recent order activity. Your total inventory value is ₦8,492,500 across 186 active products, with 4 items currently at or below their reorder thresholds.'
    if (lower.includes('run out') || lower.includes('stock') || lower.includes('restock')) {
      answer =
        'I found 4 products at or below their reorder points: Linen wrap dress (8 on hand, min. 12), Leather card holder (5, min. 10), Cloud-knit cardigan (0, min. 6), and Ribbed cotton tee (6, min. 15). Based on recent sales velocity, I’d prioritize the wrap dress and cotton tee this week. These are demo insights from seeded data.'
    } else if (lower.includes('supplier') || lower.includes('cost')) {
      answer =
        'Supplier cost comparison from your sample catalog: Aso Textiles supplies 18 products (including the Linen wrap dress at ₦18,000/unit); Lagos Leather Co. supplies 12 products (Everyday tote at ₦4,500/unit); Clay House Studio supplies 9 products. Aso Textiles currently has the largest open PO at ₦285,000.'
    } else if (lower.includes('best') || lower.includes('selling')) {
      answer =
        'Your top sellers this month are Linen wrap dress (₦714,000 revenue, 17 units), Everyday tote bag (₦512,500, 41 units), Weekend duffel (₦390,000, 10 units), and Ceramic pour-over set (₦277,500, 15 units). The wrap dress has the highest value but is already below its reorder threshold.'
    }
    setMessages((items) => [...items, { role: 'user', text: question }, { role: 'assistant', text: answer }])
    setPrompt('')
  }

  return (
    <>
      <PageHeading title="AI Co-Pilot" subtitle="Ask questions about your inventory, orders, and supplier documents.">
        <span className="ai-badge">
          <Sparkles size={11} style={{ verticalAlign: 'middle' }} /> Demo assistant · Sample data
        </span>
        <ActionButton icon={X} onClick={onClose}>
          Close
        </ActionButton>
      </PageHeading>
      <div className="panel ai-panel">
        {messages.length === 0 ? (
          <>
            <div className="ai-intro">
              <div className="ai-mark">
                <Sparkles />
              </div>
              <h2>Your inventory, in plain English.</h2>
              <p>
                Ask about stock levels, supplier costs, or sales trends. I’ll use the sample workspace data to find an
                answer.
              </p>
            </div>
            <div className="prompt-grid">
              {suggestions.map((suggestion) => (
                <button className="prompt-card" key={suggestion} onClick={() => ask(suggestion)}>
                  <Sparkles size={12} style={{ marginRight: 6, color: '#55745d', verticalAlign: 'middle' }} />
                  {suggestion}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="chat-messages">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`chat-message ${message.role}`}>
                {message.role === 'assistant' && <strong>StockFlow AI · </strong>}
                {message.text}
              </div>
            ))}
          </div>
        )}
        <form
          className="chat-input-wrap"
          onSubmit={(event) => {
            event.preventDefault()
            ask(prompt)
          }}
        >
          <div className="chat-input">
            <textarea
              aria-label="Ask StockFlow AI"
              placeholder="Ask anything about your inventory..."
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault()
                  ask(prompt)
                }
              }}
            />
            <button className="btn btn-primary" type="submit" aria-label="Send message">
              <ArrowUpRight />
            </button>
          </div>
          <div
            className="chat-hint"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
          >
            <span>
              {documentName
                ? `Attached: ${documentName} · Demo upload only`
                : 'AI responses use sample data; live model and document indexing are not connected.'}
            </span>
            <label className="filter-button" style={{ height: 25, cursor: 'pointer' }}>
              <Upload /> Add PDF
              <input
                type="file"
                accept="application/pdf,.pdf"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) setDocumentName(file.name)
                }}
              />
            </label>
          </div>
        </form>
      </div>
    </>
  )
}
