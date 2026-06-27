from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routes.nl_to_sql import router as nl_router
from routes.optimize import router as optimize_router
from dotenv import load_dotenv
load_dotenv()

app = FastAPI(title="QueryMind API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(nl_router, prefix="/api")
app.include_router(optimize_router, prefix="/api")

@app.get("/health")
async def health():
    return {"status": "ok"}
