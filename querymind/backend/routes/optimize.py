from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from services.openai_service import full_pipeline, optimize_query
from services.query_rewriter import rewrite_query
from services.explain_parser import parse_explain_output
from db import get_db_connection

router = APIRouter()


class NLQueryRequest(BaseModel):
    nl_query: str
    schema_ddl: str
    run_explain: bool = True


class OptimizeRequest(BaseModel):
    sql: str
    schema_ddl: Optional[str] = None
    run_explain: bool = True


@router.post("/nl-to-sql")
async def nl_to_sql(req: NLQueryRequest):
    """
    Translate natural language to optimized SQL.
    Full 3-step pipeline: schema analysis → SQL generation → optimization.
    """
    try:
        explain_output = None

        if req.run_explain:
            from services.openai_service import extract_schema_summary, natural_language_to_sql
            schema_summary = await extract_schema_summary(req.schema_ddl)
            raw_sql = await natural_language_to_sql(req.nl_query, schema_summary)
            explain_output = await _run_explain(raw_sql)

        result = await full_pipeline(req.nl_query, req.schema_ddl, explain_output)

        rewrite = rewrite_query(result["optimized_sql"])
        if rewrite.has_changes:
            result["optimized_sql"] = rewrite.rewritten_sql
            result["changes_made"] = result.get("changes_made", []) + rewrite.changes
            result["index_suggestions"] = list(set(
                result.get("index_suggestions", []) + rewrite.index_suggestions
            ))

        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/optimize")
async def optimize_existing(req: OptimizeRequest):
    """Optimize an existing SQL query."""
    try:
        explain_output = None
        if req.run_explain:
            explain_output = await _run_explain(req.sql)

        rewrite = rewrite_query(req.sql)
        llm_result = await optimize_query(req.sql, explain_output)

        return {
            "original_sql": req.sql,
            "optimized_sql": llm_result.get("optimized_sql", rewrite.rewritten_sql),
            "index_suggestions": list(set(
                llm_result.get("index_suggestions", []) + rewrite.index_suggestions
            )),
            "changes_made": llm_result.get("changes_made", []) + rewrite.changes,
            "explain_before": explain_output,
            "estimated_improvement": llm_result.get("estimated_improvement", "N/A"),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/explain")
async def run_explain_route(body: dict):
    """Run EXPLAIN ANALYZE on a SQL query and return parsed results."""
    sql = body.get("sql", "")
    if not sql:
        raise HTTPException(status_code=400, detail="SQL required")
    raw = await _run_explain(sql)
    parsed = parse_explain_output(raw)
    return {"raw": raw, "parsed": parsed}


async def _run_explain(sql: str) -> str:
    """
    Execute EXPLAIN ANALYZE safely.
    Uses a savepoint so any DML inside the query is rolled back
    while still capturing the execution plan.
    """
    async with get_db_connection() as conn:
        await conn.execute("BEGIN")
        await conn.execute("SAVEPOINT explain_sp")
        try:
            rows = await conn.fetch(
                f"EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) {sql}"
            )
            result = "\n".join(row[0] for row in rows)
        finally:
            await conn.execute("ROLLBACK TO SAVEPOINT explain_sp")
            await conn.execute("ROLLBACK")
        return result
