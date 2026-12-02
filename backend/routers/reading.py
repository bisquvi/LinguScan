import ipaddress
import logging
import re
import socket
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Comment, NavigableString
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse

from services.rate_limiter import rate_limit

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/reading",
    tags=["Reading Mode"],
)

MAX_HTML_BYTES = 3 * 1024 * 1024  # 3 MB
MAX_REDIRECTS = 5

# Unicode letters + internal apostrophe/hyphen (supports don't, well-known, TR/EU letters)
WORD_REGEX = re.compile(
    r"([A-Za-zÀ-ÖØ-öø-ÿçğıöşüÇĞIÖŞÜ]+(?:['’-][A-Za-zÀ-ÖØ-öø-ÿçğıöşüÇĞIÖŞÜ]+)*)"
)

DANGEROUS_TAGS = {
    "script", "iframe", "frame", "frameset", "object", "embed",
    "applet", "base",
}
SKIP_WRAP_TAGS = {
    "script", "style", "noscript", "iframe", "textarea", "input",
    "button", "code", "pre", "svg", "math", "title", "head",
}
URL_ATTRS = {"href", "src", "action", "formaction", "xlink:href", "poster", "data"}
BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "metadata.google.internal"}

INJECTED_JS_AND_CSS = """
<script>
(function() {
    if (window.hasInjectedLinguScan) return;
    window.hasInjectedLinguScan = true;

    document.addEventListener('click', function(e) {
        if (e.target && e.target.classList && e.target.classList.contains('linguscan-word')) {
            e.preventDefault();
            e.stopPropagation();

            var old = document.querySelector('.linguscan-active');
            if (old) {
                old.classList.remove('linguscan-active');
            }
            e.target.classList.add('linguscan-active');

            var word = e.target.innerText.trim();
            var payload = JSON.stringify({ type: 'WORD_CLICK', word: word });

            if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(payload);
            } else {
                window.parent.postMessage(payload, '*');
            }
        } else {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);
})();
</script>
<style>
  .linguscan-word { cursor: pointer; border-radius: 4px; padding: 0 2px; transition: background-color 0.12s; }
  .linguscan-word:hover { background-color: rgba(0, 150, 255, 0.20); outline: 1px solid rgba(0, 150, 255, 0.85); color: inherit; }
  .linguscan-active { background-color: rgba(0, 150, 255, 0.25) !important; outline: 1px solid rgba(0, 150, 255, 0.95) !important; color: inherit !important; }
  a, button, input { cursor: default !important; pointer-events: none !important; }
</style>
"""

READER_STYLES = """
<style>
  body {
    background: #0F172A;
    color: #E2E8F0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Georgia, serif;
    font-size: 18px;
    line-height: 1.85;
    max-width: 780px;
    margin: 0 auto;
    padding: 28px 22px 64px;
  }
  h1, h2, h3, h4 { color: #F8FAFC; line-height: 1.35; margin-top: 1.4em; }
  h1 { font-size: 28px; margin-top: 0; border-bottom: 1px solid #1E293B; padding-bottom: 12px; }
  p, li, blockquote { color: #CBD5E1; margin-bottom: 1em; }
  blockquote { border-left: 3px solid #B5E18B; padding-left: 16px; color: #94A3B8; }
  img { max-width: 100%; height: auto; border-radius: 10px; margin: 16px 0; }
  a { color: #93C5FD; text-decoration: none; }
</style>
"""


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(raw_url: str) -> str:
    """Validate URL scheme and block SSRF targets (private/loopback/internal hosts)."""
    candidate = raw_url.strip()
    if not candidate:
        raise HTTPException(status_code=400, detail="Geçerli bir URL girin.")

    if "://" not in candidate:
        candidate = "https://" + candidate

    parsed = urlparse(candidate)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Yalnızca http:// ve https:// adresleri desteklenir.")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise HTTPException(status_code=400, detail="Geçersiz URL: alan adı bulunamadı.")

    if hostname in BLOCKED_HOSTNAMES or hostname.endswith((".local", ".internal", ".localhost")):
        raise HTTPException(status_code=400, detail="Bu adrese erişim güvenlik nedeniyle engellendi.")

    # Direct IP literal check
    try:
        ipaddress.ip_address(hostname)
        if _is_forbidden_ip(hostname):
            raise HTTPException(status_code=400, detail="Yerel veya özel IP adreslerine erişim engellendi.")
        return candidate
    except ValueError:
        pass

    # DNS resolution check (blocks internal Docker service names like db, ollama, redis, etc.)
    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise HTTPException(status_code=400, detail="Alan adı çözümlenemedi.")

    if not addr_info:
        raise HTTPException(status_code=400, detail="Alan adı çözümlenemedi.")

    for entry in addr_info:
        ip_str = entry[4][0]
        if _is_forbidden_ip(ip_str):
            raise HTTPException(status_code=400, detail="Bu adrese erişim güvenlik nedeniyle engellendi.")

    return candidate


