import React, { useContext, useEffect, useState } from 'react';
import { UserContext } from '../../App';
import { apiRequest } from '../../api';
import { useMessages } from '../Messages/Messages';
import { Select } from '../Fields/Fields';
import { useSettings } from '../../settings';
import { BUILT_IN, EN } from '../../i18n';

const TABS = [['general', 'Branding & shop'], ['email', 'Email (SMTP)'], ['payments', 'Payments'], ['localization', 'Currency & language'], ['integrations', 'Integrations']];
const LOGO_MAX = 300 * 1024;

const setIn = (object, path, value) => {
    const [key, ...rest] = path.split('.');
    const copy = Array.isArray(object) ? [...object] : { ...object };
    copy[key] = rest.length ? setIn(object?.[key] ?? {}, rest.join('.'), value) : value;
    return copy;
};

function Field({ label, hint, wide, children }) {
    return <label className={`settings-field${wide ? ' settings-wide' : ''}`}>{label}{children}{hint && <small>{hint}</small>}</label>;
}

function Toggle({ label, checked, onChange, hint }) {
    return <label className="check-label settings-toggle"><input type="checkbox" checked={Boolean(checked)} onChange={event => onChange(event.target.checked)} /> <span>{label}{hint && <small>{hint}</small>}</span></label>;
}

// Image field: paste a URL, or upload a small image that is stored with the settings.
function ImageField({ label, value, onChange, hint }) {
    const notify = useMessages();
    const upload = event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type)) { notify.warning('Choose a PNG, JPG, GIF, WebP or SVG image.'); return; }
        if (file.size > LOGO_MAX) { notify.warning('That image is over 300 KB. Use a smaller file, or paste a link to a hosted image.'); return; }
        const reader = new FileReader();
        reader.onload = () => onChange(String(reader.result));
        reader.readAsDataURL(file);
    };
    return <div className="settings-field settings-wide">
        <span>{label}</span>
        <div className="settings-image">
            {value ? <img src={value} alt="" /> : <span className="settings-image-empty">No image</span>}
            <div>
                <input type="text" aria-label={`${label} address`} value={value.startsWith('data:') ? '' : value} placeholder="https://… or upload a file" onChange={event => onChange(event.target.value)} />
                <div className="admin-actions"><label className="soft-button settings-upload">Upload image<input type="file" accept="image/*" hidden onChange={upload} /></label>{value && <button type="button" className="soft-button" onClick={() => onChange('')}>Remove</button>}</div>
            </div>
        </div>
        {hint && <small>{hint}</small>}
    </div>;
}

// A secret is never sent back to the browser. Leave it empty to keep the saved one.
function SecretField({ label, value, saved, removed, onChange, onRemove, name }) {
    return <div className="settings-field">
        <label>{label}<input type="password" autoComplete="new-password" name={name} value={value} placeholder={removed ? 'Will be removed when you save' : saved ? '•••••••• saved — leave empty to keep' : ''} onChange={event => onChange(event.target.value)} /></label>
        {saved && !removed && !value && <button type="button" className="settings-link" onClick={onRemove}>Remove the saved value</button>}
    </div>;
}

