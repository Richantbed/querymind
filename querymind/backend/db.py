import os
import asyncpg
from contextlib import asynccontextmanager

_pool = None

async def get_pool():
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(
            dsn=os.environ["DATABASE_URL"],
            min_size=2,
            max_size=10,
        )
    return _pool

@asynccontextmanager
async def get_db_connection():
    pool = await get_pool()
    async with pool.acquire() as conn:
        yield conn
