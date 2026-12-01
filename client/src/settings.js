import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest } from './api';
import { translate } from './i18n';

// Public shop settings from GET /settings/public (Admin → Settings). Until they load — or if the API
// is unreachable — the storefront uses these defaults, which match the server's.
export const FALLBACK_SETTINGS = {
    general: { siteName: 'Booka-Ru', tagline: 'Stories for every season', logoURL: '', faviconURL: '', primaryColor: '#68283b', accentColor: '#c9344b', siteURL: '', supportEmail: '', supportPhone: '', address: 'Dhaka, Bangladesh', deliveryFee: 0, freeDeliveryOver: 0 },
    localization: {
        baseCurrency: 'BDT', defaultCurrency: 'BDT',
        currencies: [{ code: 'BDT', symbol: '৳', rate: 1, decimals: 0 }, { code: 'USD', symbol: '$', rate: 0.0082, decimals: 2 }],
        defaultLanguage: 'en', languages: [{ code: 'en', name: 'English', dir: 'ltr' }, { code: 'bn', name: 'বাংলা', dir: 'ltr' }], translations: {}
    },
    integrations: { googleAnalyticsId: '', facebookPixelId: '', googleMapsApiKey: '', whatsappNumber: '', facebookURL: '', instagramURL: '', youtubeURL: '' },
    payments: { cod: { enabled: true }, bkash: { enabled: false }, nagad: { enabled: false }, stripe: { enabled: false }, sslcommerz: { enabled: false } }
};
const DEFAULT_COLORS = { primary: '#68283b', accent: '#c9344b' };

const SettingsContext = createContext(null);
const readPref = key => { try { return window.localStorage.getItem(key) || ''; } catch (error) { return ''; } };
const writePref = (key, value) => { try { window.localStorage.setItem(key, value); } catch (error) { /* storage unavailable */ } };

const merge = data => ({
    general: { ...FALLBACK_SETTINGS.general, ...data.general },
    localization: { ...FALLBACK_SETTINGS.localization, ...data.localization },
    integrations: { ...FALLBACK_SETTINGS.integrations, ...data.integrations },
    payments: { ...FALLBACK_SETTINGS.payments, ...data.payments }
});

function addScript(id, attributes, code) {
    if (document.getElementById(id)) return;
    const script = document.createElement('script');
    script.id = id;
    Object.assign(script, attributes);
    if (code) script.text = code;
    document.head.appendChild(script);
}

function useBranding({ general, integrations }, language) {
    useEffect(() => { document.title = general.tagline ? `${general.siteName} · ${general.tagline}` : general.siteName; }, [general.siteName, general.tagline]);
    useEffect(() => {
        if (!general.faviconURL) return;
        let link = document.querySelector("link[rel='icon']");
        if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
        link.href = general.faviconURL;
    }, [general.faviconURL]);
    useEffect(() => { document.documentElement.lang = language.code; document.documentElement.dir = language.dir || 'ltr'; }, [language.code, language.dir]);
    // Brand colours replace the theme's burgundy (primary) and cherry (accent), with lighter tints for dark mode.
    useEffect(() => {
        const primary = general.primaryColor, accent = general.accentColor;
        let style = document.getElementById('brand-colors');
        if (primary === DEFAULT_COLORS.primary && accent === DEFAULT_COLORS.accent) { style?.remove(); return; }
        if (!style) { style = document.createElement('style'); style.id = 'brand-colors'; document.head.appendChild(style); }
        style.textContent = `:root{--burgundy:${primary};--burgundy-deep:color-mix(in srgb,${primary} 72%,black);--cherry:${accent};--cherry-hover:color-mix(in srgb,${accent} 82%,black);--accent-soft:color-mix(in srgb,${accent} 14%,white)}`
            + `:root[data-theme='dark']{--burgundy:color-mix(in srgb,${primary} 45%,white);--burgundy-deep:color-mix(in srgb,${primary} 28%,white);--cherry:color-mix(in srgb,${accent} 78%,white);--cherry-hover:color-mix(in srgb,${accent} 60%,white);--accent-soft:color-mix(in srgb,${accent} 22%,#21191b)}`;
    }, [general.primaryColor, general.accentColor]);
    // Analytics tags load only when the shop owner adds their IDs.
    useEffect(() => {
        const id = integrations.googleAnalyticsId;
        if (!/^G-[A-Z0-9]+$/.test(id || '')) return;
        addScript('ga4-loader', { async: true, src: `https://www.googletagmanager.com/gtag/js?id=${id}` });
        addScript('ga4-init', {}, `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`);
    }, [integrations.googleAnalyticsId]);
    useEffect(() => {
        const id = integrations.facebookPixelId;
        if (!/^\d+$/.test(id || '')) return;
        addScript('meta-pixel', {}, `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');`);
    }, [integrations.facebookPixelId]);
}

export function SettingsProvider({ children }) {
    const [settings, setSettings] = useState(FALLBACK_SETTINGS);
    const [currencyCode, setCurrencyCode] = useState(() => readPref('bookaru_currency'));
    const [languageCode, setLanguageCode] = useState(() => readPref('bookaru_language'));
    const reload = useCallback(() => apiRequest('/settings/public')
        .then(({ data }) => { if (data && typeof data === 'object' && data.general) setSettings(merge(data)); })
        .catch(() => {}), []);
    useEffect(() => { reload(); }, [reload]);

    const { localization } = settings;
    const currency = localization.currencies.find(item => item.code === currencyCode) || localization.currencies.find(item => item.code === localization.defaultCurrency) || localization.currencies[0];
    const language = localization.languages.find(item => item.code === languageCode) || localization.languages.find(item => item.code === localization.defaultLanguage) || localization.languages[0];
    useBranding(settings, language);

    const value = useMemo(() => {
        const format = (amount, unit) => {
            const decimals = Number(unit.decimals) || 0;
            const converted = Number(amount || 0) * Number(unit.rate || 1);
            return `${unit.symbol || unit.code} ${converted.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
        };
        return {
            settings, reload, currency, language,
            setCurrency: code => { setCurrencyCode(code); writePref('bookaru_currency', code); },
            setLanguage: code => { setLanguageCode(code); writePref('bookaru_language', code); },
            // Prices are stored in the shop currency; money() shows them in the visitor's chosen currency.
            money: amount => format(amount, currency),
            // Orders keep the currency and rate they were placed with.
            orderMoney: (amount, order) => format(amount, order?.currency || { code: localization.baseCurrency, symbol: localization.baseCurrency, rate: 1, decimals: 0 }),
            t: (key, vars) => translate(language.code, localization.translations, key, { site: settings.general.siteName, ...vars })
        };
    }, [settings, reload, currency, language, localization]);

    return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