function General({ draft, set }) {
    return <>
        <h3>Branding</h3>
        <div className="settings-grid">
            <Field label="Shop name"><input value={draft.siteName} maxLength="60" onChange={event => set('siteName', event.target.value)} required /></Field>
            <Field label="Tagline"><input value={draft.tagline} maxLength="120" onChange={event => set('tagline', event.target.value)} /></Field>
            <ImageField label="Logo" value={draft.logoURL} onChange={value => set('logoURL', value)} hint="Shown in the header and footer. Square or wide, under 300 KB." />
            <ImageField label="Favicon" value={draft.faviconURL} onChange={value => set('faviconURL', value)} hint="The small icon in the browser tab." />
            <Field label="Main colour" hint="Buttons, headings, invoice header."><span className="settings-color"><input type="color" value={draft.primaryColor} onChange={event => set('primaryColor', event.target.value)} /><input value={draft.primaryColor} maxLength="7" onChange={event => set('primaryColor', event.target.value)} /></span></Field>
            <Field label="Accent colour" hint="Highlights and links."><span className="settings-color"><input type="color" value={draft.accentColor} onChange={event => set('accentColor', event.target.value)} /><input value={draft.accentColor} maxLength="7" onChange={event => set('accentColor', event.target.value)} /></span></Field>
        </div>
        <h3>Shop details</h3>
        <div className="settings-grid">
            <Field label="Shop web address" hint="Where customers visit the shop, e.g. https://books.example.com. Payment pages send customers back here."><input type="url" value={draft.siteURL} placeholder="https://" onChange={event => set('siteURL', event.target.value)} /></Field>
            <Field label="Address"><input value={draft.address} maxLength="300" onChange={event => set('address', event.target.value)} /></Field>
            <Field label="Support email"><input type="email" value={draft.supportEmail} onChange={event => set('supportEmail', event.target.value)} /></Field>
            <Field label="Support phone"><input value={draft.supportPhone} maxLength="40" onChange={event => set('supportPhone', event.target.value)} /></Field>
            <Field label="Send new-order alerts to" hint="Needs email turned on. Leave empty to use the support email."><input type="email" value={draft.orderNotifyEmail} onChange={event => set('orderNotifyEmail', event.target.value)} /></Field>
        </div>
        <h3>Delivery</h3>
        <div className="settings-grid">
            <Field label="Delivery fee" hint="In the shop currency. 0 = free."><input type="number" min="0" step="0.01" value={draft.deliveryFee} onChange={event => set('deliveryFee', event.target.value)} /></Field>
            <Field label="Free delivery over" hint="Orders at or above this amount ship free. 0 = never."><input type="number" min="0" step="0.01" value={draft.freeDeliveryOver} onChange={event => set('freeDeliveryOver', event.target.value)} /></Field>
        </div>
    </>;
}

function Email({ draft, set, secrets, removed, remove, form, setForm, onTest, testing }) {
    return <>
        <p>Order confirmations and status updates are sent through your own SMTP server (Gmail, Brevo, Mailgun, your host…).</p>
        <Toggle label="Send email from the shop" checked={draft.enabled} onChange={value => set('enabled', value)} />
        <div className="settings-grid">
            <Field label="SMTP host"><input value={draft.host} placeholder="smtp.example.com" onChange={event => set('host', event.target.value)} /></Field>
            <Field label="Port" hint="587 (STARTTLS) or 465 (SSL)."><input type="number" min="1" max="65535" value={draft.port} onChange={event => set('port', event.target.value)} /></Field>
            <Toggle label="Use SSL/TLS from the start" hint="Turn on for port 465; leave off for 587." checked={draft.secure} onChange={value => set('secure', value)} />
            <Field label="Username"><input value={draft.username} autoComplete="off" onChange={event => set('username', event.target.value)} /></Field>
            <SecretField label="Password" name="smtp-password" value={form.password} saved={secrets['email.password']} removed={removed.includes('email.password')} onChange={value => setForm({ ...form, password: value })} onRemove={() => remove('email.password')} />
            <Field label="Sender name"><input value={draft.fromName} maxLength="80" onChange={event => set('fromName', event.target.value)} /></Field>
            <Field label="Sender email"><input type="email" value={draft.fromEmail} onChange={event => set('fromEmail', event.target.value)} /></Field>
        </div>
        <Toggle label="Email customers about their orders" checked={draft.notifyCustomer} onChange={value => set('notifyCustomer', value)} />
        <Toggle label="Email the shop when an order arrives" checked={draft.notifyShop} onChange={value => set('notifyShop', value)} />
        <div className="settings-test"><Field label="Send a test email to"><input type="email" value={form.testTo} placeholder="you@example.com" onChange={event => setForm({ ...form, testTo: event.target.value })} /></Field><button type="button" className="soft-button" disabled={testing} onClick={onTest}>{testing ? 'Sending…' : 'Send test'}</button></div>
        <small>Save your changes first — the test uses the saved settings.</small>
    </>;
}

