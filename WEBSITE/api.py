"""
T3.3 - API chấm điểm rủi ro cho chiến dịch gọi vốn (FastAPI)
Cần: fastapi, uvicorn, pandas, networkx, scikit-learn, joblib
Chạy:  python -m uvicorn api:app --reload
Mở trình duyệt:  http://127.0.0.1:8000/docs   (trang thử API có sẵn)

Đầu vào (cùng thư mục): fraud_engine.py, model.joblib,
                        transactions.csv, campaigns.csv, blacklist.csv
Các endpoint:
  GET  /health               kiểm tra API còn sống
  GET  /campaigns            danh sách chiến dịch (cho web)
  POST /predict              chấm điểm rủi ro 1 chiến dịch  -> định dạng RiskScore trong schema.json
  GET  /graph/{campaign_id}  nút/cạnh đồ thị của chiến dịch -> định dạng Graph trong schema.json
Mỗi phản hồi có header X-Process-Time-ms = thời gian xử lý (dùng cho phần đo độ trễ T5.2).
"""
import time
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

import fraud_engine as fe

HERE = Path(__file__).parent
state = {}


@asynccontextmanager
async def lifespan(app):
    # Chạy 1 lần lúc khởi động: nạp dữ liệu và mô hình vào bộ nhớ
    state["tx"] = fe.prepare_tx(pd.read_csv(HERE / "transactions.csv"))
    camps = pd.read_csv(HERE / "campaigns.csv")
    state["camps"] = {c["campaign_id"]: c for c in camps.to_dict("records")}
    state["blacklist"] = set(pd.read_csv(HERE / "blacklist.csv")["wallet"])
    state["bundle"] = joblib.load(HERE / "model.joblib")
    yield


app = FastAPI(title="Crowdfunding Fraud Detection API", version="1.0", lifespan=lifespan)


@app.middleware("http")
async def add_process_time(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Process-Time-ms"] = f"{(time.perf_counter() - start) * 1000:.1f}"
    return response


class PredictRequest(BaseModel):
    campaign_id: str = Field(..., examples=["C001"], description="Mã chiến dịch, ví dụ C012")


class RiskScoreOut(BaseModel):
    campaign_id: str
    risk_score: int
    risk_level: str
    suspicious_wallets: list[str]
    computed_at: str


def run_analysis(campaign_id: str):
    camp = state["camps"].get(campaign_id)
    if camp is None:
        raise HTTPException(status_code=404, detail=f"Không có chiến dịch {campaign_id}")
    tx = state["tx"]
    tx_one = tx[tx.campaign_id == campaign_id]
    return fe.analyze(camp, tx_one, state["blacklist"], state["bundle"])


@app.get("/health")
def health():
    return {"status": "ok", "campaigns": len(state["camps"]), "threshold": fe.FREEZE_THRESHOLD}


@app.get("/campaigns")
def list_campaigns():
    # Không trả scenario / is_fraud (schema.json: chỉ dùng để huấn luyện)
    return [{"campaign_id": c["campaign_id"], "creator_wallet": c["creator_wallet"],
             "goal_eth": float(c["goal_eth"])} for c in state["camps"].values()]


@app.post("/predict", response_model=RiskScoreOut)
def predict(req: PredictRequest):
    r = run_analysis(req.campaign_id)
    return {k: r[k] for k in ("campaign_id", "risk_score", "risk_level",
                              "suspicious_wallets", "computed_at")}


@app.get("/graph/{campaign_id}")
def graph(campaign_id: str):
    return run_analysis(campaign_id)["graph"]