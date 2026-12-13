"""LLM 호출 층. 구현을 바꿔 끼울 수 있게 함수 하나로 둔다.

지금은 Claude Code CLI(`claude -p`)를 불러 쓴다 (2026-12-07 결정: 추가 비용 없이 구독 사용량으로 개발).
실제 서비스라면 이 파일만 Claude API(anthropic SDK) 호출로 바꾼다. 나머지 코드는 그대로다.
"""
import json
import shutil
import subprocess
import threading
import time
from pathlib import Path

DEFAULT_MODEL = "sonnet"   # sonnet / opus / haiku. 평가로 비교해서 정한다
USAGE = []                 # 호출 기록 (모델, 걸린 시간, 토큰, CLI 가 계산한 정가 기준 비용)
_lock = threading.Lock()


class LLMError(RuntimeError):
    pass


def _claude_exe() -> str:
    """claude.cmd 를 거치면 cmd.exe 가 따옴표와 줄바꿈이 든 인자를 망가뜨린다. 실행 파일을 직접 부른다."""
    w = shutil.which("claude")
    if not w:
        raise LLMError("claude 명령을 찾을 수 없다")
    exe = Path(w).parent / "node_modules" / "@anthropic-ai" / "claude-code" / "bin" / "claude.exe"
    return str(exe) if exe.exists() else w


def call(system: str, user: str, *, schema: dict | None = None, model: str | None = None, retries: int = 2):
    """schema 가 있으면 그 형식의 dict 를, 없으면 글(str)을 돌려준다."""
    cmd = [_claude_exe(), "-p", "--model", model or DEFAULT_MODEL, "--system-prompt", system, "--tools", "",
           "--strict-mcp-config", "--no-session-persistence", "--output-format", "json"]
    if schema:
        cmd += ["--json-schema", json.dumps(schema, ensure_ascii=False)]
    last = None
    for attempt in range(retries + 1):
        t0 = time.time()
        try:
            p = subprocess.run(cmd, input=user, capture_output=True, text=True, encoding="utf-8", timeout=180)
            d = json.loads(p.stdout)
            if d.get("is_error"):
                raise LLMError(str(d.get("result"))[:300])
            out = d.get("structured_output") if schema else d.get("result")
            if out is None or (schema and not isinstance(out, dict)):
                raise LLMError("빈 응답")
            with _lock:
                USAGE.append({"model": model or DEFAULT_MODEL, "seconds": round(time.time() - t0, 1),
                              "input_tokens": d["usage"].get("input_tokens", 0) + d["usage"].get("cache_creation_input_tokens", 0)
                              + d["usage"].get("cache_read_input_tokens", 0),
                              "output_tokens": d["usage"].get("output_tokens", 0), "list_cost_usd": d.get("total_cost_usd", 0)})
            return out
        except (json.JSONDecodeError, subprocess.TimeoutExpired, LLMError, KeyError) as e:
            last = e
            time.sleep(2 * (attempt + 1))
    raise LLMError(f"LLM 호출 실패: {last}")
