"""Collect headline/link metadata only from the seven publishers. No article bodies."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
from pathlib import Path
import re
import sys
from urllib.parse import urljoin, urlsplit, urlunsplit, unquote
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).parent))
from refresh_equipment import Document

ROOT = Path(__file__).resolve().parents[1]
SOURCES = [
    dict(id='ffd', name='Fédération Française de Darts', format='Acier', url='https://www.ffdarts.fr/', pages=['https://www.ffdarts.fr/']),
    dict(id='pdc', name='PDC', format='Acier', url='https://www.pdc.tv/news/', pages=['https://www.pdc.tv/news', 'https://www.pdc.tv/', 'https://help.pdc.tv/news']),
    dict(id='wdf', name='World Darts Federation', format='Acier', url='https://dartswdf.com/', pages=['https://dartswdf.com/']),
    dict(id='idf', name='International Dart Federation', format='Soft-tip', url='https://www.idfdarts.org/', pages=['https://www.idfdarts.org/news']),
    dict(id='phoenix', name='Phoenix France Compétition', format='Soft-tip', url='https://phoenixfrancecompetition.fr/', pages=['https://phoenixfrancecompetition.fr/']),
    dict(id='dartsnews', name='DartsNews', format='Média', url='https://dartsnews.com/', pages=['https://dartsnews.com/']),
    dict(id='dartsnerd', name='Darts Nerd', format='Média', url='https://www.darts-nerd.com/fr', pages=['https://www.darts-nerd.com/fr', 'https://www.darts-nerd.com/fr/news']),
]


def clean(value):
    return ' '.join(value.split()).strip()


def https(value, base):
    url = urlsplit(urljoin(base, value or ''))
    return urlunsplit((url.scheme, url.netloc, url.path, url.query, '')) if url.scheme == 'https' and url.hostname and not url.username else ''


def same_host(url, base):
    a,b=urlsplit(url).hostname.removeprefix('www.'),urlsplit(base).hostname.removeprefix('www.')
    return a==b or (a in {'pdc.tv','help.pdc.tv','tv.pdc.tv'} and b in {'pdc.tv','help.pdc.tv','tv.pdc.tv'})


def date(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except (ValueError, TypeError):
        try:
            parsed = parsedate_to_datetime(value)
        except (ValueError, TypeError, IndexError):
            return None
    if not parsed.tzinfo:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def fetch(url):
    request = Request(url, headers={'User-Agent':'SBC-News/1.0 (+https://barbutix.github.io/SBC/)', 'Accept-Language':'fr-FR,fr;q=0.9,en;q=0.7'})
    with urlopen(request, timeout=18) as response:
        body = response.read(6_000_001)
        if len(body) > 6_000_000:
            raise ValueError('Response too large')
        return body.decode('utf-8', errors='replace')


def item(title, url, base, published=None, image=None, kind='Actualité'):
    title, url = clean(title), https(url, base)
    if not 8 <= len(title) <= 400 or not url or not same_host(url, base):
        return None
    if urlsplit(base).hostname in {'help.pdc.tv','tv.pdc.tv'}:
        u=urlsplit(url);url=urlunsplit(('https','www.pdc.tv',u.path,u.query,''))
    return dict(title=title[:240], url=url, publishedAt=date(published), image=https(image, base) if image and '/emoji/' not in image else None, kind=kind)


def parse_feed(text, base):
    root = ET.fromstring(text)
    rows = []
    for node in root.iter():
        if node.tag.split('}')[-1] not in {'item', 'entry'}:
            continue
        values = {c.tag.split('}')[-1]: c for c in node}
        get = lambda key: ''.join(values[key].itertext()) if key in values else ''
        link = get('link')
        if not link and 'link' in values:
            link = values['link'].get('href', '')
        image = next((c.get('url') for c in node.iter() if c.tag.split('}')[-1] in {'thumbnail', 'content', 'enclosure'} and c.get('url') and (c.get('type', '').startswith('image') or c.tag.split('}')[-1] != 'enclosure')), None)
        if not image:
            markup = get('encoded') or get('description') or get('content')
            img = next(Document(markup).root.find(lambda n:n.tag=='img'), None)
            if img:
                image = img.attrs.get('src')
        row = item(get('title'), link, base, get('pubDate') or get('published') or get('updated'), image)
        if row:
            rows.append(row)
    return unique(rows)


def unique(rows):
    found = {}
    for row in rows:
        if row:
            if row['url'] not in found:
                found[row['url']] = row
            else:
                previous = found[row['url']]
                previous['image'] = previous['image'] or row['image']
                previous['publishedAt'] = previous['publishedAt'] or row['publishedAt']
    return sorted(found.values(), key=lambda row:row.get('publishedAt') or '', reverse=True)[:10]


def parse_html(text, source, base):
    root = Document(text).root
    rows = []
    # Standard structured publication metadata (also handles ItemList/@graph).
    def walk(value):
        if isinstance(value, list):
            for v in value:
                walk(v)
        elif isinstance(value, dict):
            types = value.get('@type', [])
            if isinstance(types, str):
                types = [types]
            if any(t in {'NewsArticle', 'Article', 'BlogPosting'} for t in types):
                image = value.get('image')
                if isinstance(image, list):
                    image = image[0] if image else None
                if isinstance(image, dict):
                    image = image.get('url')
                rows.append(item(value.get('headline') or value.get('name') or '', value.get('url') or '', base, value.get('datePublished'), image))
            for v in value.values():
                if isinstance(v, (list, dict)):
                    walk(v)
    for script in root.find(lambda n:n.tag=='script' and n.attrs.get('type')=='application/ld+json'):
        try:
            walk(json.loads(script.text()))
        except (ValueError, TypeError):
            pass
    for a in root.find(lambda n:n.tag=='a' and 'href' in n.attrs):
        url = https(a.attrs['href'], base)
        if not url or not same_host(url, base) or urlsplit(url).path.rstrip('/') == urlsplit(base).path.rstrip('/'):
            continue
        ancestors = []
        node = a.parent
        while node:
            ancestors.append(node)
            node = node.parent
        if any(n.tag in {'nav','footer','aside'} for n in ancestors):
            continue
        path = urlsplit(url).path
        if source['id']=='phoenix':
            if path.rstrip('/') not in {'/classements','/calendriers','/les-exploits-de-la-semaine','/coupe-phoenix','/finales-nationales','/palmares'}:
                continue
            title = clean(a.text())
            if len(title)<8:
                continue
            rows.append(item(title,url,base,kind='Résultats & calendriers'))
            continue
        heading = next(a.find(lambda n:n.tag in {'h1','h2','h3','h4'}),None)
        in_heading = next((n for n in ancestors[:2] if n.tag in {'h1','h2','h3','h4'}),None)
        in_article = any(n.tag=='article' for n in ancestors)
        allowed = {'pdc':r'^/news/.+', 'wdf':r'^/news/.+', 'idf':r'^/post/.+', 'dartsnerd':r'^/fr/news/.+', 'dartsnews':r'^/(pdc|wdf|darts-news|other)/.+'}
        if source['id'] in allowed:
            if not re.match(allowed[source['id']],path):
                continue
        elif not (heading or in_heading or in_article):
            continue
        if re.search(r'/(category|tag|author|page|wp-content|wp-json)/',path):
            continue
        title = (heading or in_heading or a).text()
        if not 12 <= len(clean(title)) <= 400 or clean(title).lower() in {'lire la suite','read more','voir plus','all news'}:
            continue
        box = a
        for parent in ancestors[:4]:
            if parent.tag in {'main','body','html'} or len(list(parent.find(lambda n:n.tag in {'h2','h3','h4'})))>2:
                break
            box = parent
            if parent.tag=='article':
                break
        img = next(box.find(lambda n:n.tag=='img'),None)
        time = next(box.find(lambda n:n.tag=='time' and n.attrs.get('datetime')),None)
        rows.append(item(title,url,base,time.attrs['datetime'] if time else None,(img.attrs.get('data-src') or img.attrs.get('src')) if img else None))
    feeds = [https(n.attrs.get('href'),base) for n in root.find(lambda n:n.tag=='link' and n.attrs.get('type') in {'application/rss+xml','application/atom+xml'})]
    return unique(rows), [url for url in feeds if url and same_host(url,base)][:2]


def enrich(row, getter):
    try:
        root = Document(getter(row['url'])).root
        meta = {n.attrs.get('property') or n.attrs.get('name'):n.attrs.get('content') for n in root.find(lambda n:n.tag=='meta')}
        return {**row,'publishedAt':row['publishedAt'] or date(meta.get('article:published_time')), 'image':row['image'] or (https(meta['og:image'],row['url']) if meta.get('og:image') else None)}
    except Exception:
        return row


def sitemap_news(source, getter):
    base=source['url']
    maps=[]
    try:
        robots=getter(urljoin(base,'/robots.txt'))
        maps=[https(value,base) for value in re.findall(r'(?im)^Sitemap:\s*(\S+)',robots)]
    except Exception:
        pass
    maps=[url for url in maps if url and same_host(url,base)] or [urljoin(base,'/sitemap.xml')]
    visited=set()
    urls={}
    while maps and len(visited)<6:
        url=maps.pop(0)
        if url in visited:
            continue
        visited.add(url)
        try:
            root=ET.fromstring(getter(url))
            children=[]
            for node in root:
                values={c.tag.split('}')[-1]:(c.text or '') for c in node}
                link=https(values.get('loc'),base)
                if not link or not same_host(link,base):
                    continue
                if node.tag.split('}')[-1]=='sitemap':
                    children.append(link)
                elif re.match(r'^/news/.+',urlsplit(link).path):
                    urls[link]=values.get('lastmod','')
            maps.extend(sorted(children,key=lambda x:'news' not in x)[:3])
        except Exception:
            continue
    def metadata(url):
        try:
            root=Document(getter(url)).root
            meta={n.attrs.get('property') or n.attrs.get('name'):n.attrs.get('content') for n in root.find(lambda n:n.tag=='meta')}
            title=meta.get('og:title')
            if not title:
                heading=next(root.find(lambda n:n.tag=='h1'),None)
                title=heading.text() if heading else ''
            generic=not title or title.strip().lower() in {'news','pdc','pdc darts'} or title.startswith('PDC Darts |')
            if generic:
                slug=urlsplit(url).path.rstrip('/').split('/')[-1]
                title=clean(re.sub(r'[-_]+',' ',unquote(slug))).capitalize()
            row=item(title,url,base,meta.get('article:published_time'),meta.get('og:image'))
            if row and generic:
                row['titleOrigin']='url'
            return row
        except Exception:
            return None
    selected=sorted(urls,key=lambda url:urls[url],reverse=True)[:10]
    with ThreadPoolExecutor(max_workers=3) as pool:
        return unique(list(pool.map(metadata,selected)))


def collect(source, previous, getter, stamp):
    rows, errors = [], []
    for page in source['pages']:
        try:
            candidates, feeds = parse_html(getter(page),source,page)
            rows.extend(candidates)
            for feed in feeds[:1]:
                try:
                    rows.extend(parse_feed(getter(feed),page))
                except Exception:
                    pass
            if len(unique(rows))>=10:
                break
        except Exception as error:
            errors.append(type(error).__name__)
    rows = unique(rows)
    if not rows and source['id']=='pdc':
        rows = sitemap_news(source,getter)
    meta = {k:v for k,v in source.items() if k!='pages'}
    if not rows:
        print(f"{source['id']}: no publications ({','.join(errors) or 'empty index'})")
        return {**meta,'updatedAt':previous.get('updatedAt'),'items':previous.get('items',[]),'error':True}
    # Images/dates from the index or feed are preferred; consult two article headers at most.
    old = {r['url']:r for r in previous.get('items',[])}
    budget = 2
    for i,row in enumerate(rows):
        prior = old.get(row['url'],{})
        row['publishedAt'] = row['publishedAt'] or prior.get('publishedAt')
        row['image'] = row['image'] or prior.get('image')
        if budget and row['kind']=='Actualité' and (not row['image'] or not row['publishedAt']):
            rows[i]=enrich(row,getter)
            budget-=1
    rows=unique(rows)
    print(f"{source['id']}: {len(rows)} publications; first={rows[0]['url']}")
    return {**meta,'updatedAt':stamp,'items':rows,'error':False}


def refresh(getter=fetch, output=ROOT/'site/news.json'):
    previous=json.loads(output.read_text()) if output.exists() else {}
    old={s['id']:s for s in previous.get('sources',[])}
    stamp=datetime.now(timezone.utc).isoformat().replace('+00:00','Z')
    with ThreadPoolExecutor(max_workers=3) as pool:
        sources=list(pool.map(lambda s:collect(s,old.get(s['id'],{}),getter,stamp),SOURCES))
    if all(s['error'] for s in sources):
        raise RuntimeError('No verified publications; keeping last good dataset')
    payload={'schema':1,'generatedAt':stamp,'sources':sources}
    output.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
    return payload


if __name__=='__main__':
    refresh()
