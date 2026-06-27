import React, { useRef } from 'react'
import Editor, { OnMount } from '@monaco-editor/react'
import type * as MonacoType from 'monaco-editor'

interface Props {
  value: string
  onChange: (val: string) => void
  readOnly?: boolean
  height?: string
}

const SQL_KEYWORDS = [
  'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL',
  'ON', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET', 'WITH', 'AS',
  'DISTINCT', 'UNION', 'INTERSECT', 'EXCEPT', 'INSERT INTO', 'UPDATE', 'DELETE',
  'CREATE', 'INDEX', 'TABLE', 'EXPLAIN', 'ANALYZE', 'COUNT', 'SUM', 'AVG', 'MAX',
  'MIN', 'COALESCE', 'NULLIF', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
]

export const SQLEditor: React.FC<Props> = ({
  value,
  onChange,
  readOnly = false,
  height = '200px',
}) => {
  const monacoRef = useRef<typeof MonacoType | null>(null)
  const editorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null)

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco

    monaco.languages.registerCompletionItemProvider('sql', {
      provideCompletionItems: (model, position) => {
        const word = model.getWordUntilPosition(position)
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        }
        return {
          suggestions: SQL_KEYWORDS.map(kw => ({
            label: kw,
            kind: monaco.languages.CompletionItemKind.Keyword,
            insertText: kw,
            range,
          })),
        }
      },
    })

    editor.onDidChangeModelContent(() => {
      const sql = editor.getValue()
      const model = editor.getModel()
      if (!model) return

      const warnings: MonacoType.editor.IMarkerData[] = []

      if (/SELECT\s+\*/i.test(sql)) {
        warnings.push({
          severity: monaco.MarkerSeverity.Warning,
          message: 'Avoid SELECT * — use explicit column names',
          startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: sql.indexOf('*') + 2,
        })
      }

      const opens = (sql.match(/\(/g) || []).length
      const closes = (sql.match(/\)/g) || []).length
      if (opens !== closes) {
        warnings.push({
          severity: monaco.MarkerSeverity.Error,
          message: `Unbalanced parentheses (${opens} open, ${closes} close)`,
          startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2,
        })
      }

      monaco.editor.setModelMarkers(model, 'querymind', warnings)
    })
  }

  return (
    <div className="rounded-lg overflow-hidden border border-gray-700">
      <div className="flex items-center px-3 py-1.5 bg-gray-900 border-b border-gray-700">
        <span className="text-xs font-mono text-gray-500">SQL</span>
        {readOnly && (
          <span className="ml-2 text-xs text-gray-600 font-mono">read-only</span>
        )}
      </div>
      <Editor
        height={height}
        language="sql"
        value={value}
        onChange={val => !readOnly && onChange(val ?? '')}
        onMount={handleMount}
        options={{
          readOnly,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'Fira Code', 'JetBrains Mono', 'Consolas', monospace",
          fontLigatures: true,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          tabSize: 2,
          renderLineHighlight: 'line',
          smoothScrolling: true,
          padding: { top: 8, bottom: 8 },
        }}
        theme="vs-dark"
      />
    </div>
  )
}
