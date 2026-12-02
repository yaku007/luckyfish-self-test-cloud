const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (url.pathname === "/health") {
      return json({ ok: true, service: "luckyfish-safe-self-test", mode: "safe-test-vectors" });
    }
    // Database connectivity check is deliberately restricted to one published
    // public test-vector address. It never accepts caller-supplied addresses.
    if (url.pathname === "/api/test/database-check" && request.method === "POST") {
      if (!env.ADDRESS_CHECK_API_URL) {
        return json({ ok: false, connected: false, error: "ADDRESS_CHECK_API_URL is not configured." }, 503);
      }
      try {
        const response = await fetch(env.ADDRESS_CHECK_API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ addresses: ["1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH"] }),
        });
        if (!response.ok) {
          return json({ ok: false, connected: false, error: "Database API returned HTTP " + response.status }, 502);
        }
        const result = await response.json();
        if (!Array.isArray(result.matched)) {
          return json({ ok: false, connected: false, error: "Unexpected database API response." }, 502);
        }
        return json({
          ok: true,
          connected: true,
          test_vector: "public-scalar-1",
          fixture_found: result.matched.includes("1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH"),
          checked_count: 1,
        });
      } catch {
        return json({ ok: false, connected: false, error: "Could not reach the database API." }, 502);
      }
    }

    if (!url.pathname.startsWith("/api/test/")) return json({ error: "Not found" }, 404);
    const id = env.TEST_STATE.idFromName("luckyfish-safe-self-test");
    return env.TEST_STATE.get(id).fetch(request);
  },
};

const VECTORS = [
  {
    label: "SHA-256 known vector: abc",
    input: "abc",
    expected: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  },
  {
    label: "SHA-256 known vector: empty input",
    input: "",
    expected: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  },
];

export class TestState {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async readState() {
    return (await this.ctx.storage.get("state")) || {
      running: false,
      started_at: null,
      finished_at: null,
      tests_passed: 0,
      tests_failed: 0,
      cycle: 0,
      logs: [],
      next_log_id: 1,
    };
  }

  async addLog(state, message) {
    state.logs.push({
      id: state.next_log_id++,
      time: new Date().toISOString(),
      message,
    });
    if (state.logs.length > 200) state.logs = state.logs.slice(-200);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/test/status" && request.method === "GET") {
      const state = await this.readState();
      const { logs, next_log_id, ...publicState } = state;
      return json(publicState);
    }

    if (url.pathname === "/api/test/start" && request.method === "POST") {
      const state = await this.readState();
      if (!state.running) {
        state.running = true;
        state.started_at = new Date().toISOString();
        state.finished_at = null;
        state.tests_passed = 0;
        state.tests_failed = 0;
        state.cycle = 0;
        state.logs = [];
        state.next_log_id = 1;
        await this.addLog(state, "Safe self-test started.");
        await this.addLog(state, "Mode: fixed public SHA-256 test vectors only; no wallet scanning or private-key search.");
        await this.ctx.storage.put("state", state);
        await this.ctx.storage.setAlarm(Date.now() + 5000);
      }
      return json({ ok: true, running: true, message: "Safe self-test started." });
    }

    if (url.pathname === "/api/test/stop" && request.method === "POST") {
      const state = await this.readState();
      state.running = false;
      state.finished_at = new Date().toISOString();
      await this.addLog(state, "Safe self-test stopped by request.");
      await this.ctx.storage.put("state", state);
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false, message: "Stop requested." });
    }

    if (url.pathname === "/api/test/stream" && request.method === "GET") {
      let lastId = Number(request.headers.get("Last-Event-ID") || url.searchParams.get("after") || 0);
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start: (controller) => {
          let closed = false;
          const send = (value) => {
            if (!closed) controller.enqueue(encoder.encode(value));
          };
          const run = async () => {
            const started = Date.now();
            send(": connected\\n\\n");
            while (!closed && Date.now() - started < 45000) {
              const state = await this.readState();
              for (const entry of state.logs) {
                if (entry.id > lastId) {
                  send("id: " + entry.id + "\\ndata: " + JSON.stringify(entry) + "\\n\\n");
                  lastId = entry.id;
                }
              }
              send(": keep-alive\\n\\n");
              await new Promise((resolve) => setTimeout(resolve, 3000));
            }
            if (!closed) {
              closed = true;
              controller.close();
            }
          };
          run().catch(() => {
            if (!closed) {
              closed = true;
              controller.close();
            }
          });
        },
        cancel: () => {},
      });
      return new Response(stream, {
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          "X-Accel-Buffering": "no",
        },
      });
    }

    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    const state = await this.readState();
    if (!state.running) return;

    const vector = VECTORS[state.cycle % VECTORS.length];
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(vector.input));
    const actual = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (actual === vector.expected) {
      state.tests_passed += 1;
      await this.addLog(state, "PASS — " + vector.label);
    } else {
      state.tests_failed += 1;
      await this.addLog(state, "FAIL — " + vector.label);
    }

    state.cycle += 1;
    if (state.cycle % 10 === 0) {
      await this.addLog(state, "Heartbeat — " + state.cycle + " test vectors completed.");
    }

    await this.ctx.storage.put("state", state);
    if (state.running) await this.ctx.storage.setAlarm(Date.now() + 5000);
  }
}
