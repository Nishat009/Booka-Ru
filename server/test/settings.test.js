// Admin → Settings: validation, secrets handling and the public view. No database needed.
const test = require('node:test');
const assert = require('node:assert');
const { DEFAULTS, normalise, adminView, publicView, withDefaults, seal, unseal, createSettingsStore, formatMoney, currencyOf } = require('../settings');

const allDefaults = () => Object.fromEntries(Object.keys(DEFAULTS).map(section => [section, withDefaults(section)]));

test('the defaults pass validation for every section', () => {
    for (const section of Object.keys(DEFAULTS)) assert.deepStrictEqual(normalise(section, withDefaults(section)).errors, [], section);
});

test('general settings are trimmed and checked', () => {
    const { value, errors } = normalise('general', { ...DEFAULTS.general, siteName: '  My Books  ', primaryColor: 'red', supportEmail: 'Shop@Example.COM ', deliveryFee: '60', logoURL: 'javascript:alert(1)' });
    assert.strictEqual(value.siteName, 'My Books');
    assert.strictEqual(value.supportEmail, 'shop@example.com');
    assert.strictEqual(value.deliveryFee, 60);
    assert.deepStrictEqual(errors.map(item => item.code).sort(), ['COLOR_INVALID', 'IMAGE_INVALID']);
    assert.deepStrictEqual(normalise('general', { ...DEFAULTS.general, siteName: ' ' }).errors.map(item => item.code), ['SITE_NAME_REQUIRED']);
    assert.deepStrictEqual(normalise('general', { ...DEFAULTS.general, logoURL: 'data:image/png;base64,iVBORw0KGgo=' }).errors, []);
});

test('an empty secret keeps the saved one, and clearSecrets removes it', () => {
    const current = { ...withDefaults('email'), password: 'saved-secret' };
    const input = { ...current, enabled: true, host: 'smtp.example.com', fromEmail: 'shop@example.com', username: 'shop', password: '' };
    assert.strictEqual(normalise('email', input, current).value.password, 'saved-secret');
    assert.strictEqual(normalise('email', { ...input, password: 'new-secret' }, current).value.password, 'new-secret');
    const cleared = normalise('email', input, current, ['email.password']);
    assert.strictEqual(cleared.value.password, '');
    assert.deepStrictEqual(cleared.errors.map(item => item.code), ['SMTP_PASSWORD_REQUIRED']);
});

test('email needs a host and sender before it can be turned on', () => {
    const codes = normalise('email', { ...DEFAULTS.email, enabled: true }).errors.map(item => item.code);
    assert.deepStrictEqual(codes.sort(), ['SMTP_FROM_REQUIRED', 'SMTP_HOST_REQUIRED']);
});

test('payments need one method on, and keys for the gateways that are on', () => {
    const off = Object.fromEntries(Object.entries(DEFAULTS.payments).map(([method, value]) => [method, { ...value, enabled: false }]));
    assert.deepStrictEqual(normalise('payments', off).errors.map(item => item.code), ['PAYMENT_METHOD_REQUIRED']);
    const codes = normalise('payments', { ...DEFAULTS.payments, bkash: { enabled: true, number: 'abc' }, stripe: { enabled: true, secretKey: '' }, sslcommerz: { enabled: true } }).errors.map(item => item.code);
    assert.deepStrictEqual(codes.sort(), ['SSLCOMMERZ_KEYS_REQUIRED', 'STRIPE_KEY_REQUIRED', 'WALLET_NUMBER_INVALID']);
    assert.ok(normalise('payments', { ...DEFAULTS.payments, stripe: { enabled: false, secretKey: 'not-a-key' } }).errors.some(item => item.code === 'STRIPE_KEY_INVALID'));
});

test('currencies and languages are validated, and the shop currency rate is always 1', () => {
    const { value, errors } = normalise('localization', {
        baseCurrency: 'bdt', defaultCurrency: 'USD',
        currencies: [{ code: 'bdt', symbol: '৳', rate: 5, decimals: 0 }, { code: 'usd', symbol: '$', rate: '0.0082', decimals: 2 }],
        defaultLanguage: 'bn', languages: [{ code: 'en', name: 'English' }, { code: 'bn', name: 'বাংলা' }],
        translations: { bn: { 'nav.discover': 'আবিষ্কার', 'bad key!': 'x' }, fr: { 'nav.discover': 'Découvrir' } }
    });
    assert.deepStrictEqual(errors, []);
    assert.deepStrictEqual(value.currencies.map(item => [item.code, item.rate]), [['BDT', 1], ['USD', 0.0082]]);
    assert.deepStrictEqual(value.translations, { bn: { 'nav.discover': 'আবিষ্কার' } }, 'unknown languages and keys are dropped');
    const bad = normalise('localization', { baseCurrency: 'EUR', defaultCurrency: 'EUR', currencies: [{ code: 'USD', symbol: '$', rate: 0 }, { code: 'USD', symbol: '', rate: 1 }], defaultLanguage: 'xx', languages: [] });
    assert.deepStrictEqual([...new Set(bad.errors.map(item => item.code))].sort(), ['BASE_CURRENCY_INVALID', 'CURRENCY_CODE_INVALID', 'CURRENCY_RATE_INVALID', 'CURRENCY_SYMBOL_REQUIRED', 'DEFAULT_CURRENCY_INVALID', 'DEFAULT_LANGUAGE_INVALID', 'LANGUAGE_REQUIRED']);
});