function Payments({ draft, set, secrets, removed, remove, form, setForm }) {
    const wallet = (key, label) => <fieldset className="settings-card" key={key}>
        <legend>{label}</legend>
        <Toggle label={`Accept ${label}`} checked={draft[key].enabled} onChange={value => set(`${key}.enabled`, value)} hint="Customers send money to your number, then enter the transaction ID. Mark the order paid after you check it." />
        <div className="settings-grid">
            <Field label="Your number"><input value={draft[key].number} placeholder="01XXXXXXXXX" onChange={event => set(`${key}.number`, event.target.value)} /></Field>
            <Field label="Account type"><Select value={draft[key].accountType} onChange={event => set(`${key}.accountType`, event.target.value)}>{['Personal', 'Merchant', 'Agent'].map(type => <option key={type}>{type}</option>)}</Select></Field>
            <Field label="Extra instructions" wide><input value={draft[key].instructions} maxLength="400" onChange={event => set(`${key}.instructions`, event.target.value)} placeholder="e.g. Use “Send Money”, reference your order name" /></Field>
        </div>
    </fieldset>;
    return <>
        <p>Choose how customers pay. At least one method must stay on.</p>
        <fieldset className="settings-card"><legend>Cash on delivery</legend><Toggle label="Accept cash on delivery" checked={draft.cod.enabled} onChange={value => set('cod.enabled', value)} /></fieldset>
        {wallet('bkash', 'bKash')}
        {wallet('nagad', 'Nagad')}
        <fieldset className="settings-card"><legend>Cards — Stripe</legend>
            <Toggle label="Accept cards with Stripe" checked={draft.stripe.enabled} onChange={value => set('stripe.enabled', value)} hint="Customers pay on Stripe's secure page. Use the amount in the currency they chose." />
            <div className="settings-grid">
                <Field label="Publishable key" hint="pk_test_… or pk_live_…"><input value={draft.stripe.publishableKey} autoComplete="off" onChange={event => set('stripe.publishableKey', event.target.value)} /></Field>
                <SecretField label="Secret key" name="stripe-secret" value={form.stripeSecret} saved={secrets['payments.stripe.secretKey']} removed={removed.includes('payments.stripe.secretKey')} onChange={value => setForm({ ...form, stripeSecret: value })} onRemove={() => remove('payments.stripe.secretKey')} />
            </div>
        </fieldset>
        <fieldset className="settings-card"><legend>SSLCommerz</legend>
            <Toggle label="Accept payments with SSLCommerz" checked={draft.sslcommerz.enabled} onChange={value => set('sslcommerz.enabled', value)} hint="Cards, mobile banking and internet banking in Bangladesh." />
            <div className="settings-grid">
                <Field label="Store ID"><input value={draft.sslcommerz.storeId} autoComplete="off" onChange={event => set('sslcommerz.storeId', event.target.value)} /></Field>
                <SecretField label="Store password" name="ssl-password" value={form.sslPassword} saved={secrets['payments.sslcommerz.storePassword']} removed={removed.includes('payments.sslcommerz.storePassword')} onChange={value => setForm({ ...form, sslPassword: value })} onRemove={() => remove('payments.sslcommerz.storePassword')} />
            </div>
            <Toggle label="Sandbox (test) mode" hint="Turn off when you go live with your real store." checked={draft.sslcommerz.sandbox} onChange={value => set('sslcommerz.sandbox', value)} />
        </fieldset>
    </>;
}

