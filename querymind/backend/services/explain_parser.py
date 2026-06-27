import re
from typing import Optional

def parse_explain_output(explain_text: str) -> dict:
    """Parse PostgreSQL EXPLAIN ANALYZE output into structured data."""
    result = {
        "total_cost": None,
        "actual_time_ms": None,
        "seq_scans": [],
        "index_scans": [],
        "nested_loops": 0,
        "hash_joins": 0,
        "rows_removed": 0,
        "planning_time_ms": None,
        "execution_time_ms": None,
    }

    cost_match = re.search(r'cost=[\d.]+\.\.([\d.]+)', explain_text)
    if cost_match:
        result["total_cost"] = float(cost_match.group(1))

    exec_match = re.search(r'Execution Time: ([\d.]+) ms', explain_text)
    if exec_match:
        result["execution_time_ms"] = float(exec_match.group(1))

    plan_match = re.search(r'Planning Time: ([\d.]+) ms', explain_text)
    if plan_match:
        result["planning_time_ms"] = float(plan_match.group(1))

    for m in re.finditer(r'Seq Scan on (\w+)', explain_text):
        result["seq_scans"].append(m.group(1))

    for m in re.finditer(r'Index Scan using (\w+) on (\w+)', explain_text):
        result["index_scans"].append({"index": m.group(1), "table": m.group(2)})

    result["nested_loops"] = len(re.findall(r'Nested Loop', explain_text))
    result["hash_joins"] = len(re.findall(r'Hash Join', explain_text))

    rows_match = re.search(r'Rows Removed by Filter: (\d+)', explain_text)
    if rows_match:
        result["rows_removed"] = int(rows_match.group(1))

    return result
