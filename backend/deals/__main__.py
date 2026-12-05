"""CLI: python -m deals [serve|collect|init-db|sources]."""

from __future__ import annotations

import argparse
import json
import logging


def main() -> None:
    parser = argparse.ArgumentParser(prog="deals")
    sub = parser.add_subparsers(dest="cmd")
    serve = sub.add_parser("serve", help="sobe painel + API + coleta agendada")
    serve.add_argument("--host", default="0.0.0.0")
    serve.add_argument("--port", type=int, default=8000)
    serve.add_argument("--reload", action="store_true", default=False, help="recarrega automaticamente ao alterar código")
    collect = sub.add_parser("collect", help="roda uma coleta agora e sai")
    collect.add_argument("--source", action="append", help="limita a uma fonte (repetível)")
    sub.add_parser("init-db", help="cria as tabelas")
    sub.add_parser("sources", help="mostra o status das fontes")
    batch_p = sub.add_parser("batch-send", help="dispara as N melhores ofertas para o WhatsApp")
    batch_p.add_argument("--limit", type=int, default=3, help="quantidade de ofertas")
    batch_p.add_argument("--group", default="120363434016133488@g.us", help="JID do grupo")
    batch_p.add_argument("--delay", type=float, default=3.0, help="pausa entre mensagens em segundos")
    args = parser.parse_args()

    if args.cmd in (None, "serve"):
        import uvicorn

        reload_dirs = ["backend/deals"] if getattr(args, "reload", False) else None
        uvicorn.run(
            "deals.app:app",
            host=getattr(args, "host", "0.0.0.0"),
            port=getattr(args, "port", 8000),
            reload=getattr(args, "reload", False),
            reload_dirs=reload_dirs,
        )
        return

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    from .db import create_all

    create_all()
    if args.cmd == "init-db":
        print("tabelas criadas")
    elif args.cmd == "sources":
        from .sources import get_sources

        for s in get_sources():
            print(f"{s.name:12} {s.status():60} feed={s.supports_feed} busca={s.supports_search}")
    elif args.cmd == "collect":
        from .collector import run_collection

        summary = run_collection(args.source)
        print(json.dumps(summary.runs, ensure_ascii=False, indent=2))
    elif args.cmd == "batch-send":
        import time
        from .db import session_scope
        from .models import Match, Product
        from .whatsapp_client import format_deal_message, whatsapp_client

        with session_scope() as s:
            matches = s.query(Match).order_by(Match.id.desc()).limit(args.limit).all()
            print(f"Disparando {len(matches)} ofertas para o grupo {args.group}...")
            for i, m in enumerate(matches):
                p = m.product
                msg = format_deal_message(product=p, score=m.score, reasons=m.reasons, watchlist_name=m.watchlist.name if m.watchlist else None)
                resp = whatsapp_client.send_deal(group_ids=[args.group], text=msg, image_url=p.image_url)
                print(f" [{i+1}/{len(matches)}] {p.title[:45]}... -> {'OK' if resp.get('success') else 'FALHA'}")
                if i < len(matches) - 1:
                    time.sleep(args.delay)
            print("Envio em lote concluído!")



if __name__ == "__main__":
    main()
