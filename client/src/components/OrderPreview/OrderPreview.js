import React, { useContext, useEffect, useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';
import { UserContext } from '../../App';
import { apiRequest } from '../../api';
import { useMessages } from '../Messages/Messages';
import { Select } from '../Fields/Fields';
import { useSettings } from '../../settings';

function OrderPreview() {
    const [user] = useContext(UserContext); const notify = useMessages();
    const { t, orderMoney } = useSettings();
    const location = useLocation(); const history = useHistory();
    const [orders, setOrders] = useState([]); const [selected, setSelected] = useState(null); const [messages, setMessages] = useState([]); const [text, setText] = useState('');
    const load = async () => { try { const { data } = await apiRequest('/orders?mine=1', {}, user); setOrders(data); } catch (error) { notify.error(error); } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { load(); }, [user.email]);
    // Back from the payment page (?order=…&payment=…): confirm the payment with the server, then tidy the address bar.
    useEffect(() => {
        const params = new URLSearchParams(location.search); const orderId = params.get('order'); const outcome = params.get('payment');
        if (!orderId || !outcome || !user.email) return;
        history.replace('/orderPreview');
        if (outcome === 'cancelled') { notify.info('The payment was cancelled. You can pay again from this page.'); return; }
        apiRequest(`/orders/${orderId}/payment/verify`, { method: 'POST' }, user).then(({ message }) => notify.success(message)).catch(error => notify.error(error)).finally(load);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search, user.email]);
    const payNow = async order => { try { const { data } = await apiRequest(`/orders/${order._id}/pay`, { method: 'POST' }, user); window.location.assign(data.paymentURL); } catch (error) { notify.error(error); } };
    const openChat = async order => { setSelected(order); try { const { data } = await apiRequest(`/orders/${order._id}/messages`, {}, user); setMessages(data); } catch (error) { notify.error(error); } };
    const send = async event => { event.preventDefault(); try { const { data } = await apiRequest(`/orders/${selected._id}/messages`, { method: 'POST', body: JSON.stringify({ text }) }, user); setMessages(current => [...current, data]); setText(''); } catch (error) { notify.error(error); } };
    const downloadInvoice = async order => {
        try {
            const { blob } = await apiRequest(`/orders/${order._id}/invoice`, { raw: true }, user);
            const url = URL.createObjectURL(blob); const link = document.createElement('a');
            link.href = url; link.download = `bookaru-invoice-${order._id}.pdf`; link.click(); URL.revokeObjectURL(url);
        } catch (error) { notify.error(error); }
    };
    const submitReview = async event => {
        event.preventDefault(); const form = event.currentTarget; const values = new FormData(form);
        try { const { message } = await apiRequest('/reviews', { method: 'POST', body: JSON.stringify({ rating: Number(values.get('rating')), text: values.get('text') }) }, user); form.reset(); notify.success(message); }
        catch (error) { notify.error(error); }
    };
    return <section className="orders-page"><p className="eyebrow">{t('orders.eyebrow')}</p><h1>{t('orders.title')}</h1><p>{t('orders.intro')}</p>
        {orders.length === 0 && <div className="collection-message">{t('orders.none')} <Link to="/home#book-collection">{t('orders.explore')}</Link></div>}
        <div className="admin-list">{orders.map(order => <article className="admin-order customer-order" key={order._id}><div><strong>{order.name}</strong><p>{new Date(order.createdAt).toLocaleDateString()} · {order.quantity} {Number(order.quantity) === 1 ? t('orders.copy') : t('orders.copies')} · {orderMoney(order.total, order)}</p><span className={`status-pill status-${order.status}`}>{order.status}</span>{order.paymentMethod && <span className={`status-pill pay-badge status-${order.paymentStatus}`}>{t(`pay.${order.paymentMethod}`)} · {t(`pay.status.${order.paymentStatus || 'unpaid'}`)}</span>}{order.supportStaff && <p>{t('orders.support', { name: order.supportStaff.name })}</p>}</div><div className="admin-actions">{['stripe', 'sslcommerz'].includes(order.paymentMethod) && order.paymentStatus !== 'paid' && order.status !== 'cancelled' && <button className="soft-button" onClick={() => payNow(order)}>{t('pay.now')}</button>}<button className="soft-button" onClick={() => downloadInvoice(order)}>{t('orders.invoice')}</button>{order.supportStaff && <button className="soft-button" onClick={() => openChat(order)}>{t('orders.chat')}</button>}</div></article>)}</div>
        {selected && <section className="support-chat"><div className="support-chat-heading"><h3>Support · {selected.name}</h3><button onClick={() => setSelected(null)}>Close</button></div><div className="chat-messages">{messages.map(message => <p key={message._id}><strong>{message.senderName}:</strong> {message.text}</p>)}{messages.length === 0 && <p>Send a message to reach the support staff handling your order.</p>}</div><form onSubmit={send}><input value={text} onChange={event => setText(event.target.value)} placeholder="Write a message…" maxLength="1600" required /><button className="soft-button">Send</button></form></section>}
        <form className="review-form" onSubmit={submitReview}><p className="eyebrow">{t('orders.reviewEyebrow')}</p><h2>{t('orders.reviewTitle')}</h2><label>{t('orders.rating')}<Select name="rating" defaultValue="5"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></Select></label><label>{t('orders.review')}<textarea name="text" rows="3" maxLength="800" required placeholder="Write a few words…" /></label><button className="soft-button">{t('orders.submitReview')}</button></form>
    </section>;
}
export default OrderPreview;
