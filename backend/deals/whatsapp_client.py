"""Cliente de integração com o serviço de WhatsApp (Node.js Baileys)."""

from __future__ import annotations

import logging
import urllib.parse
from typing import Any

import httpx

from .config import get_settings
from .models import Product

log = logging.getLogger(__name__)


def brl_format(value: float | None) -> str:
    if value is None:
        return "-"
    return "R$ " + f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def format_deal_message(
    product: Product,
    score: float | None = None,
    reasons: list[str] | None = None,
    watchlist_name: str | None = None,
    custom_header: str | None = None,
) -> str:
    """Monta o card formatado em texto para WhatsApp."""
    header = custom_header.strip() if custom_header else "🔥 *ACHADO DO DIA!* 🔥"
    lines = [header, ""]

    if watchlist_name:
        lines.append(f"🎯 *Alerta:* {watchlist_name}")

    lines.append(f"📦 *{product.title.strip()}*")
    lines.append("")

    if product.old_price and product.old_price > product.price:
        lines.append(f"❌ De: ~{brl_format(product.old_price)}~")
        lines.append(f"✅ *Por apenas: {brl_format(product.price)}*")
        if product.discount_pct:
            lines.append(f"💥 *Desconto:* {int(round(product.discount_pct))}% OFF")
    else:
        lines.append(f"✅ *Preço: {brl_format(product.price)}*")

    if product.coupon:
        lines.append(f"🎟️ *Cupom:* `{product.coupon}`")

    if product.store:
        lines.append(f"🏪 *Loja:* {product.store}")

    if score is not None:
        score_val = int(round(score))
        stars = "⭐⭐⭐⭐⭐" if score_val >= 70 else ("⭐⭐⭐⭐" if score_val >= 50 else "⭐⭐⭐")
        lines.append(f"📊 *Score de Promoção Real:* {score_val}/100 {stars}")

    if reasons:
        highlight_reasons = [r for r in reasons if "abaixo da mediana" in r or "menor preço" in r or "%" in r]
        if highlight_reasons:
            lines.append(f"💡 _{highlight_reasons[0]}_")

    link = product.affiliate_url or product.url or ""
    if link:
        lines.append("")
        lines.append("🛒 *Garanta aqui:* 👇")
        lines.append(link)

    return "\n".join(lines)


def generate_whatsapp_web_url(text: str) -> str:
    """Gera o link universal para abrir o WhatsApp Web ou App já com a mensagem pronta."""
    return f"https://api.whatsapp.com/send?text={urllib.parse.quote(text)}"


class WhatsAppClient:
    def __init__(self, base_url: str | None = None):
        self.base_url = (base_url or get_settings().whatsapp_service_url).rstrip("/")

    def get_status(self) -> dict[str, Any]:
        try:
            with httpx.Client(timeout=5) as client:
                resp = client.get(f"{self.base_url}/status")
                if resp.status_code == 200:
                    data = resp.json()
                    data["online"] = True
                    return data
        except Exception as e:
            log.debug("WhatsApp service offline: %s", e)
        return {
            "status": "offline",
            "online": False,
            "qrCode": None,
            "user": None,
            "lastError": "Serviço WhatsApp Node.js não está respondendo em " + self.base_url,
        }

    def get_groups(self) -> list[dict[str, Any]]:
        try:
            with httpx.Client(timeout=10) as client:
                resp = client.get(f"{self.base_url}/groups")
                if resp.status_code == 200:
                    return resp.json().get("groups", [])
        except Exception as e:
            log.warning("Falha ao buscar grupos do WhatsApp: %s", e)
        return []

    def send_deal(
        self,
        group_ids: list[str],
        text: str,
        image_url: str | None = None,
    ) -> dict[str, Any]:
        """Dispara a oferta para uma ou mais conversas/grupos."""
        if not group_ids:
            return {"success": False, "error": "Nenhum grupo especificado"}

        payload = {
            "jids": group_ids,
            "text": text,
            "imageUrl": image_url or "",
        }

        try:
            with httpx.Client(timeout=30) as client:
                resp = client.post(f"{self.base_url}/send", json=payload)
                if resp.status_code == 200:
                    return resp.json()
                return {"success": False, "error": f"HTTP {resp.status_code}: {resp.text}"}
        except Exception as e:
            log.error("Erro ao enviar mensagem WhatsApp: %s", e)
            return {"success": False, "error": str(e)}

    def logout(self) -> dict[str, Any]:
        try:
            with httpx.Client(timeout=10) as client:
                resp = client.post(f"{self.base_url}/logout")
                return resp.json()
        except Exception as e:
            return {"success": False, "error": str(e)}


whatsapp_client = WhatsAppClient()
