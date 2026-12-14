#!/usr/bin/env python3
"""Open a URL in headless Chromium; print JSON {url, title, text, screenshot}."""
import json, sys, time
from playwright.sync_api import sync_playwright

url = sys.argv[1]
if not url.startswith(("http://", "https://")):
    url = "https://" + url
shot = f"/workspace/.outpost/screens/{int(time.time() * 1000)}.png"

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.goto(url, wait_until="domcontentloaded", timeout=45000)
    try:
        page.wait_for_load_state("networkidle", timeout=8000)
    except Exception:
        pass
    page.screenshot(path=shot)
    text = page.evaluate("() => document.body ? document.body.innerText : ''")
    print(json.dumps({"url": page.url, "title": page.title(), "text": text[:30000], "screenshot": shot}))
    browser.close()