async def _safe_fetch_html(start_url: str) -> tuple[str, str]:
    """Fetch HTML safely with per-hop SSRF validation, content-type check, and size cap."""
    current_url = await run_in_threadpool(validate_public_url, start_url)
    headers = {
        "User-Agent": "LinguScan/1.1 (https://github.com/bisquvi/LinguScan) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.8",
    }

    async with httpx.AsyncClient(follow_redirects=False, timeout=15.0) as client:
        for _ in range(MAX_REDIRECTS + 1):
            async with client.stream("GET", current_url, headers=headers) as response:
                if response.status_code in (301, 302, 303, 307, 308):
                    location = response.headers.get("location")
                    if not location:
                        raise HTTPException(status_code=400, detail="Geçersiz yönlendirme yanıtı.")
                    next_url = urljoin(current_url, location)
                    current_url = await run_in_threadpool(validate_public_url, next_url)
                    continue

                if response.status_code >= 400:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Sayfa alınamadı (HTTP {response.status_code}).",
                    )

                content_type = (response.headers.get("content-type") or "").lower()
                if content_type and ("html" not in content_type and "text/plain" not in content_type):
                    raise HTTPException(
                        status_code=400,
                        detail="Yalnızca HTML web sayfaları okuma modunda açılabilir.",
                    )

                chunks = []
                total = 0
                async for chunk in response.aiter_bytes(chunk_size=32768):
                    total += len(chunk)
                    if total > MAX_HTML_BYTES:
                        raise HTTPException(
                            status_code=413,
                            detail="Hedef sayfa boyutu izin verilen sınırı (3 MB) aşıyor.",
                        )
                    chunks.append(chunk)

                raw_bytes = b"".join(chunks)
                encoding = response.encoding or "utf-8"
                html_text = raw_bytes.decode(encoding, errors="replace")
                return html_text, str(response.url)

    raise HTTPException(status_code=400, detail="Çok fazla yönlendirme nedeniyle sayfa açılamadı.")


def _sanitize_soup(soup: BeautifulSoup) -> None:
    """Strip executable scripts, embeds, event handlers, and dangerous URL schemes."""
    for comment in soup.find_all(string=lambda text: isinstance(text, Comment)):
        comment.extract()

    for tag in soup.find_all(list(DANGEROUS_TAGS)):
        tag.decompose()

    for meta in soup.find_all("meta"):
        http_equiv = (meta.get("http-equiv") or "").lower()
        if http_equiv in ("refresh", "content-security-policy", "set-cookie"):
            meta.decompose()

    for tag in soup.find_all(True):
        attrs_to_remove = []
        for attr_name, attr_val in list(tag.attrs.items()):
            lower_name = attr_name.lower()
            if lower_name.startswith("on"):
                attrs_to_remove.append(attr_name)
                continue
            if lower_name in URL_ATTRS:
                val_str = " ".join(attr_val) if isinstance(attr_val, list) else str(attr_val)
                cleaned_val = val_str.strip().lower().replace("\t", "").replace("\n", "").replace("\r", "")
                if cleaned_val.startswith(("javascript:", "vbscript:", "data:text/html")):
                    attrs_to_remove.append(attr_name)
        for attr_name in attrs_to_remove:
            del tag.attrs[attr_name]


def _wrap_words_in_soup(soup: BeautifulSoup, root_node) -> None:
    """Safely wrap words in <span class="linguscan-word"> using DOM nodes (no HTML re-parsing)."""
    def walk(node):
        if getattr(node, "name", None) in SKIP_WRAP_TAGS:
            return

        if isinstance(node, NavigableString):
            text = str(node)
            if not text.strip():
                return

            parts = WORD_REGEX.split(text)
            if len(parts) <= 1:
                return

            new_nodes = []
            for part in parts:
                if not part:
                    continue
                if WORD_REGEX.fullmatch(part):
                    span = soup.new_tag("span")
                    span["class"] = "linguscan-word"
                    span.string = part
                    new_nodes.append(span)
                else:
                    new_nodes.append(NavigableString(part))

            if new_nodes:
                first = new_nodes[0]
                node.replace_with(first)
                anchor = first
                for item in new_nodes[1:]:
                    anchor.insert_after(item)
                    anchor = item
            return

        if hasattr(node, "children"):
            for child in list(node.children):
                walk(child)

    walk(root_node)


