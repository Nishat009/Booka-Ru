// Shop settings edited in the admin panel (Admin → Settings). Stored in the `settings` collection,
// one document per section: { _id: '<section>', value: {...}, updatedAt, updatedBy }.
// Secrets (SMTP password, gateway keys) are never sent back to the browser, and are encrypted at
// rest with AES-256-GCM when SETTINGS_SECRET is set in the server environment.
const crypto = require('crypto');

const SECTIONS = ['general', 'email', 'payments', 'localization', 'integrations'];
const PAYMENT_METHODS = ['cod', 'bkash', 'nagad', 'stripe', 'sslcommerz'];
const SECRET_PATHS = ['email.password', 'payments.stripe.secretKey', 'payments.sslcommerz.storePassword'];

const DEFAULTS = {
    general: {
        siteName: 'Booka-Ru', tagline: 'Stories for every season', logoURL: '', faviconURL: '',
        primaryColor: '#68283b', accentColor: '#c9344b', siteURL: '',
        supportEmail: '', supportPhone: '', address: 'Dhaka, Bangladesh', orderNotifyEmail: '',
        deliveryFee: 0, freeDeliveryOver: 0
    },
    email: { enabled: false, host: '', port: 587, secure: false, username: '', password: '', fromName: 'Booka-Ru', fromEmail: '', notifyCustomer: true, notifyShop: true },
    payments: {
        cod: { enabled: true },
        bkash: { enabled: false, number: '', accountType: 'Personal', instructions: '' },
        nagad: { enabled: false, number: '', accountType: 'Personal', instructions: '' },
        stripe: { enabled: false, publishableKey: '', secretKey: '' },
        sslcommerz: { enabled: false, storeId: '', storePassword: '', sandbox: true }
    },
    localization: {
        baseCurrency: 'BDT', defaultCurrency: 'BDT',
        currencies: [{ code: 'BDT', symbol: '৳', rate: 1, decimals: 0 }, { code: 'USD', symbol: '$', rate: 0.0082, decimals: 2 }],
        defaultLanguage: 'en',
        languages: [{ code: 'en', name: 'English', dir: 'ltr' }, { code: 'bn', name: 'বাংলা', dir: 'ltr' }],
        translations: {}
    },
    integrations: { googleAnalyticsId: '', facebookPixelId: '', googleMapsApiKey: '', whatsappNumber: '', facebookURL: '', instagramURL: '', youtubeURL: '' }
};

const clone = value => JSON.parse(JSON.stringify(value));
const getPath = (object, path) => path.split('.').reduce((node, key) => node?.[key], object);
const setPath = (object, path, value) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((node, key) => node[key], object)[last] = value; };
const err = (code, message, field) => ({ code, message, ...(field ? { field } : {}) });

// --- Encryption of secrets at rest -------------------------------------------------------
const keyOf = () => process.env.SETTINGS_SECRET ? crypto.createHash('sha256').update(process.env.SETTINGS_SECRET).digest() : null;
function seal(text) {
    const key = keyOf();
    if (!text || !key) return text;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
    return `enc:v1:${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${data.toString('hex')}`;
}
function unseal(text) {
    if (typeof text !== 'string' || !text.startsWith('enc:v1:')) return text || '';
    const key = keyOf();
    const [, , iv, tag, data] = text.split(':');
    try {
        if (!key) throw new Error('SETTINGS_SECRET is not set');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
        decipher.setAuthTag(Buffer.from(tag, 'hex'));
        return Buffer.concat([decipher.update(Buffer.from(data, 'hex')), decipher.final()]).toString('utf8');
    } catch (error) {
        console.error(`A saved settings secret could not be decrypted (${error.message}). Enter it again in Admin → Settings.`);
        return '';
    }
}

// Deep-merges stored values over the defaults so new fields always have a value.
function withDefaults(section, stored) {
    const merge = (base, extra) => {
        if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
        if (base && typeof base === 'object') {
            const out = { ...base };
            if (extra && typeof extra === 'object' && !Array.isArray(extra)) for (const [key, value] of Object.entries(extra)) out[key] = key in base ? merge(base[key], value) : value;
            return out;
        }
        return extra === undefined || extra === null ? base : extra;
    };
    return merge(clone(DEFAULTS[section]), stored || {});
}

