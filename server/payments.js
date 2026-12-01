// Online payment gateways configured in Admin → Settings → Payments.
// Both use the gateway's hosted payment page: the API creates a session, the browser is sent
// there, and the payment is confirmed server-to-server before the order is marked paid.
const { convert } = require('./settings');

const LABELS = { cod: 'Cash on delivery', bkash: 'bKash', nagad: 'Nagad', stripe: 'Card (Stripe)', sslcommerz: 'SSLCommerz' };
// Stripe amounts are in the currency's smallest unit; these currencies have none.
const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);

class PaymentError extends Error {}

const form = data => new URLSearchParams(Object.entries(data).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => [key, String(value)]));
const amountOf = order => convert(order.total, order.currency.rate, order.currency.decimals);

async function readJson(response, gateway) {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new PaymentError(`${gateway} refused the request: ${body.error?.message || body.failedreason || response.statusText}`.slice(0, 240));
    return body;
}

const stripe = {
    async start(config, order, urls) {
        const minor = ZERO_DECIMAL.has(order.currency.code) ? 1 : 100;
        const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
            method: 'POST',
            headers: { Authorization: `Bearer ${config.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form({
                mode: 'payment', client_reference_id: order._id, 'metadata[orderId]': order._id, customer_email: order.email,
                'line_items[0][quantity]': 1,
                'line_items[0][price_data][currency]': order.currency.code.toLowerCase(),
                'line_items[0][price_data][unit_amount]': Math.round(amountOf(order) * minor),
                'line_items[0][price_data][product_data][name]': `${order.name} × ${order.quantity}`.slice(0, 250),
                success_url: `${urls.client}/orderPreview?order=${order._id}&payment=return`,
                cancel_url: `${urls.client}/orderPreview?order=${order._id}&payment=cancelled`
            })
        });
        const session = await readJson(response, 'Stripe');
        return { url: session.url, sessionId: session.id };
    },
    async verify(config, order) {
        if (!order.paymentSessionId) return false;
        const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order.paymentSessionId)}`, { headers: { Authorization: `Bearer ${config.secretKey}` } });
        const session = await readJson(response, 'Stripe');
        return session.payment_status === 'paid' && session.metadata?.orderId === order._id ? { reference: session.payment_intent || session.id } : false;
    }
};

const sslHost = config => config.sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com';
const sslcommerz = {
    async start(config, order, urls) {
        const back = result => `${urls.api}/payments/sslcommerz/${result}?order=${order._id}`;
        const response = await fetch(`${sslHost(config)}/gwprocess/v4/api.php`, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form({
                store_id: config.storeId, store_passwd: config.storePassword,
                total_amount: amountOf(order).toFixed(2), currency: order.currency.code, tran_id: order._id,
                success_url: back('success'), fail_url: back('fail'), cancel_url: back('cancel'), ipn_url: back('ipn'),
                cus_name: order.customerName, cus_email: order.email, cus_add1: order.shippingAddress.slice(0, 200), cus_city: 'N/A', cus_country: 'Bangladesh', cus_phone: order.phone || 'N/A',
                shipping_method: 'NO', num_of_item: order.quantity, product_name: order.name.slice(0, 250), product_category: 'Book', product_profile: 'physical-goods'
            })
        });
        const body = await readJson(response, 'SSLCommerz');
        if (body.status !== 'SUCCESS' || !body.GatewayPageURL) throw new PaymentError(`SSLCommerz refused the request: ${body.failedreason || 'unknown reason'}`.slice(0, 240));
        return { url: body.GatewayPageURL, sessionId: body.sessionkey || '' };
    },
    // Confirms a val_id with SSLCommerz and checks it belongs to this order and amount.
    async verify(config, order, valId) {
        if (!valId) return false;
        const query = form({ val_id: valId, store_id: config.storeId, store_passwd: config.storePassword, format: 'json' });
        const response = await fetch(`${sslHost(config)}/validator/api/validationserverAPI.php?${query}`);
        const body = await readJson(response, 'SSLCommerz');
        const valid = ['VALID', 'VALIDATED'].includes(body.status) && body.tran_id === order._id && body.currency_type === order.currency.code && Math.abs(Number(body.currency_amount) - amountOf(order)) < 0.01;
        return valid ? { reference: body.bank_tran_id || valId } : false;
    }
};

module.exports = { gateways: { stripe, sslcommerz }, LABELS, PaymentError, amountOf };
