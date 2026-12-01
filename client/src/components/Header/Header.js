import React, { useContext } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { UserContext } from '../../App';
import './Header.css';
import { apiRequest } from '../../api';
import { useSettings } from '../../settings';
import { Select } from '../Fields/Fields';

// The shop's logo (Admin → Settings → General) or the lettermark built from its name.
export const BrandMark = ({ general }) => general.logoURL
    ? <img className="brand-logo" src={general.logoURL} alt="" />
    : <span className="brand-mark" aria-hidden="true">{(general.siteName || 'B').trim().charAt(0).toUpperCase()}</span>;

const Header = () => {
    const [loggedInUser, setLoggedInUser, , theme, setTheme] = useContext(UserContext);
    const { settings, t, currency, setCurrency, language, setLanguage } = useSettings();
    const { general, localization } = settings;
    const handleSignOut = async () => {
        try {
            try { await apiRequest('/auth/logout', { method: 'POST' }, loggedInUser); } catch (error) { console.warn('Session sign out could not be confirmed:', error.message); }
            window.localStorage.removeItem('bookaru_session');
            setLoggedInUser({});
        } catch (error) { console.error('Could not sign out:', error); }
    };

    return (
        <header className="site-header">
            <nav className="site-nav" aria-label="Main navigation">
                <Link className="brand" to="/" aria-label={`${general.siteName} home`}>
                    <BrandMark general={general} />
                    <span>{general.siteName}</span>
                </Link>
                <div className="nav-links">
                    <NavLink exact to="/home" activeClassName="nav-current">{t('nav.discover')}</NavLink>
                    <Link className="nav-collection" to="/home#book-collection" onClick={() => window.setTimeout(() => document.getElementById('book-collection')?.scrollIntoView({ behavior: 'smooth' }), 0)}>{t('nav.collection')}</Link>
                    {localization.currencies.length > 1 && <Select className="nav-select" aria-label={t('nav.currency')} value={currency.code} onChange={event => setCurrency(event.target.value)}>{localization.currencies.map(item => <option key={item.code} value={item.code}>{`${item.symbol} ${item.code}`}</option>)}</Select>}
                    {localization.languages.length > 1 && <Select className="nav-select" aria-label={t('nav.language')} value={language.code} onChange={event => setLanguage(event.target.value)}>{localization.languages.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</Select>}
                    <button className="theme-toggle" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}><span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span><span className="theme-toggle-label">{theme === 'dark' ? t('nav.light') : t('nav.dark')}</span></button>
                    {loggedInUser.email && <Link to="/orderPreview">{t('nav.myOrders')}</Link>}
                    {loggedInUser.role === 'admin' || loggedInUser.role === 'staff' ? <Link to="/admin/orders">{t('nav.teamDesk')}</Link> : null}
                    {loggedInUser.email ? (
                        <>
                            <span className="nav-user">{loggedInUser.displayName || loggedInUser.email}</span>
                            <button className="nav-action" type="button" onClick={handleSignOut}>{t('nav.signOut')}</button>
                        </>
                    ) : (
                        <Link className="nav-login" to="/login">{t('nav.signIn')}</Link>
                    )}
                </div>
            </nav>
        </header>
    );
};

export default Header;
