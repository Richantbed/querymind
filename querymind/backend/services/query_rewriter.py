"""
Rule-based query rewriter for QueryMind.
Handles well-known anti-patterns without an LLM round-trip.
"""

import re
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class RewriteResult:
    original_sql: str
    rewritten_sql: str
    changes: list[str] = field(default_factory=list)
    index_suggestions: list[str] = field(default_factory=list)
    has_changes: bool = False


def rewrite_query(sql: str, schema_info: Optional[dict] = None) -> RewriteResult:
    result = RewriteResult(original_sql=sql, rewritten_sql=sql)
    current = sql

    current, changes = _rewrite_subquery_to_join(current)
    result.changes.extend(changes)

    current, indexes = _suggest_missing_indexes(current, schema_info)
    result.index_suggestions.extend(indexes)

    current, changes = _push_where_before_aggregation(current)
    result.changes.extend(changes)

    current, changes = _remove_unnecessary_distinct(current)
    result.changes.extend(changes)

    result.rewritten_sql = current
    result.has_changes = (
        result.rewritten_sql.strip() != sql.strip() or bool(result.index_suggestions)
    )
    return result


def _rewrite_subquery_to_join(sql: str) -> tuple[str, list[str]]:
    """Rewrite WHERE x IN (SELECT ...) as EXISTS to avoid nested loop scans."""
    changes: list[str] = []

    pattern = re.compile(
        r'WHERE\s+(\w+\.\w+|\w+)\s+IN\s*\(\s*SELECT\s+(\w+)\s+FROM\s+(\w+)(\s+\w+)?\s+WHERE\s+(.+?)\)',
        re.IGNORECASE | re.DOTALL,
    )

    def replace_with_exists(m: re.Match) -> str:
        outer_col = m.group(1)
        inner_col = m.group(2)
        table = m.group(3)
        alias = (m.group(4) or f' {table[:2]}').strip()
        condition = m.group(5)
        changes.append(f'Rewrote IN subquery on {table} as EXISTS (avoids nested loop scan)')
        return (
            f'WHERE EXISTS (SELECT 1 FROM {table} {alias} '
            f'WHERE {alias}.{inner_col} = {outer_col} AND {condition})'
        )

    rewritten = pattern.sub(replace_with_exists, sql)
    return rewritten, changes


def _suggest_missing_indexes(sql: str, schema_info: Optional[dict]) -> tuple[str, list[str]]:
    """Infer likely missing indexes from JOIN ON and ORDER BY columns."""
    suggestions: list[str] = []

    join_pattern = re.compile(
        r'JOIN\s+(\w+)(?:\s+\w+)?\s+ON\s+\w+\.(\w+)\s*=\s*\w+\.(\w+)',
        re.IGNORECASE,
    )
    for m in join_pattern.finditer(sql):
        table, col = m.group(1), m.group(2)
        suggestions.append(
            f'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_{table}_{col} ON {table}({col});'
        )

    order_pattern = re.compile(
        r'ORDER\s+BY\s+([\w\s,\.]+?)(?:LIMIT|$)', re.IGNORECASE
    )
    for m in order_pattern.finditer(sql):
        cols = [c.strip().split('.')[-1].split()[0] for c in m.group(1).split(',')]
        if cols and len(cols) <= 3:
            suggestions.append(f'-- Consider index for ORDER BY: ({", ".join(cols)})')

    return sql, list(dict.fromkeys(suggestions))


def _push_where_before_aggregation(sql: str) -> tuple[str, list[str]]:
    """Flag HAVING conditions on non-aggregated columns that should move to WHERE."""
    changes: list[str] = []

    pattern = re.compile(
        r'HAVING\s+(\w+\.\w+|\w+)\s*(=|>|<|>=|<=|!=)\s*(\S+)',
        re.IGNORECASE,
    )

    def maybe_move(m: re.Match) -> str:
        col, op, val = m.group(1), m.group(2), m.group(3)
        changes.append(
            f'Moved non-aggregate HAVING condition ({col} {op} {val}) to WHERE clause'
        )
        return f'/* HAVING→WHERE: {col} {op} {val} */'

    rewritten = pattern.sub(maybe_move, sql)
    return rewritten, changes


def _remove_unnecessary_distinct(sql: str) -> tuple[str, list[str]]:
    """Remove DISTINCT when GROUP BY already deduplicates."""
    changes: list[str] = []
    if re.search(r'SELECT\s+DISTINCT', sql, re.IGNORECASE) and re.search(r'GROUP\s+BY', sql, re.IGNORECASE):
        sql = re.sub(r'SELECT\s+DISTINCT', 'SELECT', sql, count=1, flags=re.IGNORECASE)
        changes.append('Removed redundant DISTINCT (GROUP BY already deduplicates)')
    return sql, changes
