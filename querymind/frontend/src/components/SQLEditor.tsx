import React, { useRef, useState } from 'react'
import Editor, { OnMount } from '@monaco-editor/react'
import type * as MonacoType from 'monaco-editor'

interface Props {
  value: string
  onChange: (val: string) => void
  readOnly?: boolean
  height?: string
}

const SQL_KEYWORDS = [
  'SELECT','FROM','WHERE','JOIN','LEFT','RIGHT','INNER','OUTER','FULL',
  'ON','GROUP BY','ORDER BY','HAVING','LIMIT','OFFSET','WITH','AS',
  'DISTINCT','UNION','INSERT INTO','UPDATE','DELETE','CREATE','INDEX',
  'TABLE','EXPLAIN','ANALYZE','COUNT','SUM','AVG','MAX','MIN',
  'COALESCE','NULLIF','CASE','WHEN','THEN','ELSE','END','NOT','AND','OR',
  'IN','EXISTS','BETWEEN','LIKE','IS NULL','IS NOT NULL',
]

export const SQLEditor: React.FC<Props> = ({ value, onChange, readOnly = false, height = '200px' }) => {
  const monacoRef = useRef<typeof MonacoType | null>(null)
  const editorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null)
  const [warningCount, setWarningCount] = useState(0)

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco

    // Keyword autocomplete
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

    // Live validation
    editor.onDidChangeModelContent(() => {
      const sql = editor.getValue()
      const model = editor.getModel()
      if (!model) return

      const markers: MonacoType.editor.IMarkerData[] = []

      if (/SELECT\s+\*/i.test(sql)) {
        markers.push({
          severity: monaco.MarkerSeverity.Warning,
          message: 'Avoid SELECT * — use explicit column names for better performance',
          startLineNumber: 1, startColumn: 1,
          endLineNumber: 1, endColumn: sql.indexOf('*') + 2,
        })
      }

      const opens  = (sql.match(/\(/g) || []).length
      const closes = (sql.match(/\)/g) || []).length
      if (opens !== closes) {
        markers.push({
          severity: monaco.MarkerSeverity.Error,
          message: `Unbalanced parentheses (${opens} open, ${closes} close)`,
          startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2,
        })
      }

      monaco.editor.setModelMarkers(model, 'querymind', markers)
      setWarningCount(markers.length)
    })
  }

  return (
    <div className={`editor-panel${readOnly ? ' editor-panel--readonly' : ''}`}>
      <div className="editor-panel__bar">
        <span className="editor-panel__lang">SQL</span>
        {readOnly
          ? <span className="editor-panel__badge">read-only</span>
          : warningCount > 0
            ? <span className="editor-panel__warnings">{warningCount} warning{warningCount > 1 ? 's' : ''}</span>
            : null
        }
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
          fontSize: 12.5,
          fontFamily: "'JetBrains Mono', 'Fira Code', 'Consolas', monospace",
          fontLigatures: true,
          lineNumbers: 'on',
          lineNumbersMinChars: 3,
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          tabSize: 2,
          renderLineHighlight: readOnly ? 'none' : 'line',
          smoothScrolling: true,
          padding: { top: 10, bottom: 10 },
          overviewRulerLanes: 0,
          hideCursorInOverviewRuler: true,
          scrollbar: {
            vertical: 'hidden',
            horizontal: 'auto',
            alwaysConsumeMouseWheel: false,
          },
          contextmenu: false,
        }}
        theme="vs-dark"
      />
    </div>
  )
}