function Localization({ draft, set, setDraft, form, setForm }) {
    const language = draft.languages.find(item => item.code === form.translationLanguage) || draft.languages[0];
    const keys = Object.keys(EN).filter(key => !form.filter || `${key} ${EN[key]}`.toLowerCase().includes(form.filter.toLowerCase()));
    const edit = (list, index, field, value) => setDraft(current => ({ ...current, [list]: current[list].map((item, position) => position === index ? { ...item, [field]: value } : item) }));
    const removeAt = (list, index) => setDraft(current => ({ ...current, [list]: current[list].filter((item, position) => position !== index) }));
    return <>
        <h3>Currencies</h3>
        <p>Book prices are saved in the shop currency. Visitors can switch to any currency below; the rate says how much one unit of the shop currency is worth in it. Orders keep the rate they were placed with.</p>
        <div className="settings-grid">
            <Field label="Shop currency"><Select value={draft.baseCurrency} onChange={event => set('baseCurrency', event.target.value)}>{draft.currencies.map(item => <option key={item.code}>{item.code}</option>)}</Select></Field>
            <Field label="Default for visitors"><Select value={draft.defaultCurrency} onChange={event => set('defaultCurrency', event.target.value)}>{draft.currencies.map(item => <option key={item.code}>{item.code}</option>)}</Select></Field>
        </div>
        <div className="settings-table" role="table" aria-label="Currencies">
            <div className="settings-row settings-head" role="row"><span>Code</span><span>Symbol</span><span>Rate</span><span>Decimals</span><span /></div>
            {draft.currencies.map((item, index) => <div className="settings-row" role="row" key={index}>
                <input aria-label="Currency code" value={item.code} maxLength="3" onChange={event => edit('currencies', index, 'code', event.target.value.toUpperCase())} />
                <input aria-label="Currency symbol" value={item.symbol} maxLength="5" onChange={event => edit('currencies', index, 'symbol', event.target.value)} />
                <input aria-label="Exchange rate" type="number" min="0" step="any" value={item.code === draft.baseCurrency ? 1 : item.rate} disabled={item.code === draft.baseCurrency} onChange={event => edit('currencies', index, 'rate', event.target.value)} />
                <input aria-label="Decimal places" type="number" min="0" max="3" value={item.decimals} onChange={event => edit('currencies', index, 'decimals', event.target.value)} />
                <button type="button" className="soft-button danger-button" disabled={draft.currencies.length < 2} onClick={() => removeAt('currencies', index)}>Remove</button>
            </div>)}
        </div>
        <button type="button" className="soft-button" onClick={() => setDraft(current => ({ ...current, currencies: [...current.currencies, { code: '', symbol: '', rate: '', decimals: 2 }] }))}>Add a currency</button>

        <h3>Languages</h3>
        <p>Add a language, then translate the storefront text below. Anything left empty falls back to English.</p>
        <Field label="Default language"><Select value={draft.defaultLanguage} onChange={event => set('defaultLanguage', event.target.value)}>{draft.languages.map(item => <option key={item.code} value={item.code}>{item.name} ({item.code})</option>)}</Select></Field>
        <div className="settings-table" role="table" aria-label="Languages">
            <div className="settings-row settings-head settings-lang" role="row"><span>Code</span><span>Name</span><span>Direction</span><span /></div>
            {draft.languages.map((item, index) => <div className="settings-row settings-lang" role="row" key={index}>
                <input aria-label="Language code" value={item.code} maxLength="10" onChange={event => edit('languages', index, 'code', event.target.value.toLowerCase())} />
                <input aria-label="Language name" value={item.name} maxLength="40" onChange={event => edit('languages', index, 'name', event.target.value)} />
                <Select aria-label="Text direction" value={item.dir || 'ltr'} onChange={event => edit('languages', index, 'dir', event.target.value)}><option value="ltr">Left to right</option><option value="rtl">Right to left</option></Select>
                <button type="button" className="soft-button danger-button" disabled={draft.languages.length < 2} onClick={() => removeAt('languages', index)}>Remove</button>
            </div>)}
        </div>
        <button type="button" className="soft-button" onClick={() => setDraft(current => ({ ...current, languages: [...current.languages, { code: '', name: '', dir: 'ltr' }] }))}>Add a language</button>

        <h3>Translate the storefront</h3>
        {language && <>
            <div className="settings-grid">
                <Field label="Language to edit"><Select value={language.code} onChange={event => setForm({ ...form, translationLanguage: event.target.value })}>{draft.languages.filter(item => item.code).map(item => <option key={item.code} value={item.code}>{item.name} ({item.code})</option>)}</Select></Field>
                <Field label="Find text"><input value={form.filter} placeholder="Search…" onChange={event => setForm({ ...form, filter: event.target.value })} /></Field>
            </div>
            <div className="settings-translations">
                {keys.map(key => <label key={key}><span>{EN[key]}</span><input value={draft.translations?.[language.code]?.[key] || ''} placeholder={BUILT_IN[language.code]?.[key] || ''} onChange={event => setDraft(current => ({ ...current, translations: { ...current.translations, [language.code]: { ...current.translations?.[language.code], [key]: event.target.value } } }))} /></label>)}
                {keys.length === 0 && <p>No text matches.</p>}
            </div>
        </>}
    </>;
}

