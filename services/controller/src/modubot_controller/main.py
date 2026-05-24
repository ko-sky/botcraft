import uvicorn

from modubot_controller.config import HOST, PORT


def run() -> None:
    uvicorn.run(
        "modubot_controller.app:app",
        host=HOST,
        port=PORT,
        reload=False,
    )


if __name__ == "__main__":
    run()
