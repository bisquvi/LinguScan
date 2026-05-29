from fastapi import APIRouter, HTTPException, Query
import httpx
from bs4 import BeautifulSoup, NavigableString
from fastapi.responses import HTMLResponse
import re
from urllib.parse import urlparse, urlunparse

router = APIRouter(
    prefix="/reading",
    tags=["Reading Mode"]
)

# Harflerden oluşan kelimeleri yakalayan Regex (Türkçe karakterler dahil)
WORD_REGEX = re.compile(r'([a-zA-ZçğıöşüÇĞIÖŞÜ]+)')

# Atlanacak (içeriği değiştirilmeyecek) HTML etiketleri
SKIP_TAGS = {'script', 'style', 'noscript', 'iframe', 'textarea', 'input', 'button', 'code', 'pre'}

INJECTED_JS = """
<script>
(function() {
    if (window.hasInjectedLinguScan) return;
    window.hasInjectedLinguScan = true;

    // Global tıklama dinleyicisi
    document.addEventListener('click', function(e) {
        if (e.target && e.target.classList && e.target.classList.contains('linguscan-word')) {
            e.preventDefault();
            e.stopPropagation();
            
            // Önceki seçili kelimenin class'ını temizle
            var old = document.querySelector('.linguscan-active');
            if(old) {
                old.classList.remove('linguscan-active');
            }
            e.target.classList.add('linguscan-active');

            var word = e.target.innerText.trim();
            
            // React Native (Mobil WebView) için
            if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'WORD_CLICK', word: word }));
            } else {
                // Web Tarayıcısı (Iframe) için
                window.parent.postMessage(JSON.stringify({ type: 'WORD_CLICK', word: word }), '*');
            }
        } else {
            // Kelime dışındaki her şeye (linkler, butonlar, görseller) tıklamayı iptal et
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);
})();
</script>
<style>
  .linguscan-word { cursor: pointer; border-radius: 4px; padding: 0 2px; }
  .linguscan-word:hover { background-color: rgba(0, 150, 255, 0.20); border: 1px solid rgba(0, 150, 255, 0.85); color: inherit; }
  .linguscan-active { background-color: rgba(0, 150, 255, 0.20) !important; border: 1px solid rgba(0, 150, 255, 0.85) !important; color: inherit !important; }
  a, button, input { cursor: default !important; pointer-events: none !important; }
</style>
"""

@router.get("/fetch")
async def fetch_and_inject_html(url: str = Query(..., description="Target URL")):
    if not url.startswith('http'):
        url = 'https://' + url

    try:
        # Wikipedia gibi siteler çok sıkı bot korumalarına sahiptir.
        # Daha gerçekçi tarayıcı başlıkları ve Wikipedia kurallarına uygun bir bot/uygulama ismi ekleyelim.
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 LinguScan/1.0 (Contact: example@example.com)",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.5",
            "DNT": "1",
            "Connection": "keep-alive",
            "Upgrade-Insecure-Requests": "1"
        }
        async with httpx.AsyncClient(follow_redirects=True, timeout=15.0) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            html_content = response.text

    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL: {str(e)}")

    # Base URL'i çıkar (Örn: https://en.wikipedia.org/wiki/Test -> https://en.wikipedia.org)
    parsed_url = urlparse(url)
    base_url = f"{parsed_url.scheme}://{parsed_url.netloc}"

    soup = BeautifulSoup(html_content, 'html.parser')

    # <head> yoksa ekle
    if not soup.head:
        head = soup.new_tag('head')
        if soup.body:
            soup.body.insert_before(head)
        elif soup.html:
            soup.html.insert(0, head)

    if soup.head:
        # <base> etiketi ekle (Bütün resim/css yollarının çalışması için)
        base_tag = soup.new_tag('base', href=base_url + '/')
        soup.head.insert(0, base_tag)

        # JS ve CSS kodlarımızı ekle
        js_soup = BeautifulSoup(INJECTED_JS, 'html.parser')
        for el in reversed(js_soup.contents):
            if el != '\n':
                soup.head.append(el)

    # DOM'u dolaş ve metinleri <span class="linguscan-word"> ile sar
    def process_node(node):
        if node.name in SKIP_TAGS:
            return

        # Sadece metin düğümleri (NavigableString)
        if isinstance(node, NavigableString):
            text = str(node)
            if not text.strip():
                return
            
            # Kelimeleri bölüp parçalayalım.
            # BeautifulSoup objesini manipüle etmek için:
            # Metni yeni HTML yapısıyla değiştirip yerini alacağız.
            parts = WORD_REGEX.split(text)
            if len(parts) > 1: # Eğer içinde harf olan bir kelime varsa
                new_html = ""
                for part in parts:
                    if WORD_REGEX.match(part):
                        new_html += f'<span class="linguscan-word">{part}</span>'
                    else:
                        new_html += part
                
                # Yeni oluşturduğumuz string'i BeautifulSoup elementine çevir
                temp_soup = BeautifulSoup(new_html, 'html.parser')
                node.replace_with(temp_soup)
            return

        # Çocuk elementleri (children) dolaş
        if hasattr(node, 'children'):
            # replace_with sırasında liste değişebileceği için list() kullanıyoruz
            for child in list(node.children):
                process_node(child)

    if soup.body:
        process_node(soup.body)

    # Değiştirilmiş HTML'i string olarak döndür
    return HTMLResponse(content=str(soup))
