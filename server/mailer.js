// Sends shop email through the SMTP server configured in Admin → Settings → Email.
const nodemailer = require('nodemailer');
const { formatMoney } = require('./settings');

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function transportFor(email) {
    return nodemailer.createTransport({
        host: email.host, port: Number(email.port), secure: Boolean(email.secure),
        auth: email.username ? { user: email.username, pass: email.password } : undefined,
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000
    });
}

// Wraps a message in the shop's colours and name.
function layout(general, heading, paragraphs, rows = []) {
    const table = rows.length ? `<table style="width:100%;border-collapse:collapse;margin:18px 0">${rows.map(([label, value]) => `<tr><td style="padding:8px 0;color:#796b65;border-bottom:1px solid #ead9ca">${escape(label)}</td><td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #ead9ca">${escape(value)}</td></tr>`).join('')}</table>` : '';
    const contact = [general.supportEmail, general.supportPhone, general.address].filter(Boolean).map(escape).join(' · ');
    return `<!doctype html><html><body style="margin:0;background:#fff8ed;font-family:Segoe UI,Arial,sans-serif;color:#34221f">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:${escape(general.primaryColor)};color:#fff;padding:20px 24px;border-radius:14px 14px 0 0"><strong style="font-size:20px">${escape(general.siteName)}</strong><div style="opacity:.8;font-size:13px">${escape(general.tagline)}</div></div>
<div style="background:#fff;padding:24px;border-radius:0 0 14px 14px;border:1px solid #ead9ca;border-top:0">
<h2 style="margin:0 0 12px;color:${escape(general.primaryColor)}">${escape(heading)}</h2>
${paragraphs.map(text => `<p style="line-height:1.55">${escape(text)}</p>`).join('')}${table}
</div><p style="font-size:12px;color:#796b65;text-align:center">${contact}</p></div></body></html>`;
}

function createMailer(settingsStore) {
    const send = async ({ to, subject, heading, paragraphs, rows }) => {
        const { email, general } = await settingsStore.load();
        if (!email.enabled || !email.host || !email.fromEmail) return { skipped: true };
        const plain = [heading, ...paragraphs, ...(rows || []).map(([label, value]) => `${label}: ${value}`)].join('\n\n');
        await transportFor(email).sendMail({
            from: { name: email.fromName || general.siteName, address: email.fromEmail }, to, subject,
            text: plain, html: layout(general, heading, paragraphs, rows)
        });
        return { sent: true };
    };
    // Order emails never block or fail the request; problems are logged for the shop owner.
    const quietly = promise => promise.catch(error => console.error('Email could not be sent:', error.message));
    const orderRows = order => [
        ['Book', order.name], ['Copies', String(order.quantity)],
        ['Delivery', formatMoney(order.deliveryFee || 0, order.currency)], ['Total', formatMoney(order.total, order.currency)],
        ['Payment', `${order.paymentLabel} (${order.paymentStatus})`]
    ];

    return {
        sendTest: to => send({ to, subject: 'Test email from your shop', heading: 'Your email settings work', paragraphs: ['This is a test message sent from Admin → Settings → Email. Order confirmations and status updates will be delivered the same way.'] }),
        orderPlaced: order => quietly((async () => {
            const { email, general } = await settingsStore.load();
            if (email.notifyCustomer) await send({ to: order.email, subject: `Order received: ${order.name}`, heading: `Thank you, ${order.customerName}!`, paragraphs: ['We have received your order. You can follow it, chat with us and download the invoice from My orders.'], rows: orderRows(order) });
            const shopTo = general.orderNotifyEmail || general.supportEmail;
            if (email.notifyShop && shopTo) await send({ to: shopTo, subject: `New order: ${order.name}`, heading: 'A new order has arrived', paragraphs: [`${order.customerName} (${order.email}) placed an order.`, `Deliver to: ${order.shippingAddress}${order.phone ? ` · ${order.phone}` : ''}`], rows: orderRows(order) });
        })()),
        orderUpdated: (order, change) => quietly((async () => {
            const { email } = await settingsStore.load();
            if (email.notifyCustomer) await send({ to: order.email, subject: `Order update: ${order.name}`, heading: 'Your order was updated', paragraphs: [change], rows: orderRows(order) });
        })())
    };
}

module.exports = { createMailer, layout };
