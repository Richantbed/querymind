"""
OpenAI service for QueryMind.
3-step prompt chain:
  1. Schema extraction  — compact JSON summary of tables/columns/indexes
  2. NL → SQL           — schema-aware query generation
  3. Optimization pass  — rewrite for performance given EXPLAIN output
"""

import os
import json
from typing import Optional
from openai import AsyncOpenAI

client = AsyncOpenAI(api_key=os.environ["OPENAI_API_KEY"])

SYSTEM_SCHEMA_ANALYST = """You are a PostgreSQL expert. Given a database schema DDL, return a
concise JSON summary of tables, columns (name + type), foreign keys, and existing indexes.
Return ONLY valid JSON — no markdown, no explanation."""

SYSTEM_SQL_GENERATOR = """You are a PostgreSQL expert. Given a schema summary and a natural
language request, write a syntactically correct, efficient SQL query.
Rules:
- Use explicit column names, never SELECT *
- Use table aliases
- Add inline comments for non-obvious logic
Return ONLY the SQL query — no explanation, no markdown fences."""

SYSTEM_SQL_OPTIMIZER = """You are a PostgreSQL query optimization expert. Given a SQL query and
optionally its EXPLAIN ANALYZE output, rewrite the query for maximum performance.
Focus on:
1. Missing composite indexes (output as CREATE INDEX CONCURRENTLY statements)
2. Rewriting IN subqueries as EXISTS or JOINs
3. Pushing WHERE conditions before GROUP BY / aggregation
4. Eliminating sequential scans on large tables

Respond with ONLY a JSON object — no markdown:
{
  "optimized_sql": "...",
  "index_suggestions": ["CREATE INDEX ...", ...],
  "changes_made": ["description of each change"],
  "estimated_improvement": "X%"
}"""


async def extract_schema_summary(schema_ddl: str) -> str:
    response = await client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": SYSTEM_SCHEMA_ANALYST},
            {"role": "user", "content": f"Schema DDL:\n{schema_ddl}"},
        ],
        temperature=0,
        max_tokens=800,
    )
    return response.choices[0].message.content


async def natural_language_to_sql(nl_query: str, schema_summary: str) -> str:
    response = await client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": SYSTEM_SQL_GENERATOR},
            {"role": "user", "content": f"Schema:\n{schema_summary}\n\nRequest: {nl_query}"},
        ],
        temperature=0,
        max_tokens=600,
    )
    return response.choices[0].message.content.strip()


async def optimize_query(sql: str, explain_output: Optional[str] = None) -> dict:
    user_content = f"SQL Query:\n{sql}"
    if explain_output:
        user_content += f"\n\nEXPLAIN ANALYZE output:\n{explain_output}"

    response = await client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": SYSTEM_SQL_OPTIMIZER},
            {"role": "user", "content": user_content},
        ],
        temperature=0,
        max_tokens=1000,
        response_format={"type": "json_object"},
    )
    return json.loads(response.choices[0].message.content)


async def full_pipeline(nl_query: str, schema_ddl: str, explain_output: Optional[str] = None) -> dict:
    """Run the full 3-step chain and merge results."""
    schema_summary = await extract_schema_summary(schema_ddl)
    raw_sql = await natural_language_to_sql(nl_query, schema_summary)
    optimization = await optimize_query(raw_sql, explain_output)
    return {
        "raw_sql": raw_sql,
        "schema_summary": schema_summary,
        **optimization,
    }
