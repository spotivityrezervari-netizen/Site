/* Public structured data (schema.org JSON-LD) shared by the browser and the
 * static page generator. The generator decides every route; this module only
 * validates them and describes the visible page: breadcrumbs, places, FAQ and
 * articles repeat text that is shown on the page, never anything hidden. */
(function(root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.SpotivitySeoData = factory();
})(typeof window === 'object' ? window : globalThis, function() {
    'use strict';
    const roots = Object.freeze([
        'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/',
        'https://spotivity.ro/'
    ]);
    const languages = Object.freeze(['ro', 'hu', 'en']);
    const homeTitle = 'Spotivity — Terenuri și baze sportive, rezervare online';
    const catalogTitle = 'Terenuri de sport – Rezervări online | Spotivity';
    const logoPath = 'assets/imagini/spotivity-256.webp';
    const instagram = 'https://www.instagram.com/spotivity.ro/';
    const text = value => typeof value === 'string' ? value.trim() : '';
    const reference = id => ({ '@id': id });
    const kinds = ['home', 'catalog', 'sport', 'city', 'city-sport', 'court', 'base', 'blog', 'article', 'about'];
    function route(value) {
        if (typeof value !== 'string' || value.length > 300 || !/^(?:[a-z0-9-]+\/)*$/.test(value) || value.includes('//')) throw new TypeError('Invalid structured data route.');
        return value;
    }
    function image(value) {
        const url = text(value);
        if (!url) return '';
        if (!/^https:\/\/(?:spotivity\.ro|spotivityrezervari-netizen\.github\.io|ndubcdwohqzgxpuiowye\.supabase\.co)\/[^\s"<>]*$/.test(url)) throw new TypeError('Structured data images must be reviewed public URLs.');
        return url;
    }
    function place(details, url) {
        if (!details || !text(details.name) || !text(details.city)) throw new TypeError('Structured data places require a public name and city.');
        const result = { '@type': details.type === 'base' ? 'SportsActivityLocation' : 'Place', '@id': url + '#place', name: text(details.name), url,
            address: { '@type': 'PostalAddress', addressLocality: text(details.city), addressCountry: 'RO' } };
        if (text(details.description)) result.description = text(details.description).slice(0, 2000);
        const images = (Array.isArray(details.images) ? details.images : []).map(image).filter(Boolean);
        if (images.length) result.image = images.length === 1 ? images[0] : images;
        const features = (Array.isArray(details.features) ? details.features : []).map(text).filter(Boolean);
        if (features.length) result.amenityFeature = features.map(name => ({ '@type': 'LocationFeatureSpecification', name, value: true }));
        return result;
    }
    // options: { baseUrl, kind, lang, route, title, crumbs: [{ name, route }], place, containedIn, faq, article }
    function graphFor(options) {
        if (!options || !roots.includes(options.baseUrl)) throw new TypeError('Unreviewed structured data deployment origin.');
        const { baseUrl, kind } = options;
        if (!kinds.includes(kind)) throw new TypeError('Unknown structured data page kind.');
        const lang = languages.includes(options.lang) ? options.lang : 'ro';
        const canonical = new URL(route(options.route ?? ''), baseUrl).href;
        const organizationId = baseUrl + '#organization', websiteId = baseUrl + '#website';
        const page = { '@type': ['catalog', 'sport', 'city', 'city-sport', 'blog'].includes(kind) ? 'CollectionPage' : kind === 'about' ? 'AboutPage' : 'WebPage',
            '@id': canonical + '#webpage', url: canonical, name: text(options.title) || (kind === 'home' ? homeTitle : 'Spotivity'), inLanguage: lang, isPartOf: reference(websiteId) };
        const graph = [
            { '@type': 'Organization', '@id': organizationId, name: 'Spotivity', url: baseUrl, sameAs: [instagram],
                logo: { '@type': 'ImageObject', url: new URL(logoPath, baseUrl).href, width: 256, height: 256 } },
            { '@type': 'WebSite', '@id': websiteId, url: baseUrl, name: 'Spotivity', inLanguage: languages, publisher: reference(organizationId) },
            page
        ];
        const crumbs = Array.isArray(options.crumbs) ? options.crumbs : [];
        if (kind !== 'home' && crumbs.length) {
            const items = crumbs.map(crumb => ({ name: text(crumb?.name), item: new URL(route(crumb?.route ?? ''), baseUrl).href }));
            if (items.some(item => !item.name)) throw new TypeError('Structured data breadcrumbs require visible names.');
            const breadcrumbId = canonical + '#breadcrumb';
            page.breadcrumb = reference(breadcrumbId);
            graph.push({ '@type': 'BreadcrumbList', '@id': breadcrumbId, itemListElement: items.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })) });
        }
        if (kind === 'court' || kind === 'base') {
            const main = place({ ...options.place, type: kind }, canonical);
            page.mainEntity = reference(main['@id']);
            graph.push(main);
            if (options.containedIn) {
                const containerUrl = new URL(route(options.containedIn.route), baseUrl).href;
                main.containedInPlace = reference(containerUrl + '#place');
                if (text(options.containedIn.name)) graph.push(place({ ...options.containedIn, type: 'base' }, containerUrl));
            }
        }
        if (kind === 'article' && options.article) {
            const article = options.article;
            if (!text(article.headline) || !/^\d{4}-\d{2}-\d{2}$/.test(article.published || '')) throw new TypeError('Articles need a headline and a publication date.');
            const entry = { '@type': 'Article', '@id': canonical + '#article', headline: text(article.headline).slice(0, 110), inLanguage: lang,
                datePublished: article.published, dateModified: /^\d{4}-\d{2}-\d{2}$/.test(article.modified || '') ? article.modified : article.published,
                author: reference(organizationId), publisher: reference(organizationId), mainEntityOfPage: reference(page['@id']) };
            if (text(article.description)) entry.description = text(article.description);
            if (image(article.image)) entry.image = image(article.image);
            page.mainEntity = reference(entry['@id']);
            graph.push(entry);
        }
        // Questions and answers must be the same text that is visible on the page.
        if (Array.isArray(options.faq) && options.faq.length) {
            const questions = options.faq.map(item => ({ question: text(item?.question), answer: text(item?.answer) }));
            if (questions.some(item => !item.question || !item.answer)) throw new TypeError('Structured data FAQ requires visible questions and answers.');
            graph.push({ '@type': 'FAQPage', '@id': canonical + '#faq', url: canonical, inLanguage: lang,
                mainEntity: questions.map(item => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) });
        }
        return { '@context': 'https://schema.org', '@graph': graph };
    }
    function serialize(graph) {
        return JSON.stringify(graph).replace(/[<&\u2028\u2029]/g, character => ({ '<': '\\u003c', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' }[character]));
    }
    function script(graph) {
        return `<script id="spotivity-seo-data" type="application/ld+json">${serialize(graph)}</script>`;
    }
    return Object.freeze({ graphFor, serialize, script, catalogTitle, homeTitle, roots });
});
