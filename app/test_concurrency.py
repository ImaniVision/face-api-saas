"""Tests that model work never blocks the event loop, and that MediaPipe is never entered twice at once.

Run: python -m unittest app.test_concurrency   (needs the ML service image: imports the real engine)
"""

import asyncio
import base64
import io
import os
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from fastapi import HTTPException, UploadFile

os.environ.setdefault("ML_SERVICE_API_KEY", "test-only")

from app import main  # noqa: E402
from app.engine import face_engine  # noqa: E402
from app.protection import DIM, ENROLMENT_PHOTOS, INT8, protect  # noqa: E402

FACE = np.eye(DIM)[0]
STRANGER = np.eye(DIM)[1]
TEMPLATE = protect(FACE, INT8)
DIGEST = base64.b64encode(TEMPLATE.digest).decode()
TIMEOUT = 5


def upload(data: bytes = b"photo") -> UploadFile:
    return UploadFile(io.BytesIO(data))


def verify_request(photo: bytes = b"photo"):
    return main.verify_face(upload(photo), upload(TEMPLATE.helper), DIGEST, TEMPLATE.version)


def enroll_request():
    return main.enroll([upload() for _ in range(ENROLMENT_PHOTOS)])


class EventLoopStaysFree(unittest.TestCase):
    def assert_health_answers_during(self, request) -> None:
        started, release = threading.Event(), threading.Event()

        def slow_model(_image: bytes) -> list:
            started.set()
            # Only the event loop can release this, so a handler that blocks the loop times out here.
            if not release.wait(TIMEOUT):
                raise AssertionError("the event loop was blocked during inference")
            return FACE.tolist()

        async def scenario():
            pending = asyncio.create_task(request())
            while not started.is_set():
                await asyncio.sleep(0.01)
            health = await main.health_check()
            release.set()
            await pending
            return health

        with patch.object(face_engine, "image_to_vector", slow_model):
            self.assertEqual(asyncio.run(scenario())["status"], "healthy")

    def test_health_answers_during_verify(self) -> None:
        self.assert_health_answers_during(verify_request)

    def test_health_answers_during_enroll(self) -> None:
        self.assert_health_answers_during(enroll_request)


class ConcurrentDecisions(unittest.TestCase):
    def test_overlapping_requests_keep_their_own_answer(self) -> None:
        def model(image: bytes) -> list:
            time.sleep(0.01)
            return (FACE if image == b"owner" else STRANGER).tolist()

        async def scenario():
            return await asyncio.gather(*(verify_request(p) for p in [b"owner", b"stranger"] * 10))

        with patch.object(face_engine, "image_to_vector", model):
            results = asyncio.run(scenario())
        self.assertEqual([r.match for r in results], [True, False] * 10)

    def test_face_error_is_still_a_400(self) -> None:
        def no_face(_image: bytes) -> list:
            raise ValueError("No face detected in the image")

        with patch.object(face_engine, "image_to_vector", no_face):
            with self.assertRaises(HTTPException) as ctx:
                asyncio.run(verify_request())
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertEqual(ctx.exception.detail, "Photo: No face detected in the image")


class MediaPipeIsSerialised(unittest.TestCase):
    def test_detector_is_never_entered_concurrently(self) -> None:
        guard = threading.Lock()
        active, peak = 0, 0

        def process(_image: np.ndarray) -> SimpleNamespace:
            nonlocal active, peak
            with guard:
                active += 1
                peak = max(peak, active)
            time.sleep(0.01)
            with guard:
                active -= 1
            return SimpleNamespace(detections=[object()])

        image = np.zeros((8, 8, 3), np.uint8)
        with patch.object(face_engine, "face_detector", SimpleNamespace(process=process)):
            with ThreadPoolExecutor(8) as pool:
                counts = list(pool.map(lambda _: face_engine._detect_faces(image), range(16)))
        self.assertEqual(counts, [1] * 16)
        self.assertEqual(peak, 1)


if __name__ == "__main__":
    unittest.main()
