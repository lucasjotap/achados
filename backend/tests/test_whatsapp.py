import pytest
from deals.app import create_app
from deals.models import Product, utcnow
from deals.db import session_scope
from deals.whatsapp_client import format_deal_message, generate_whatsapp_web_url
from fastapi.testclient import TestClient


@pytest.fixture
def sample_product():
    with session_scope() as s:
        p = Product(
            source="test",
            external_id="123",
            title="Air Fryer Mondial 4L",
            price=299.9,
            old_price=499.9,
            discount_pct=40.0,
            coupon="PROMO10",
            store="Amazon",
            url="https://amazon.com.br/dp/test",
            affiliate_url="https://amzn.to/affiliate-test",
            image_url="https://images.example.com/airfryer.jpg",
            first_seen=utcnow(),
            last_seen=utcnow(),
        )
        s.add(p)
        s.commit()
        return p.id


def test_format_deal_message(sample_product):
    with session_scope() as s:
        p = s.get(Product, sample_product)
        text = format_deal_message(p, score=85.0, reasons=["35% abaixo da mediana de 90 dias"])

    assert "Air Fryer Mondial 4L" in text
    assert "299,90" in text
    assert "499,90" in text
    assert "PROMO10" in text
    assert "85/100" in text
    assert "amzn.to/affiliate-test" in text


def test_generate_whatsapp_web_url():
    url = generate_whatsapp_web_url("Teste de mensagem com acento e espaço")
    assert url.startswith("https://api.whatsapp.com/send?text=")
    assert "Teste%20de%20mensagem" in url


def test_api_whatsapp_preview(sample_product):
    app = create_app()
    with TestClient(app) as client:
        res = client.post(f"/api/whatsapp/preview?product_id={sample_product}")
        assert res.status_code == 200
        data = res.json()
        assert "Air Fryer Mondial 4L" in data["text"]
        assert data["whatsapp_web_url"].startswith("https://api.whatsapp.com/send?text=")


def test_api_whatsapp_status():
    app = create_app()
    with TestClient(app) as client:
        res = client.get("/api/whatsapp/status")
        assert res.status_code == 200
        data = res.json()
        assert "status" in data


def test_api_whatsapp_batch_send(sample_product):
    app = create_app()
    with TestClient(app) as client:
        payload = {
            "product_ids": [sample_product],
            "group_ids": ["120363434016133488@g.us"],
            "delay_seconds": 0,
        }
        res = client.post("/api/whatsapp/batch-send", json=payload)
        assert res.status_code == 200
        data = res.json()
        assert data["success"] is True
        assert data["count"] == 1