// --- Validation and normalisation ---------------------------------------------------------
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const bool = value => value === true || value === 'true';
const num = value => (value === '' || value === null || value === undefined ? NaN : Number(value));
const isEmail = value => /^\S+@\S+\.\S+$/.test(value);
const isWebUrl = value => /^https?:\/\/[^\s]+$/i.test(value);
const isImage = value => /^(https?:\/\/|\/)[^\s]*$/i.test(value) || /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(value);
const IMAGE_MAX = 400 * 1024;

const validators = {
    general(input, errors) {
        const out = {
            siteName: text(input.siteName, 60), tagline: text(input.tagline, 120),
            logoURL: String(input.logoURL ?? '').trim(), faviconURL: String(input.faviconURL ?? '').trim(),
            primaryColor: text(input.primaryColor, 7).toLowerCase(), accentColor: text(input.accentColor, 7).toLowerCase(),
            siteURL: text(input.siteURL, 300).replace(/\/+$/, ''),
            supportEmail: text(input.supportEmail, 254).toLowerCase(), supportPhone: text(input.supportPhone, 40),
            address: text(input.address, 300), orderNotifyEmail: text(input.orderNotifyEmail, 254).toLowerCase(),
            deliveryFee: num(input.deliveryFee ?? 0), freeDeliveryOver: num(input.freeDeliveryOver ?? 0)
        };
        if (!out.siteName) errors.push(err('SITE_NAME_REQUIRED', 'Enter the shop name.', 'siteName'));
        for (const field of ['logoURL', 'faviconURL']) {
            if (out[field] && (!isImage(out[field]) || out[field].length > IMAGE_MAX)) errors.push(err('IMAGE_INVALID', 'Use an image URL (https://… or /file.png) or upload an image under 300 KB.', field));
        }
        for (const field of ['primaryColor', 'accentColor']) if (!/^#[0-9a-f]{6}$/.test(out[field])) errors.push(err('COLOR_INVALID', 'Choose a colour in #rrggbb format.', field));
        if (out.siteURL && !isWebUrl(out.siteURL)) errors.push(err('URL_INVALID', 'The shop address must start with http:// or https://.', 'siteURL'));
        for (const field of ['supportEmail', 'orderNotifyEmail']) if (out[field] && !isEmail(out[field])) errors.push(err('EMAIL_INVALID', 'Enter a valid email address.', field));
        for (const field of ['deliveryFee', 'freeDeliveryOver']) if (!Number.isFinite(out[field]) || out[field] < 0 || out[field] > 1e7) errors.push(err('AMOUNT_INVALID', 'Enter an amount of 0 or more.', field));
        return out;
    },
    email(input, errors) {
        const out = {
            enabled: bool(input.enabled), host: text(input.host, 200), port: num(input.port), secure: bool(input.secure),
            username: text(input.username, 200), password: String(input.password ?? ''), fromName: text(input.fromName, 80),
            fromEmail: text(input.fromEmail, 254).toLowerCase(), notifyCustomer: bool(input.notifyCustomer), notifyShop: bool(input.notifyShop)
        };
        if (!Number.isInteger(out.port) || out.port < 1 || out.port > 65535) errors.push(err('SMTP_PORT_INVALID', 'Enter an SMTP port between 1 and 65535 (usually 587 or 465).', 'port'));
        if (out.fromEmail && !isEmail(out.fromEmail)) errors.push(err('EMAIL_INVALID', 'Enter a valid sender email address.', 'fromEmail'));
        if (out.enabled && !out.host) errors.push(err('SMTP_HOST_REQUIRED', 'Enter the SMTP server host to turn on email.', 'host'));
        if (out.enabled && !out.fromEmail) errors.push(err('SMTP_FROM_REQUIRED', 'Enter the sender email address to turn on email.', 'fromEmail'));
        return out;
    },
    payments(input, errors) {
        const wallet = (method, label) => {
            const value = input[method] || {};
            const out = { enabled: bool(value.enabled), number: text(value.number, 20), accountType: ['Personal', 'Merchant', 'Agent'].includes(value.accountType) ? value.accountType : 'Personal', instructions: text(value.instructions, 400) };
            if (out.enabled && !/^\+?[0-9][0-9 -]{5,18}$/.test(out.number)) errors.push(err('WALLET_NUMBER_INVALID', `Enter the ${label} account number customers should pay to.`, `${method}.number`));
            return out;
        };
        const stripe = input.stripe || {}, ssl = input.sslcommerz || {};
        const out = {
            cod: { enabled: bool(input.cod?.enabled) },
            bkash: wallet('bkash', 'bKash'), nagad: wallet('nagad', 'Nagad'),
            stripe: { enabled: bool(stripe.enabled), publishableKey: text(stripe.publishableKey, 200), secretKey: String(stripe.secretKey ?? '').trim() },
            sslcommerz: { enabled: bool(ssl.enabled), storeId: text(ssl.storeId, 100), storePassword: String(ssl.storePassword ?? '').trim(), sandbox: bool(ssl.sandbox) }
        };
        if (out.stripe.publishableKey && !/^pk_(test|live)_/.test(out.stripe.publishableKey)) errors.push(err('STRIPE_KEY_INVALID', 'The Stripe publishable key starts with pk_test_ or pk_live_.', 'stripe.publishableKey'));
        if (out.stripe.secretKey && !/^(sk|rk)_(test|live)_/.test(out.stripe.secretKey)) errors.push(err('STRIPE_KEY_INVALID', 'The Stripe secret key starts with sk_test_ or sk_live_.', 'stripe.secretKey'));
        if (!PAYMENT_METHODS.some(method => out[method].enabled)) errors.push(err('PAYMENT_METHOD_REQUIRED', 'Turn on at least one payment method.'));
        return out;
    },
    localization(input, errors) {
        const currencies = (Array.isArray(input.currencies) ? input.currencies : []).slice(0, 20).map(item => ({
            code: text(item?.code, 3).toUpperCase(), symbol: text(item?.symbol, 5), rate: num(item?.rate), decimals: num(item?.decimals ?? 2)
        }));
        const languages = (Array.isArray(input.languages) ? input.languages : []).slice(0, 20).map(item => ({
            code: text(item?.code, 10).toLowerCase(), name: text(item?.name, 40), dir: item?.dir === 'rtl' ? 'rtl' : 'ltr'
        }));
        const out = { baseCurrency: text(input.baseCurrency, 3).toUpperCase(), defaultCurrency: text(input.defaultCurrency, 3).toUpperCase(), currencies, defaultLanguage: text(input.defaultLanguage, 10).toLowerCase(), languages, translations: {} };
        if (!currencies.length) errors.push(err('CURRENCY_REQUIRED', 'Add at least one currency.', 'currencies'));
        const seenCurrency = new Set();
        currencies.forEach((item, index) => {
            if (!/^[A-Z]{3}$/.test(item.code) || seenCurrency.has(item.code)) errors.push(err('CURRENCY_CODE_INVALID', `Currency ${index + 1}: use a unique three-letter code such as USD.`, `currencies.${index}.code`));
            if (!item.symbol) errors.push(err('CURRENCY_SYMBOL_REQUIRED', `Currency ${index + 1}: enter a symbol.`, `currencies.${index}.symbol`));
            if (!Number.isFinite(item.rate) || item.rate <= 0) errors.push(err('CURRENCY_RATE_INVALID', `Currency ${index + 1}: the exchange rate must be more than 0.`, `currencies.${index}.rate`));
            if (!Number.isInteger(item.decimals) || item.decimals < 0 || item.decimals > 3) errors.push(err('CURRENCY_DECIMALS_INVALID', `Currency ${index + 1}: decimals must be 0 to 3.`, `currencies.${index}.decimals`));
            seenCurrency.add(item.code);
        });
        const base = currencies.find(item => item.code === out.baseCurrency);
        if (!base) errors.push(err('BASE_CURRENCY_INVALID', 'Choose the shop currency from the list.', 'baseCurrency'));
        else base.rate = 1;
        if (!seenCurrency.has(out.defaultCurrency)) errors.push(err('DEFAULT_CURRENCY_INVALID', 'Choose the default currency from the list.', 'defaultCurrency'));
        if (!languages.length) errors.push(err('LANGUAGE_REQUIRED', 'Add at least one language.', 'languages'));
        const seenLanguage = new Set();
        languages.forEach((item, index) => {
            if (!/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(item.code) || seenLanguage.has(item.code)) errors.push(err('LANGUAGE_CODE_INVALID', `Language ${index + 1}: use a unique code such as en, bn or fr.`, `languages.${index}.code`));
            if (!item.name) errors.push(err('LANGUAGE_NAME_REQUIRED', `Language ${index + 1}: enter its name.`, `languages.${index}.name`));
            seenLanguage.add(item.code);
        });
        if (!seenLanguage.has(out.defaultLanguage)) errors.push(err('DEFAULT_LANGUAGE_INVALID', 'Choose the default language from the list.', 'defaultLanguage'));
        const translations = input.translations && typeof input.translations === 'object' ? input.translations : {};
        for (const code of seenLanguage) {
            const entries = Object.entries(translations[code] || {}).filter(([key, value]) => /^[a-z0-9_.]{1,60}$/i.test(key) && String(value ?? '').trim()).slice(0, 500);
            if (entries.length) out.translations[code] = Object.fromEntries(entries.map(([key, value]) => [key, String(value).slice(0, 500)]));
        }
        return out;
    },
    integrations(input, errors) {
        const out = {
            googleAnalyticsId: text(input.googleAnalyticsId, 20).toUpperCase(), facebookPixelId: text(input.facebookPixelId, 20),
            googleMapsApiKey: text(input.googleMapsApiKey, 100), whatsappNumber: text(input.whatsappNumber, 20).replace(/[\s()+-]/g, ''),
            facebookURL: text(input.facebookURL, 300), instagramURL: text(input.instagramURL, 300), youtubeURL: text(input.youtubeURL, 300)
        };
        if (out.googleAnalyticsId && !/^G-[A-Z0-9]{4,15}$/.test(out.googleAnalyticsId)) errors.push(err('ANALYTICS_ID_INVALID', 'The Google Analytics measurement ID looks like G-XXXXXXX.', 'googleAnalyticsId'));
        if (out.facebookPixelId && !/^\d{5,20}$/.test(out.facebookPixelId)) errors.push(err('PIXEL_ID_INVALID', 'The Meta Pixel ID is a number.', 'facebookPixelId'));
        if (out.googleMapsApiKey && !/^[A-Za-z0-9_-]{10,100}$/.test(out.googleMapsApiKey)) errors.push(err('MAPS_KEY_INVALID', 'The Google Maps API key has letters, numbers, - and _ only.', 'googleMapsApiKey'));
        if (out.whatsappNumber && !/^\d{6,15}$/.test(out.whatsappNumber)) errors.push(err('WHATSAPP_INVALID', 'Enter the WhatsApp number with country code, digits only (e.g. 8801XXXXXXXXX).', 'whatsappNumber'));
        for (const field of ['facebookURL', 'instagramURL', 'youtubeURL']) if (out[field] && !isWebUrl(out[field])) errors.push(err('URL_INVALID', 'Links must start with http:// or https://.', field));
        return out;
    }
};

// Validates one section. Empty secret fields keep the saved secret; `clearSecrets` lists paths to remove.
function normalise(section, input = {}, current = withDefaults(section), clearSecrets = []) {
    const errors = [];
    const value = validators[section](input || {}, errors);
    for (const path of SECRET_PATHS.filter(item => item.startsWith(`${section}.`))) {
        const local = path.slice(section.length + 1);
        if (clearSecrets.includes(path)) setPath(value, local, '');
        else if (!getPath(value, local)) setPath(value, local, getPath(current, local) || '');
    }
    if (section === 'email' && value.enabled && value.username && !value.password) errors.push(err('SMTP_PASSWORD_REQUIRED', 'Enter the SMTP password for this username.', 'password'));
    if (section === 'payments') {
        if (value.stripe.enabled && !value.stripe.secretKey) errors.push(err('STRIPE_KEY_REQUIRED', 'Enter the Stripe secret key to turn on card payments.', 'stripe.secretKey'));
        if (value.sslcommerz.enabled && (!value.sslcommerz.storeId || !value.sslcommerz.storePassword)) errors.push(err('SSLCOMMERZ_KEYS_REQUIRED', 'Enter the SSLCommerz store ID and store password.', 'sslcommerz.storeId'));
    }
    return { value, errors };
}

// Stored form: secrets sealed. Loaded form: secrets readable on the server only.
function toStored(section, value) {
    const out = clone(value);
    SECRET_PATHS.filter(path => path.startsWith(`${section}.`)).forEach(path => { const local = path.slice(section.length + 1); setPath(out, local, seal(getPath(out, local))); });
    return out;
}
function fromStored(section, value) {
    const out = withDefaults(section, value);
    SECRET_PATHS.filter(path => path.startsWith(`${section}.`)).forEach(path => { const local = path.slice(section.length + 1); setPath(out, local, unseal(getPath(out, local))); });
    return out;
}

// What the admin panel sees: every value except secrets, plus which secrets are saved.
function adminView(all) {
    const out = clone(all);
    out.secretsSet = {};
    SECRET_PATHS.forEach(path => { out.secretsSet[path] = Boolean(getPath(all, path)); setPath(out, path, ''); });
    out.encrypted = Boolean(keyOf());
    return out;
}

// What every visitor's browser gets: branding, currencies, languages and the usable payment methods.
function publicView(all) {
    const { orderNotifyEmail, ...general } = all.general;
    const p = all.payments;
    const wallet = item => ({ enabled: item.enabled, number: item.number, accountType: item.accountType, instructions: item.instructions });
    return {
        general,
        localization: all.localization,
        integrations: all.integrations,
        payments: {
            cod: { enabled: p.cod.enabled },
            bkash: wallet(p.bkash), nagad: wallet(p.nagad),
            stripe: { enabled: p.stripe.enabled && Boolean(p.stripe.secretKey) },
            sslcommerz: { enabled: p.sslcommerz.enabled && Boolean(p.sslcommerz.storeId && p.sslcommerz.storePassword) }
        }
    };
}

// Reads every section with a short in-memory cache; saveSection() refreshes it.
function createSettingsStore(collection) {
    let cache = null;
    const load = async () => {
        if (cache) return cache;
        const docs = await collection.find({ _id: { $in: SECTIONS } }).toArray();
        const byId = Object.fromEntries(docs.map(doc => [doc._id, doc.value]));
        cache = Object.fromEntries(SECTIONS.map(section => [section, fromStored(section, byId[section])]));
        return cache;
    };
    const save = async (section, value, updatedBy) => {
        await collection.updateOne({ _id: section }, { $set: { value: toStored(section, value), updatedAt: new Date(), updatedBy } }, { upsert: true });
        cache = null;
        return load();
    };
    return { load, save };
}

// Price helpers shared by orders, payments, invoices and emails.
function currencyOf(localization, code) {
    const list = localization.currencies;
    return list.find(item => item.code === code) || list.find(item => item.code === localization.defaultCurrency) || list[0] || { code: 'BDT', symbol: '৳', rate: 1, decimals: 0 };
}
const convert = (amount, rate, decimals) => { const factor = 10 ** decimals; return Math.round(Number(amount || 0) * Number(rate || 1) * factor) / factor; };
const formatMoney = (amount, { code = 'BDT', rate = 1, decimals = 0 } = {}) => `${code} ${convert(amount, rate, decimals).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;

module.exports = { SECTIONS, PAYMENT_METHODS, SECRET_PATHS, DEFAULTS, withDefaults, normalise, adminView, publicView, createSettingsStore, currencyOf, convert, formatMoney, seal, unseal };
