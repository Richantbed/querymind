import React, { useState } from 'react'
import { SQLEditor } from './components/SQLEditor'

interface OptimizeResult {
  raw_sql?: string
  optimized_sql: string
  index_suggestions: string[]
  changes_made: string[]
  estimated_improvement: string
  explain_before?: string
}

export default function App() {
  const [nlQuery, setNlQuery] = useState('')
  const [schemaDdl, setSchemaDdl] = useState(
    `CREATE TABLE users (id UUID PRIMARY KEY, name TEXT, region VARCHAR(50));\nCREATE TABLE orders (id UUID PRIMARY KEY, user_id UUID REFERENCES users(id), total NUMERIC, created_at TIMESTAMPTZ);`
  )
  const [sql, setSql] = useState('')
  const [result, setResult] = useState<OptimizeResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'nl' | 'sql'>('nl')

  const run = async () => {
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const endpoint = mode === 'nl' ? '/api/nl-to-sql' : '/api/optimize'
      const body = mode === 'nl'
        ? { nl_query: nlQuery, schema_ddl: schemaDdl, run_explain: false }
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

  return (
    <div className="min-h-screen bg-gray-950 p-6 max-w-5xl mx-auto">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold text-green-400 font-mono">QueryMind</h1>
        <p className="text-gray-500 text-sm mt-1">AI-powered SQL query optimizer</p>
      </header>

      {/* Mode tabs */}
      <div className="flex gap-2 mb-6">
        {(['nl', 'sql'] as const).map(m => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`px-4 py-1.5 rounded text-sm font-mono transition-colors ${
              mode === m
                ? 'bg-green-500/20 text-green-400 border border-green-500/40'
                : 'text-gray-500 border border-gray-800 hover:border-gray-700'
            }`}
          >
            {m === 'nl' ? 'Natural Language → SQL' : 'Optimize Existing SQL'}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {mode === 'nl' && (
          <>
            <div>
              <label className="block text-xs text-gray-500 font-mono mb-1">Natural language query</label>
              <textarea
                value={nlQuery}
                onChange={e => setNlQuery(e.target.value)}
                rows={3}
                placeholder="e.g. Show me the top 10 users by order value in the last 30 days, grouped by region"
                className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-green-500/60 resize-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 font-mono mb-1">Schema DDL</label>
              <SQLEditor value={schemaDdl} onChange={setSchemaDdl} height="120px" />
            </div>
          </>
        )}

        {mode === 'sql' && (
          <div>
            <label className="block text-xs text-gray-500 font-mono mb-1">SQL query to optimize</label>
            <SQLEditor value={sql} onChange={setSql} height="200px" />
          </div>
        )}

        <button
          onClick={run}
          disabled={loading || (mode === 'nl' ? !nlQuery.trim() : !sql.trim())}
          className="px-5 py-2 bg-green-500/20 border border-green-500/40 text-green-400 rounded-lg text-sm font-mono hover:bg-green-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? 'Running…' : mode === 'nl' ? 'Generate & Optimize →' : 'Optimize →'}
        </button>

        {error && (
          <div className="bg-red-950/50 border border-red-800 rounded-lg px-4 py-3 text-sm text-red-400 font-mono">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-4 pt-2">
            {result.raw_sql && result.raw_sql !== result.optimized_sql && (
              <div>
                <p className="text-xs text-gray-500 font-mono mb-1">Generated SQL (before optimization)</p>
                <SQLEditor value={result.raw_sql} onChange={() => {}} readOnly height="140px" />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-gray-500 font-mono">Optimized SQL</p>
                {result.estimated_improvement && result.estimated_improvement !== 'N/A' && (
                  <span className="text-xs font-mono text-green-400 bg-green-500/10 border border-green-500/25 px-2 py-0.5 rounded">
                    ~{result.estimated_improvement} faster
                  </span>
                )}
              </div>
              <SQLEditor value={result.optimized_sql} onChange={setSql} height="200px" />
            </div>

            {result.changes_made?.length > 0 && (
              <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
                <p className="text-xs text-gray-500 font-mono mb-2">Changes applied</p>
                <ul className="space-y-1">
                  {result.changes_made.map((c, i) => (
                    <li key={i} className="text-sm text-gray-300 flex gap-2">
                      <span className="text-green-500 flex-shrink-0">✓</span>{c}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.index_suggestions?.length > 0 && (
              <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
                <p className="text-xs text-gray-500 font-mono mb-2">Suggested indexes</p>
                <pre className="text-xs text-blue-300 font-mono whitespace-pre-wrap">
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
