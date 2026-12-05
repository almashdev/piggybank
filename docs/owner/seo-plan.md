---
name: SEO plan for PiggyBank
description: Full SEO plan for Non-KYC crypto card, online: keywords, page types, schema, links, calendar, backlinks, tracking
---
# PiggyBank SEO plan (Dec 5, 2026)

Owner ask (the owner, Dec 5): every Almash build needs an extremely thorough SEO plan like CarmaCars. This is PiggyBank (piggybank.cards), Non-KYC crypto card, online. Almash REQ-070 and REQ-071.
Method: copy the CarmaCars system (docs: /mnt/project-files/seo/almash-brand-gap-matrix.md), real data only, no invented facts, no invented search volumes. Volumes come from Search Console after Connect; until then the order below uses page-type reach, not guesses.

## 1. Goal and measure
- Goal: every indexable page type below live, indexed and linked, then growth by query data.
- Measures (daily, from the Search Console sync on /admin/seo or /staff/seo): indexed pages vs sitemap pages, impressions, clicks, average position, coverage issues, pages with zero impressions after 28 days.
- Weekly: rewrite candidates (impressions over 100, position 8 to 20) get a text and title rewrite.

## 2. Page families (current state)
- spend/[coin]/[network]
- compare/[slug]
- alternatives/[slug]
- fees
- reviews
- status
- transparency
- guide
- Place x term pages: none: online product, no local pages (N/A: online.).
- Place facts gate: pages are indexable only when the place has population and coordinates from GeoNames (CC BY 4.0). The place-facts workflow fills them; sandbox cannot reach GeoNames, so it runs on GitHub.
- Counts: exact page count is read from the production build with the kit SEO audit (`almash-seo-audit`) after each release and written into docs/knowledge-base.md. Formula: terms x places that pass the facts gate, plus entity, guide and hub pages.

## 3. Keyword map (by intent, patterns only)
- non-KYC crypto card
- crypto debit card without KYC
- spend [coin] with a card
- [competitor] alternative
- [competitor] vs piggybank
Rules: one primary query per page, unique title (20 to 60 characters) and description (70 to 160), one h1, positive plain wording, copy-lint clean.

## 4. Structured data
Organization and WebSite on every page; Breadcrumb on every inner page; FAQPage where a page has a real FAQ; the page type (Service, Product with Offer only with a current price, Article, LocalBusiness only where the business is local). Review and rating markup only from real, traceable reviews.

## 5. Internal links
- Related links (kit relatedLinks): each place page links to its place hub, 4 nearby places and its sibling terms; each hub links to its pages and back; guides link to the pages they explain.
- Footer hub bands for each family, like CarmaCars. Every page within 3 clicks of home; orphan audit in CI.

## 6. Content (depth, guides, comparisons)
- Depth sections from real data per page (logistics, nearby places, requirements, costs, FAQ), written by the server's own model from facts only, then reviewed.
- Guides and comparison pages only where the topic fits; no claims without a source.
- Languages: No French: copy must not make claims about anonymity from the law, and the issuer agreement covers the English listing only; revisit with the issuer.

## 7. Content calendar
- Week 1: Search Console sync connected, sitemap submitted, IndexNow on; place facts filled; audit baseline recorded.
- Week 2: related links and footer bands live; depth sections for the top page family.
- Week 3: guides and comparison pages (first 5); review page if real reviews exist.
- Week 4 and after: 5 new pages a week from query data; rewrite candidates every Monday; monthly orphan and coverage audit.

## 8. Backlinks
- Own network first: link from each Almash brand where it fits the reader (never from CarmaCars material to other businesses).
- Real profiles: Google Business Profile where the business is local, industry directories, partner and supplier pages, press releases for real launches.
- No bought links. Track in a backlink tracker like /mnt/project-files/seo/backlink-tracker.md.

## 9. Technical
Sitemaps by family with honest lastmod, 50,000 URL split, IndexNow on change, robots closes portals and /api, llms.txt served, missing URL answers 404, Core Web Vitals budget LCP under 2.5 s, Lighthouse in CI.

## 10. Owner and launch steps
Search Console connect (Admin presses Connect after the Google client is on the server), site verified in Search Console, domain live on the Almash server (deploy by the port thread).

## 11. Full grid (the owner, Dec 5: billions of pages, every neighbourhood; REQ-071)

Place dimension, shared: every Canadian neighbourhood and city from real sources (GeoNames, OpenStreetMap place=neighbourhood and suburb, census areas), every state and province in the world, marked coming soon (no invented service claims, no facts we do not have) where the brand does not serve it.
Delivery, like CarmaCars: pages render on demand from data, the sitemap is an index of files by family (50,000 URLs each), IndexNow on change, and the long-tail gate keeps only pages with real facts indexable. Count = product of the dimensions below; the page-count query and the audit write the real number into docs/knowledge-base.md.

- Online product, so the place dimension is country and state of the cardholder (spend rules, availability marked coming soon where the issuer does not serve it).
- Grid: coin x network x merchant category x country (every country and state) x use case (travel, online shopping, subscriptions, ATM, daily spend).
- Comparisons: every competing card x PiggyBank, coin vs coin for spending, network vs network fees. Claims only from the issuer agreement; no anonymity promises.