test('the admin view hides secrets and the public view leaks nothing private', () => {
    const all = allDefaults();
    all.email = { ...all.email, password: 'smtp-pass' };
    all.general.orderNotifyEmail = 'owner@example.com';
    all.payments.stripe = { enabled: true, publishableKey: 'pk_test_1', secretKey: 'sk_test_secret' };
    all.payments.sslcommerz = { enabled: true, storeId: '', storePassword: '', sandbox: true };
    const admin = adminView(all);
    assert.strictEqual(admin.email.password, '');
    assert.strictEqual(admin.payments.stripe.secretKey, '');
    assert.deepStrictEqual(admin.secretsSet, { 'email.password': true, 'payments.stripe.secretKey': true, 'payments.sslcommerz.storePassword': false });
    const visitor = JSON.stringify(publicView(all));
    for (const secret of ['smtp-pass', 'sk_test_secret', 'owner@example.com', 'storePassword', '"email"']) assert.ok(!visitor.includes(secret), secret);
    assert.strictEqual(publicView(all).payments.stripe.enabled, true);
    assert.strictEqual(publicView(all).payments.sslcommerz.enabled, false, 'a gateway without keys is not offered');
});

test('secrets are sealed with SETTINGS_SECRET and opened again', () => {
    const before = process.env.SETTINGS_SECRET;
    process.env.SETTINGS_SECRET = 'test-key';
    try {
        const sealed = seal('sk_test_123');
        assert.match(sealed, /^enc:v1:/);
        assert.ok(!sealed.includes('sk_test_123'));
        assert.strictEqual(unseal(sealed), 'sk_test_123');
        process.env.SETTINGS_SECRET = 'other-key';
        const originalError = console.error; console.error = () => {};
        try { assert.strictEqual(unseal(sealed), '', 'a wrong key never returns garbage'); } finally { console.error = originalError; }
    } finally {
        if (before === undefined) delete process.env.SETTINGS_SECRET; else process.env.SETTINGS_SECRET = before;
    }
    assert.strictEqual(unseal('plain'), 'plain');
});

test('the store saves a section and returns merged values', async () => {
    const docs = new Map();
    const collection = {
        find: () => ({ toArray: async () => [...docs.entries()].map(([_id, doc]) => ({ _id, ...doc })) }),
        updateOne: async ({ _id }, { $set }) => { docs.set(_id, $set); }
    };
    const store = createSettingsStore(collection);
    assert.strictEqual((await store.load()).general.siteName, 'Booka-Ru');
    const saved = await store.save('general', { ...DEFAULTS.general, siteName: 'Paper Lantern' }, 'admin@example.com');
    assert.strictEqual(saved.general.siteName, 'Paper Lantern');
    assert.strictEqual(docs.get('general').updatedBy, 'admin@example.com');
    assert.strictEqual(saved.payments.cod.enabled, true, 'unsaved sections keep their defaults');
});

test('money is converted with the order currency snapshot', () => {
    assert.strictEqual(formatMoney(1200, { code: 'USD', rate: 0.0082, decimals: 2 }), 'USD 9.84');
    assert.strictEqual(formatMoney(1200), 'BDT 1,200');
    assert.strictEqual(currencyOf(DEFAULTS.localization, 'XXX').code, 'BDT');
});

test('the invoice uses the shop name and the order currency', async () => {
    const { buildInvoice } = require('../invoice');
    const pdf = buildInvoice({ _id: 'x', name: 'Book', quantity: 2, price: 500, subtotal: 1000, deliveryFee: 60, total: 1060, currency: { code: 'USD', rate: 0.0082, decimals: 2 }, paymentMethod: 'bkash', paymentStatus: 'pending', paymentReference: 'TRX123', email: 'a@example.com', customerName: 'A', createdAt: new Date() }, { siteName: 'Paper Lantern', primaryColor: '#123456' });
    const chunks = [];
    pdf.on('data', chunk => chunks.push(chunk));
    const done = new Promise(resolve => pdf.on('end', resolve));
    pdf.end();
    await done;
    const bytes = Buffer.concat(chunks);
    assert.strictEqual(bytes.subarray(0, 4).toString(), '%PDF');
    assert.ok(bytes.toString('latin1').includes('Paper Lantern'), 'document title carries the shop name');
});
