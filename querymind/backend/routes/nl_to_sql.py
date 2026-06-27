from fastapi import APIRouter

router = APIRouter()

# All route handlers (/api/nl-to-sql, /api/optimize, /api/explain) live in
# optimize.py and are registered via optimize_router in main.py.
# This file exists solely to satisfy: from routes.nl_to_sql import router as nl_router
# You can migrate handlers here later for cleaner route separation.