function Integrations({ draft, set }) {
    return <>
        <p>Optional connections. Leave a box empty to switch that one off.</p>
        <div className="settings-grid">
            <Field label="Google Analytics measurement ID" hint="Looks like G-XXXXXXXXXX."><input value={draft.googleAnalyticsId} onChange={event => set('googleAnalyticsId', event.target.value)} /></Field>
            <Field label="Meta (Facebook) Pixel ID" hint="A number."><input value={draft.facebookPixelId} onChange={event => set('facebookPixelId', event.target.value)} /></Field>
            <Field label="Google Maps API key" hint="Shows your address on a Google map. Without it the shop uses OpenStreetMap."><input value={draft.googleMapsApiKey} autoComplete="off" onChange={event => set('googleMapsApiKey', event.target.value)} /></Field>
            <Field label="WhatsApp number" hint="With country code, e.g. 8801XXXXXXXXX. Adds a chat button to every page."><input value={draft.whatsappNumber} onChange={event => set('whatsappNumber', event.target.value)} /></Field>
            <Field label="Facebook page"><input type="url" value={draft.facebookURL} placeholder="https://facebook.com/…" onChange={event => set('facebookURL', event.target.value)} /></Field>
            <Field label="Instagram"><input type="url" value={draft.instagramURL} placeholder="https://instagram.com/…" onChange={event => set('instagramURL', event.target.value)} /></Field>
            <Field label="YouTube"><input type="url" value={draft.youtubeURL} placeholder="https://youtube.com/…" onChange={event => set('youtubeURL', event.target.value)} /></Field>
        </div>
        <small>Analytics and Pixel IDs are public by design. Secret keys (SMTP password, payment keys) live on the Email and Payments tabs and are never shown again after saving.</small>
    </>;
}

function Settings() {
    const [user] = useContext(UserContext);
    const notify = useMessages();
    const { reload } = useSettings();
    const [tab, setTab] = useState('general');
    const [all, setAll] = useState(null);
    const [draft, setDraft] = useState(null);
    const [form, setForm] = useState({ password: '', stripeSecret: '', sslPassword: '', testTo: '', filter: '', translationLanguage: '' });
    const [removed, setRemoved] = useState([]);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);

    const open = (data, section) => { setAll(data); setDraft(data[section]); setRemoved([]); setForm(current => ({ ...current, password: '', stripeSecret: '', sslPassword: '' })); };
    useEffect(() => {
        apiRequest('/admin/settings', {}, user).then(({ data }) => open(data, 'general')).catch(error => notify.error(error));
        // Load once; `notify` is recreated whenever a message appears.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const choose = section => { if (!all) return; setTab(section); open(all, section); };
    const set = (path, value) => setDraft(current => setIn(current, path, value));
    const remove = path => setRemoved(current => [...current, path]);

    // Secrets travel inside the section value only when the admin typed a new one.
    const payload = () => {
        if (tab === 'email') return { ...draft, password: form.password };
        if (tab === 'payments') return { ...draft, stripe: { ...draft.stripe, secretKey: form.stripeSecret }, sslcommerz: { ...draft.sslcommerz, storePassword: form.sslPassword } };
        return draft;
    };
    const save = async event => {
        event.preventDefault();
        setSaving(true);
        try {
            const { data, message } = await apiRequest(`/admin/settings/${tab}`, { method: 'PUT', body: JSON.stringify({ value: payload(), clearSecrets: removed }) }, user);
            open({ ...all, [tab]: data[tab], secretsSet: data.secretsSet, encrypted: data.encrypted }, tab);
            notify.success(message);
            reload();
        } catch (error) { notify.error(error); }
        finally { setSaving(false); }
    };
    const sendTest = async () => {
        setTesting(true);
        try { const { message } = await apiRequest('/admin/settings/email/test', { method: 'POST', body: JSON.stringify({ to: form.testTo }) }, user); notify.success(message); }
        catch (error) { notify.error(error); }
        finally { setTesting(false); }
    };

    if (!draft) return <p className="collection-message">Loading settings…</p>;
    const shared = { draft, set, setDraft, form, setForm, secrets: all.secretsSet, removed, remove };
    return <form className="team-form settings-form" onSubmit={save}>
        <div className="settings-tabs" role="tablist">{TABS.map(([key, label]) => <button type="button" role="tab" key={key} aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => choose(key)}>{label}</button>)}</div>
        {!all.encrypted && (tab === 'email' || tab === 'payments') && <p className="settings-warning" role="note">Tip: set <code>SETTINGS_SECRET</code> in the server environment to encrypt passwords and API keys in the database.</p>}
        {tab === 'general' && <General {...shared} />}
        {tab === 'email' && <Email {...shared} onTest={sendTest} testing={testing} />}
        {tab === 'payments' && <Payments {...shared} />}
        {tab === 'localization' && <Localization {...shared} />}
        {tab === 'integrations' && <Integrations {...shared} />}
        <div className="admin-actions"><button className="soft-button" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</button><button type="button" className="soft-button" onClick={() => open(all, tab)}>Discard changes</button></div>
    </form>;
}

export default Settings;
