import React, { useState } from 'react'
import { SQLEditor } from './components/SQLEditor'
import './styles.css'

interface OptimizeResult {
  raw_sql?: string
  optimized_sql: string
  index_suggestions: string[]
  changes_made: string[]
  estimated_improvement: string
  explain_before?: string
}

const MODES = [
  { id: 'nl'  as const, label: 'Natural Language → SQL' },
  { id: 'sql' as const, label: 'Optimize Existing SQL'  },
]

const DEFAULT_SCHEMA = [
  'CREATE TABLE users (',
  '  id         UUID PRIMARY KEY,',
  '  name       TEXT NOT NULL,',
  '  region     VARCHAR(50)',
  ');',
  '',
  'CREATE TABLE orders (',
  '  id         UUID PRIMARY KEY,',
  '  user_id    UUID REFERENCES users(id),',
  '  total      NUMERIC,',
  '  created_at TIMESTAMPTZ',
  ');',
].join('\n')

export default function App() {
  const [mode, setMode]         = useState<'nl' | 'sql'>('nl')
  const [nlQuery, setNlQuery]   = useState('')
  const [schema, setSchema]     = useState(DEFAULT_SCHEMA)
  const [sql, setSql]           = useState('')
  const [result, setResult]     = useState<OptimizeResult | null>(null)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')

  const run = async () => {
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const endpoint = mode === 'nl' ? '/api/nl-to-sql' : '/api/optimize'
      const body = mode === 'nl'
        ? { nl_query: nlQuery, schema_ddl: schema, run_explain: false }
        : { sql, run_explain: false }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.detail || 'Request failed')
      }
      const data: OptimizeResult = await res.json()
      setResult(data)
      if (data.optimized_sql) setSql(data.optimized_sql)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  const canRun = mode === 'nl' ? nlQuery.trim().length > 0 : sql.trim().length > 0

  return (
    <div className="app">
      {/* Wordmark */}
      <header>
        <div className="wordmark">
          <span className="wordmark__name">QueryMind</span>
          <span className="wordmark__version">v1.0</span>
        </div>
        <p className="tagline">AI-powered SQL query optimizer · GPT-4o + rule-based rewriter</p>
      </header>

      {/* Mode tabs */}
      <nav className="mode-tabs" role="tablist">
        {MODES.map(m => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
            className={`mode-tab${mode === m.id ? ' mode-tab--active' : ''}`}
          >
            {m.label}
          </button>
        ))}
      </nav>

      {/* Form */}
      <div className="form">
        {mode === 'nl' ? (
          <>
            <div className="field">
              <label className="field__label" htmlFor="nl-query">Natural language query</label>
              <textarea
                id="nl-query"
                className="nl-input"
                value={nlQuery}
                onChange={e => setNlQuery(e.target.value)}
                rows={3}
                placeholder="e.g. Top 10 users by order value in the last 30 days, grouped by region"
              />
            </div>
            <div className="field">
              <label className="field__label">Schema DDL</label>
              <SQLEditor value={schema} onChange={setSchema} height="148px" />
            </div>
          </>
        ) : (
          <div className="field">
            <label className="field__label">SQL query to optimize</label>
            <SQLEditor value={sql} onChange={setSql} height="200px" />
          </div>
        )}

        <button
          className="run-btn"
          onClick={run}
          disabled={loading || !canRun}
        >
          {loading && <span className="run-btn__spinner" />}
          {loading
            ? 'Running…'
            : mode === 'nl' ? 'Generate & Optimize →' : 'Optimize →'}
        </button>

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        {result && (
          <div className="results">
            {result.raw_sql && result.raw_sql !== result.optimized_sql && (
              <div className="result-block">
                <div className="result-header">
                  <span className="result-label">Generated SQL</span>
                </div>
                <SQLEditor value={result.raw_sql} onChange={() => {}} readOnly height="148px" />
              </div>
            )}

            <div className="result-block">
              <div className="result-header">
                <span className="result-label">Optimized SQL</span>
                {result.estimated_improvement && result.estimated_improvement !== 'N/A' && (
                  <span className="improvement-pill">{result.estimated_improvement} faster</span>
                )}
              </div>
              <SQLEditor value={result.optimized_sql} onChange={setSql} height="200px" />
            </div>

            {result.changes_made?.length > 0 && (
              <div className="changes-list">
                <p className="changes-list__title">Changes applied</p>
                <ul className="changes-list__items">
                  {result.changes_made.map((c, i) => (
                    <li key={i} className="changes-list__item">
                      <span className="changes-list__check">✓</span>
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.index_suggestions?.length > 0 && (
              <div className="index-block">
                <p className="index-block__title">Suggested indexes</p>
                <pre className="index-block__code">
                  {result.index_suggestions.join('\n')}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