def _build_reader_html(soup: BeautifulSoup, base_url: str) -> str:
    """Extract clean article content for distraction-free dark reading mode."""
    title_text = soup.title.get_text(strip=True) if soup.title else ""
    article = soup.find("article") or soup.find("main") or soup.body or soup

    # Remove nav/footer/aside clutter in reader mode
    for clutter in article.find_all(["nav", "footer", "aside", "header"]):
        clutter.decompose()

    clean_doc = BeautifulSoup("<!DOCTYPE html><html><head><meta charset='utf-8'></head><body></body></html>", "html.parser")
    base_tag = clean_doc.new_tag("base", href=base_url + "/")
    clean_doc.head.append(base_tag)

    for snippet in (READER_STYLES, INJECTED_JS_AND_CSS):
        frag = BeautifulSoup(snippet, "html.parser")
        for el in list(frag.contents):
            if str(el).strip():
                clean_doc.head.append(el)

    if title_text and not article.find("h1"):
        h1 = clean_doc.new_tag("h1")
        h1.string = title_text
        clean_doc.body.append(h1)

    for child in list(article.children):
        clean_doc.body.append(child)

    _wrap_words_in_soup(clean_doc, clean_doc.body)
    return str(clean_doc)


def _transform_html(html_content: str, final_url: str, mode: str = "original") -> str:
    parsed_url = urlparse(final_url)
    base_href = final_url if parsed_url.path else f"{parsed_url.scheme}://{parsed_url.netloc}/"

    soup = BeautifulSoup(html_content, "html.parser")
    _sanitize_soup(soup)

    if mode == "reader":
        return _build_reader_html(soup, f"{parsed_url.scheme}://{parsed_url.netloc}")

    if not soup.head:
        head = soup.new_tag("head")
        if soup.body:
            soup.body.insert_before(head)
        elif soup.html:
            soup.html.insert(0, head)
        else:
            soup.insert(0, head)

    if soup.head:
        base_tag = soup.new_tag("base", href=base_href)
        soup.head.insert(0, base_tag)
        frag = BeautifulSoup(INJECTED_JS_AND_CSS, "html.parser")
        for el in list(frag.contents):
            if str(el).strip():
                soup.head.append(el)

    if soup.body:
        _wrap_words_in_soup(soup, soup.body)
    else:
        _wrap_words_in_soup(soup, soup)

    return str(soup)


@router.get(
    "/fetch",
    dependencies=[Depends(rate_limit("reading_fetch", limit=20, window_seconds=60))],
)
async def fetch_and_inject_html(
    url: str = Query(..., min_length=3, max_length=2048, description="Target URL"),
    mode: str = Query("original", pattern="^(original|reader)$", description="Rendering mode: original (1:1 site) or reader"),
):
    try:
        html_content, final_url = await _safe_fetch_html(url)
    except HTTPException:
        raise
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Hedef web sitesi zaman aşımına uğradı.")
    except httpx.HTTPError as exc:
        logger.warning("Reading fetch HTTP error for %s: %s", url, exc)
        raise HTTPException(status_code=400, detail="Hedef web sayfasına ulaşılamadı.")
    except Exception as exc:
        logger.exception("Unexpected reading fetch error: %s", exc)
        raise HTTPException(status_code=500, detail="Sayfa işlenirken bir hata oluştu.")

    transformed = await run_in_threadpool(_transform_html, html_content, final_url, mode)

    csp = (
        "default-src 'none'; "
        "img-src http: https: data:; "
        "style-src 'unsafe-inline' http: https:; "
        "font-src http: https: data:; "
        "script-src 'unsafe-inline'; "
        "base-uri 'self' http: https:; "
        "form-action 'none';"
    )
    return HTMLResponse(
        content=transformed,
        headers={
            "Content-Security-Policy": csp,
            "X-Content-Type-Options": "nosniff",
        },
    )
