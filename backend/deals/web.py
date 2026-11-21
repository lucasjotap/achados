"""Painel web simples (HTML renderizado no servidor) para gerenciar listas e ver ofertas."""

from __future__ import annotations

import threading
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from pydantic import ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from .collector import run_collection
from .db import get_db
from .models import CollectionRun, DispatchLog, Match, PricePoint, Product, Watchlist, WhatsAppGroup
from .pipeline import backfill_watchlist, preview_watchlist
from .scheduler import next_run
from .schemas import WatchlistIn
from .sources import get_sources
from .whatsapp_client import whatsapp_client

router = APIRouter(include_in_schema=False)
templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))


def brl(value) -> str:
    if value is None:
        return "-"
    return "R$ " + f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


templates.env.filters["brl"] = brl
templates.env.filters["join_list"] = lambda v: ", ".join(v or [])


def _form_to_data(form) -> dict:
    def num(key):
        v = (form.get(key) or "").strip().replace(",", ".")
        return float(v) if v else None

    return {
        "name": form.get("name", "").strip(),
        "niche": form.get("niche", "").strip(),
        "description": form.get("description", "").strip(),
        "active": form.get("active") == "on",
        "keywords": form.get("keywords", ""),
        "exclude_keywords": form.get("exclude_keywords", ""),
        "stores": form.get("stores", ""),
        "categories": form.get("categories", ""),
        "sources": form.getlist("sources"),
        "min_price": num("min_price"),
        "max_price": num("max_price"),
        "min_discount": num("min_discount"),
        "min_score": num("min_score"),
        "require_coupon": form.get("require_coupon") == "on",
        "webhook_url": form.get("webhook_url", "").strip(),
        "whatsapp_group_ids": form.getlist("whatsapp_group_ids"),
        "whatsapp_auto_send": form.get("whatsapp_auto_send") == "on",
    }


@router.get("/", response_class=HTMLResponse)
def index(request: Request, q: str = "", db: Session = Depends(get_db)):
    query = select(Product).order_by(Product.last_seen.desc(), Product.id.desc()).limit(80)
    if q:
        for word in q.split():
            query = query.where(or_(Product.title.ilike(f"%{word}%"), Product.store.ilike(f"%{word}%")))
    wa_status = whatsapp_client.get_status()
    wa_groups = whatsapp_client.get_groups() if wa_status.get("status") == "connected" else []
    return templates.TemplateResponse(
        request,
        "index.html",
        {
            "offers": db.execute(query).scalars().all(),
            "q": q,
            "runs": db.execute(select(CollectionRun).order_by(CollectionRun.id.desc()).limit(8)).scalars().all(),
            "sources": get_sources(),
            "counts": {
                "products": db.scalar(select(func.count(Product.id))),
                "prices": db.scalar(select(func.count(PricePoint.id))),
                "lists": db.scalar(select(func.count(Watchlist.id))),
                "matches": db.scalar(select(func.count(Match.id))),
            },
            "next_run": next_run(),
            "wa_status": wa_status,
            "wa_groups": wa_groups,
        },
    )


@router.post("/coletar")
def collect(request: Request):
    threading.Thread(target=run_collection, daemon=True).start()
    return RedirectResponse(request.headers.get("referer") or "/", status_code=303)


@router.get("/listas", response_class=HTMLResponse)
def lists(request: Request, db: Session = Depends(get_db)):
    rows = db.execute(
        select(Watchlist, func.count(Match.id))
        .outerjoin(Match, Match.watchlist_id == Watchlist.id)
        .group_by(Watchlist.id)
        .order_by(Watchlist.name)
    ).all()
    wa_groups = whatsapp_client.get_groups()
    return templates.TemplateResponse(
        request, "lists.html", {"rows": rows, "wl": None, "sources": get_sources(), "errors": [], "wa_groups": wa_groups}
    )


def _render_form(request, wl, errors, db, status=400):
    tpl = "list_detail.html" if wl and wl.id else "lists.html"
    wa_groups = whatsapp_client.get_groups()
    ctx = {
        "wl": wl,
        "sources": get_sources(),
        "errors": errors,
        "matches": [],
        "preview": None,
        "rows": [],
        "wa_groups": wa_groups,
    }
    return templates.TemplateResponse(request, tpl, ctx, status_code=status)


@router.post("/listas")
async def create_list(request: Request, db: Session = Depends(get_db)):
    form = await request.form()
    try:
        data = WatchlistIn(**_form_to_data(form))
    except (ValidationError, ValueError) as exc:
        return _render_form(request, None, [str(exc)], db)
    wl = Watchlist(**data.model_dump())
    db.add(wl)
    db.flush()
    if wl.active:
        backfill_watchlist(db, wl, 48)
    db.commit()
    return RedirectResponse(f"/listas/{wl.id}", status_code=303)


