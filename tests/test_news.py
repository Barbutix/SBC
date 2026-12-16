import json
from pathlib import Path
import tempfile
import unittest
from scripts.refresh_news import SOURCES, parse_html, parse_feed, collect, date

class NewsTests(unittest.TestCase):
    def test_only_article_links_from_the_source_are_collected(self):
        page='''<nav><h2><a href="/news/menu">Navigation</a></h2></nav><article><img src="/image.jpg"><h2><a href="/news/2026/finale">La finale du championnat</a></h2><time datetime="2026-12-16T18:00:00Z">Date</time></article><h2><a href="https://evil.test/news/fake">Un article externe</a></h2><h2><a href="javascript:alert(1)">Faux lien dangereux</a></h2>'''
        rows,_=parse_html(page,SOURCES[1],'https://www.pdc.tv/news')
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['title'],'La finale du championnat')
        self.assertEqual(rows[0]['image'],'https://www.pdc.tv/image.jpg')
        self.assertEqual(rows[0]['publishedAt'],'2026-12-16T18:00:00Z')

    def test_rss_is_deduplicated_and_never_uses_collection_time_as_publication_date(self):
        xml='''<rss><channel><item><title>Le championnat national</title><link>https://www.ffdarts.fr/championnat/</link><pubDate>Wed, 16 Dec 2026 10:00:00 +0000</pubDate></item><item><title>Le championnat national</title><link>https://www.ffdarts.fr/championnat/</link></item><item><title>Une autre publication</title><link>https://www.ffdarts.fr/autre/</link></item></channel></rss>'''
        rows=parse_feed(xml,'https://www.ffdarts.fr/')
        self.assertEqual(len(rows),2)
        self.assertIsNone(rows[1]['publishedAt'])
        self.assertIsNone(date(None))

    def test_feed_discovery_stays_with_the_publisher(self):
        _,feeds=parse_html('<link type="application/rss+xml" href="/feed/"><link type="application/rss+xml" href="https://evil.test/feed">',SOURCES[0],SOURCES[0]['url'])
        self.assertEqual(feeds,['https://www.ffdarts.fr/feed/'])

    def test_failed_collection_preserves_last_good_items_and_their_date(self):
        old={'items':[{'title':'Ancienne publication','url':'https://dartsnews.com/pdc/article'}],'updatedAt':'2026-12-15T00:00:00Z'}
        row=collect(SOURCES[5],old,lambda _: (_ for _ in ()).throw(TimeoutError()),'2026-12-16T00:00:00Z')
        self.assertTrue(row['error'])
        self.assertEqual(row['items'],old['items'])
        self.assertEqual(row['updatedAt'],old['updatedAt'])

if __name__=='__main__':
    unittest.main()
