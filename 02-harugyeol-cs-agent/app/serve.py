"""서버를 Windows 의 selector 이벤트 루프로 띄운다.

이 PC 에서는 기본(proactor) 루프가 소켓 오류(WinError 10014, 64)로 서버를 죽이는 일이 잦았다.
사용: python -m app.serve api 8100 | python -m app.serve web 8000
"""
import asyncio
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

kind, port = sys.argv[1], int(sys.argv[2])
import uvicorn  # noqa: E402  (루프 정책을 정한 뒤에 불러온다)

target = {"api": "app.mock_api:app", "web": "app.web:app"}[kind]
server = uvicorn.Server(uvicorn.Config(target, host="127.0.0.1", port=port, log_level="warning", loop="none"))
asyncio.SelectorEventLoop().run_until_complete(server.serve())
