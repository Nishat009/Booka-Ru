import React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Book from '../Book/Book';
import BookCover, { getCoverSources } from '../Book/BookCover';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api';
import { Select } from '../Fields/Fields';
import { sortCategories } from '../../categories';
import { useSettings } from '../../settings';
import { BrandMark } from '../Header/Header';
import PromoModal from '../PromoModal/PromoModal';
import './Home.css';

// Default map: OpenStreetMap centred on Dhaka. With a Google Maps key (Admin → Settings → Integrations, or
// REACT_APP_GOOGLE_MAPS_API_KEY) the map shows the shop address from Admin → Settings → General instead.
const dhakaMapUrl = 'https://www.openstreetmap.org/export/embed.html?bbox=90.3625%2C23.7803%2C90.4625%2C23.8403&layer=mapnik&marker=23.8103%2C90.4125';
const mapsKeyFromBuild = process.env.REACT_APP_GOOGLE_MAPS_API_KEY;

const Home = () => {
    const { settings, t } = useSettings();
    const { general, integrations } = settings;
    const mapsKey = integrations.googleMapsApiKey || mapsKeyFromBuild;
    const place = encodeURIComponent(general.address || 'Dhaka, Bangladesh');
    const googleMapsEmbedUrl = mapsKey ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(mapsKey)}&q=${place}` : null;
    const mapLink = `https://www.google.com/maps/search/?api=1&query=${place}`;
    const [books, setBooks] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');
    const [filters, setFilters] = useState({ q: '', category: '', genre: '', language: '' });
    const [reviews, setReviews] = useState([]);
    const [showAllBooks, setShowAllBooks] = useState(false);
    const [featuredIndex, setFeaturedIndex] = useState(0);
    const [slideshowPaused, setSlideshowPaused] = useState(false);
    const [slideshowInteracting, setSlideshowInteracting] = useState(false);
    const storefrontRef = useRef(null);
    const featuredCount = Math.min(5, books.length);

    useEffect(() => {
        if (featuredCount < 2 || slideshowPaused || slideshowInteracting || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const timer = window.setInterval(() => setFeaturedIndex(current => (current + 1) % featuredCount), 5000);
        return () => window.clearInterval(timer);
    }, [featuredCount, slideshowPaused, slideshowInteracting]);

    useEffect(() => {
        if (!window.IntersectionObserver) return;
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        storefrontRef.current.querySelectorAll('.shelf-section, .collection-section, .reviews-section, .location-section, .category-shelf').forEach(section => {
            section.classList.add('scroll-reveal');
            observer.observe(section);
        });
        return () => observer.disconnect();
    }, [isLoading, books.length]);

    useEffect(() => {
        const controller = new AbortController();
        apiRequest('/books', { signal: controller.signal }).then(({ data }) => {
            if (!Array.isArray(data)) throw new Error('The book collection response was invalid.');
            setBooks(data); setError('');
        }).catch(loadError => {
            if (loadError.name !== 'AbortError') setError('We could not load the books. Please check the API connection and try again.');
        }).finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
        apiRequest('/reviews').then(({ data }) => setReviews(Array.isArray(data) ? data : [])).catch(() => setReviews([]));
        return () => controller.abort();
    }, []);

    const options = useMemo(() => ({
        category: sortCategories(new Set(books.map(book => book.category).filter(Boolean))),
        genre: [...new Set(books.map(book => book.genre).filter(Boolean))],
        language: [...new Set(books.map(book => book.language).filter(Boolean))]
    }), [books]);
    const visibleBooks = books.filter(book => (!filters.q || `${book.name} ${book.author || ''} ${book.description || ''}`.toLowerCase().includes(filters.q.toLowerCase())) && (!filters.category || book.category === filters.category) && (!filters.genre || book.genre === filters.genre) && (!filters.language || book.language === filters.language));
    const hasActiveFilters = Object.values(filters).some(Boolean);
    const displayedBooks = hasActiveFilters || showAllBooks ? visibleBooks : visibleBooks.slice(0, 10);
    const featuredBooks = [...books]
        .filter(book => !book.seedKey?.startsWith('demo-') && !/\bdemo\b/i.test(`${book.name || ''} ${book.author || ''}`) && !/^\d{10,}$/.test(String(book.name || '').trim()))
        .sort((a, b) => Number(Boolean(getCoverSources(b)[0]?.includes("/covers/"))) - Number(Boolean(getCoverSources(a)[0]?.includes("/covers/"))))
        .slice(0, 5);
    const newArrivals = books.map((book, index) => ({ book, index })).sort((a, b) => (Date.parse(b.book.createdAt) || 0) - (Date.parse(a.book.createdAt) || 0) || b.index - a.index).slice(0, 4).map(item => item.book);
    const categoryShelves = options.category.slice(0, 3).map(category => ({ category, books: books.filter(book => book.category === category).slice(0, 4) })).filter(shelf => shelf.books.length);
    const moveFeatured = direction => setFeaturedIndex(current => (current + direction + featuredBooks.length) % (featuredBooks.length || 1));

    return <div className="storefront" ref={storefrontRef}>
        <PromoModal />
        <section className="hero">
            <div className="hero-copy"><p className="eyebrow">{t('home.eyebrow')}</p><h1>{t('home.title1')}<br /><em>{t('home.title2')}</em></h1><p className="hero-description">{t('home.description')}</p><a className="primary-button" href="#book-collection">{t('home.explore')} <span aria-hidden="true">→</span></a><div className="hero-actions"><Link to="/login" className="hero-account-link">{t('home.account')} <span aria-hidden="true">↗</span></Link></div></div>
            <div className="hero-art" role="region" aria-roledescription="carousel" aria-label="Featured books" onMouseEnter={() => setSlideshowInteracting(true)} onMouseLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setSlideshowInteracting(false); }} onFocusCapture={() => setSlideshowInteracting(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(":hover")) setSlideshowInteracting(false); }}><div className="featured-shelf-top"><span>On the reading table</span><span>CURATED FOR YOU</span></div>
                {featuredBooks.length > 0 ? <><div className="featured-book-stage">{featuredBooks.map((book, index) => <article key={book._id} aria-hidden={index !== featuredIndex} className={`featured-book featured-book-${(index - featuredIndex + featuredBooks.length) % featuredBooks.length}`}><div className="featured-book-cover"><span className="cover-spine" aria-hidden="true" /><BookCover book={book} featured /></div><div className="featured-book-meta"><span>{book.category || book.genre || 'A good read'}</span><strong>{book.name}</strong><small>{t('book.by', { author: book.author || t('book.unknownAuthor') })}</small><Link tabIndex={index === featuredIndex ? 0 : -1} to={`/checkOut/${book._id}`}>Discover this book <span aria-hidden="true">↗</span></Link></div></article>)}</div><div className="featured-controls"><span>{String(featuredIndex + 1).padStart(2, '0')} <i>/</i> {String(featuredBooks.length).padStart(2, '0')}</span><div><button className="slideshow-pause" aria-label={slideshowPaused ? "Play slideshow" : "Pause slideshow"} onClick={() => setSlideshowPaused(current => !current)}>{slideshowPaused ? "Play" : "Pause"}</button><button aria-label="Previous featured book" onClick={() => moveFeatured(-1)}>←</button><button aria-label="Next featured book" onClick={() => moveFeatured(1)}>→</button></div></div></> : <div className="featured-empty">{isLoading ? 'Setting the reading table…' : 'A good book is waiting to be discovered.'}</div>}
                <span className="hero-art-caption">A little magic on every shelf</span></div>
        </section>
        <div className="store-values" aria-label="Our collection"><span><b>01</b> {t('home.value1')}</span><span><b>02</b> {t('home.value2')}</span><span><b>03</b> {t('home.value3')}</span></div>
        {!isLoading && !error && newArrivals.length > 0 && <section className="shelf-section" aria-labelledby="new-arrivals-title"><div className="shelf-heading"><div><p className="eyebrow">{t('home.newEyebrow')}</p><h2 id="new-arrivals-title">{t('home.newTitle')}</h2></div><a href="#book-collection">{t('home.browseAll')} ↗</a></div><div className="shelf-grid">{newArrivals.map(book => <Book key={`arrival-${book._id}`} book={book} badge={t('home.justArrived')} />)}</div></section>}
        <section className="collection-section" id="book-collection"><div className="section-heading"><div><p className="eyebrow">{t('home.shelfEyebrow')}</p><h2>{t('home.shelfTitle')}</h2></div><span className="collection-count">{t('home.count', { count: visibleBooks.length })}</span></div>
            {options.category.length > 0 && <div className="category-tabs" aria-label="Browse by category"><button type="button" className={!filters.category ? 'active' : ''} aria-pressed={!filters.category} onClick={() => setFilters(current => ({ ...current, category: '' }))}>{t('home.allStories')}</button>{options.category.map(category => <button type="button" key={category} className={filters.category === category ? 'active' : ''} aria-pressed={filters.category === category} onClick={() => setFilters(current => ({ ...current, category }))}>{category}<span>{books.filter(book => book.category === category).length}</span></button>)}</div>}
            <div className="book-filters" aria-label="Filter books"><input aria-label="Search books" placeholder={t('home.search')} value={filters.q} onChange={event => setFilters(current => ({ ...current, q: event.target.value }))} />{['category', 'genre', 'language'].map(key => <Select aria-label={`Filter by ${key}`} key={key} value={filters[key]} onChange={event => setFilters(current => ({ ...current, [key]: event.target.value }))}><option value="">{{ category: t('home.allCategories'), genre: t('home.allGenres'), language: t('home.allLanguages') }[key]}</option>{options[key].map(value => <option key={value}>{value}</option>)}</Select>)}</div>
            {isLoading && <p className="collection-message" role="status">{t('home.loading')}</p>}{error && <p className="collection-message collection-error" role="alert">{error}</p>}{!isLoading && !error && books.length === 0 && <p className="collection-message">{t('home.empty')}</p>}
            {!isLoading && !error && books.length > 0 && <>{!hasActiveFilters && categoryShelves.map(shelf => <section className="category-shelf" key={shelf.category}><div className="shelf-heading"><div><p className="eyebrow">{t('home.exploreCategory')}</p><h3>{shelf.category}</h3></div><button type="button" onClick={() => { setFilters(current => ({ ...current, category: shelf.category })); document.getElementById('book-collection')?.scrollIntoView({ behavior: 'smooth' }); }}>{t('home.seeShelf')} →</button></div><div className="shelf-grid">{shelf.books.map(book => <Book key={`${shelf.category}-${book._id}`} book={book} />)}</div></section>)}{visibleBooks.length === 0 && <p className="collection-message">{t('home.noMatch')}</p>}<div className="catalog-label"><p className="eyebrow">{t('home.findPlace')}</p><h3>{filters.category || t('home.complete')}</h3>{hasActiveFilters && <button type="button" onClick={() => setFilters({ q: "", category: "", genre: "", language: "" })}>{t('home.clearFilters')}</button>}</div><div className="book-grid">{displayedBooks.map(book => <Book key={book._id} book={book} />)}</div>{!hasActiveFilters && visibleBooks.length > 10 && <button className="show-books-button" type="button" onClick={() => setShowAllBooks(current => !current)}>{showAllBooks ? t('home.showFewer') : t('home.showAll', { count: visibleBooks.length })}</button>}</>}
        </section>
        <section className="reviews-section"><div className="review-heading"><p className="eyebrow">{t('home.reviewsEyebrow')}</p><h2>{t('home.reviewsTitle')}</h2><p className="review-intro">{t('home.reviewsIntro')}</p></div>{reviews.length ? <div className="reviews-grid">{reviews.slice(0, 3).map((review) => <article className="reader-review" key={review._id}><span className="review-number" aria-hidden="true">&ldquo;</span><span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(Math.max(0, Math.min(5, Math.round(Number(review.rating) || 0))))}{'☆'.repeat(5 - Math.max(0, Math.min(5, Math.round(Number(review.rating) || 0))))}</span><p>“{review.text}”</p><div className="review-reader"><span>{(review.name || 'R').charAt(0).toUpperCase()}</span><strong>{review.name}</strong><small>{t('home.reader')}</small></div></article>)}</div> : <p className="collection-message">{t('home.reviewsSoon')}</p>}</section>
        <section className="location-section" aria-labelledby="location-title"><div className="location-copy"><p className="eyebrow">{t('home.mapEyebrow')}</p><h2 id="location-title">{t('home.mapTitle')}</h2><p>{general.address}</p>{(general.supportPhone || general.supportEmail) && <p>{[general.supportPhone, general.supportEmail].filter(Boolean).join(' · ')}</p>}<a className="map-link" href={mapLink} target="_blank" rel="noreferrer">{t('home.openMap')} <span aria-hidden="true">↗</span></a></div><div className="map-frame"><iframe title="OpenStreetMap centered on Dhaka city" src={googleMapsEmbedUrl || dhakaMapUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" /></div></section>
        <footer className="store-footer">
            <div className="footer-inner">
                <div className="footer-brand"><BrandMark general={general} /><div><strong>{general.siteName}</strong><p>{general.tagline}</p></div></div>
                <nav className="footer-links" aria-label="Footer"><a href="#book-collection">{t('nav.collection')}</a><Link to="/orderPreview">{t('nav.myOrders')}</Link><a href={mapLink} target="_blank" rel="noreferrer">{t('home.mapEyebrow')}</a>{[['facebookURL', 'Facebook'], ['instagramURL', 'Instagram'], ['youtubeURL', 'YouTube']].filter(([key]) => integrations[key]).map(([key, label]) => <a key={key} href={integrations[key]} target="_blank" rel="noreferrer">{label}</a>)}</nav>
            </div>
            <p className="footer-meta">© {new Date().getFullYear()} {general.siteName} <span>·</span> {general.tagline}</p>
        </footer>
    </div>;
};
export default Home;
