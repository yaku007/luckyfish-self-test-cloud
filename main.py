import asyncio
import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

app = FastAPI(title="Luckyfish Safe Self-Test API", version="1.0.0")

origins = [x.strip() for x in os.getenv("ALLOWED_ORIGINS", "*").split(",") if x.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if "*" in origins else origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# Fixed, public SHA-256 test vectors only. No wallet databases, key search,
# private-key generation, or funded-address matching.
TEST_VECTORS = [
    ("SHA-256 known vector: abc", b"abc",
     "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
    ("SHA-256 known vector: empty input", b"",
     "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"),
]

class RunState:
    def __init__(self):
        self.running = False
        self.started_at: Optional[str] = None
        self.finished_at: Optional[str] = None
        self.tests_passed = 0
        self.tests_failed = 0
        self.task: Optional[asyncio.Task] = None
        self.subscribers: set[asyncio.Queue] = set()
        self.lock = asyncio.Lock()

state = RunState()

async def emit(message: str):
    event = {"time": datetime.now(timezone.utc).isoformat(), "message": message}
    for queue in list(state.subscribers):
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            pass

async def test_worker():
    await emit("Safe self-test started.")
    await emit("Mode: fixed SHA-256 test vectors only; no wallet scanning.")
    try:
        cycle = 0
        while state.running:
            cycle += 1
            for label, payload, expected in TEST_VECTORS:
                if not state.running:
                    break
                actual = hashlib.sha256(payload).hexdigest()
                passed = actual == expected
                if passed:
                    state.tests_passed += 1
                    await emit(f"PASS — {label}")
                else:
                    state.tests_failed += 1
                    await emit(f"FAIL — {label}")
                await asyncio.sleep(0.8)
            if cycle % 5 == 0 and state.running:
                await emit(f"Heartbeat — {cycle} test cycles completed.")
    except asyncio.CancelledError:
        await emit("Test worker cancelled.")
        raise
    finally:
        state.running = False
        state.finished_at = datetime.now(timezone.utc).isoformat()
        await emit("Safe self-test stopped.")

@app.get("/health")
async def health():
    return {"ok": True, "service": "luckyfish-safe-self-test", "mode": "safe-test-vectors"}

@app.get("/api/test/status")
async def status():
    return {
        "running": state.running,
        "started_at": state.started_at,
        "finished_at": state.finished_at,
        "tests_passed": state.tests_passed,
        "tests_failed": state.tests_failed,
    }

@app.post("/api/test/start")
async def start():
    async with state.lock:
        if state.running:
            return {"ok": True, "running": True, "message": "Test is already running."}
        state.running = True
        state.started_at = datetime.now(timezone.utc).isoformat()
        state.finished_at = None
        state.tests_passed = 0
        state.tests_failed = 0
        state.task = asyncio.create_task(test_worker())
    return {"ok": True, "running": True, "message": "Safe self-test started."}

@app.post("/api/test/stop")
async def stop():
    async with state.lock:
        if not state.running:
            return {"ok": True, "running": False, "message": "No test is running."}
        state.running = False
        task = state.task
    if task:
        try:
            await asyncio.wait_for(task, timeout=5)
        except asyncio.TimeoutError:
            task.cancel()
    return {"ok": True, "running": False, "message": "Stop requested."}

@app.get("/api/test/stream")
async def stream():
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    state.subscribers.add(queue)

    async def event_stream():
        try:
            yield "data: " + json.dumps({"message": "Connected to safe self-test stream."}) + "\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=20)
                    yield "data: " + json.dumps(event) + "\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            state.subscribers.discard(queue)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