@router.get("/listas/{wl_id}", response_class=HTMLResponse)
def list_detail(request: Request, wl_id: int, preview: bool = False, db: Session = Depends(get_db)):
    wl = db.get(Watchlist, wl_id)
    if not wl:
        raise HTTPException(404)
    matches = (
        db.execute(
            select(Match)
            .options(joinedload(Match.product))
            .where(Match.watchlist_id == wl_id)
            .order_by(Match.id.desc())
            .limit(100)
        )
        .scalars()
        .all()
    )
    wa_groups = whatsapp_client.get_groups()
    return templates.TemplateResponse(
        request,
        "list_detail.html",
        {
            "wl": wl,
            "matches": matches,
            "sources": get_sources(),
            "errors": [],
            "preview": preview_watchlist(db, wl, 72, 50) if preview else None,
            "wa_groups": wa_groups,
        },
    )


@router.post("/listas/{wl_id}")
async def update_list(request: Request, wl_id: int, db: Session = Depends(get_db)):
    wl = db.get(Watchlist, wl_id)
    if not wl:
        raise HTTPException(404)
    form = await request.form()
    if form.get("_action") == "delete":
        db.delete(wl)
        db.commit()
        return RedirectResponse("/listas", status_code=303)
    try:
        data = WatchlistIn(**_form_to_data(form))
    except (ValidationError, ValueError) as exc:
        return _render_form(request, wl, [str(exc)], db)
    for k, v in data.model_dump().items():
        setattr(wl, k, v)
    if wl.active:
        backfill_watchlist(db, wl, 48)
    db.commit()
    return RedirectResponse(f"/listas/{wl.id}", status_code=303)


@router.get("/ofertas/{product_id}", response_class=HTMLResponse)
def offer_detail(request: Request, product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404)
    history = db.execute(
        select(PricePoint, Product)
        .join(Product, Product.id == PricePoint.product_id)
        .where(or_(Product.id == product_id, Product.fingerprint == product.fingerprint))
        .order_by(PricePoint.seen_at)
    ).all()
    prices = [pp.price for pp, _ in history]
    points = ""
    if len(prices) >= 2:
        lo, hi = min(prices), max(prices)
        span = (hi - lo) or 1
        n = len(prices) - 1
        points = " ".join(f"{i * 600 / n:.1f},{110 - (p - lo) / span * 100:.1f}" for i, p in enumerate(prices))
    return templates.TemplateResponse(
        request, "offer.html", {"p": product, "history": history, "points": points}
    )


@router.get("/achados", response_class=HTMLResponse)
def all_matches(request: Request, db: Session = Depends(get_db)):
    matches = (
        db.execute(
            select(Match)
            .options(joinedload(Match.product), joinedload(Match.watchlist))
            .order_by(Match.id.desc())
            .limit(100)
        )
        .scalars()
        .all()
    )
    wa_groups = whatsapp_client.get_groups()
    return templates.TemplateResponse(
        request,
        "matches.html",
        {"matches": matches, "wa_groups": wa_groups},
    )


@router.get("/whatsapp", response_class=HTMLResponse)
def whatsapp_page(request: Request, db: Session = Depends(get_db)):
    status = whatsapp_client.get_status()
    live_groups = whatsapp_client.get_groups() if status.get("status") == "connected" else []
    configs = {g.id: g for g in db.execute(select(WhatsAppGroup)).scalars()}

    groups_data = []
    for g in live_groups:
        gid = g["id"]
        cfg = configs.get(gid)
        groups_data.append({
            "id": gid,
            "name": g.get("name") or (cfg.name if cfg else gid),
            "participantsCount": g.get("participantsCount", 0),
            "active": cfg.active if cfg else True,
            "auto_send": cfg.auto_send if cfg else False,
            "min_score": cfg.min_score if cfg else 40.0,
            "custom_header": cfg.custom_header if cfg else "",
            "last_sent_at": cfg.last_sent_at if cfg else None,
        })

    logs = (
        db.execute(
            select(DispatchLog).options(joinedload(DispatchLog.product)).order_by(DispatchLog.id.desc()).limit(30)
        )
        .scalars()
        .all()
    )

    return templates.TemplateResponse(
        request,
        "whatsapp.html",
        {
            "status": status,
            "groups": groups_data,
            "logs": logs,
        },
    )


@router.post("/whatsapp/config")
async def update_whatsapp_group_config(request: Request, db: Session = Depends(get_db)):
    form = await request.form()
    group_id = form.get("group_id", "").strip()
    if not group_id:
        return RedirectResponse("/whatsapp", status_code=303)

    grp = db.get(WhatsAppGroup, group_id)
    if not grp:
        grp = WhatsAppGroup(id=group_id)
        db.add(grp)

    grp.name = form.get("name", grp.name).strip()
    grp.active = form.get("active") == "on"
    grp.auto_send = form.get("auto_send") == "on"
    try:
        grp.min_score = float(form.get("min_score", 40.0))
    except ValueError:
        pass
    grp.custom_header = form.get("custom_header", "").strip()
    db.commit()

    return RedirectResponse("/whatsapp", status_code=303)


@router.post("/whatsapp/logout")
def whatsapp_logout():
    whatsapp_client.logout()
    return RedirectResponse("/whatsapp", status_code=303)

