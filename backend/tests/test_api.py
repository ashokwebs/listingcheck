import pytest
from fastapi.testclient import TestClient

from app import model_reader
from app.main import MAX_CHARACTERS, MAX_IMAGE_BYTES, app

client = TestClient(app)
PNG = b"\x89PNG\r\n\x1a\n" + b"made-up image"


def test_check_returns_four_answers():
    reply = client.post("/api/check", json={"text": "Registration fee: Rs 500", "free_hours": 10})
    assert reply.status_code == 200
    assert [a["question"] for a in reply.json()["answers"]] == ["company", "cost", "pay", "time"]


@pytest.mark.parametrize("body", [
    {"text": "   "},
    {"text": "a" * (MAX_CHARACTERS + 1)},
    {"text": "hello", "free_hours": -1},
    {"text": "hello", "free_hours": 500},
])
def test_bad_input_is_refused(body):
    assert client.post("/api/check", json=body).status_code == 422


def test_too_large_request_is_refused():
    assert client.post("/api/screenshot", content=b"0" * (MAX_IMAGE_BYTES + 1)).status_code == 413


def test_screenshot_without_a_model_explains_what_to_do():
    reply = client.post("/api/screenshot", content=PNG)
    assert reply.status_code == 503
    assert "Paste the text instead" in reply.json()["detail"]


def test_screenshot_with_a_model(monkeypatch, model_settings):
    monkeypatch.setattr(model_reader, "ask_model", lambda messages: "Registration fee: Rs 500")
    assert client.post("/api/screenshot", content=PNG).json() == {"text": "Registration fee: Rs 500"}
    assert client.post("/api/screenshot", content=b"<svg>").status_code == 415


def test_status_never_shows_the_key(model_settings):
    reply = client.get("/api/status")
    assert reply.json()["model_enabled"] is True
    assert "made-up-key" not in reply.text


def test_security_headers():
    assert "default-src 'self'" in client.get("/api/status").headers["content-security-policy"]


def test_examples_are_available():
    assert len(client.get("/api/examples").json()) == 4
