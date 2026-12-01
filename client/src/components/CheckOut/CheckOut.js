import React, { useContext, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { UserContext } from '../../App';
import { apiRequest } from '../../api';
import BookCover from '../Book/BookCover';
import { useMessages } from '../Messages/Messages';
import { DatePicker, Select } from '../Fields/Fields';
import ConfirmModal from '../ConfirmModal/ConfirmModal';
import { useSettings } from '../../settings';

const todayIso = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const METHODS = ['cod', 'bkash', 'nagad', 'stripe', 'sslcommerz'];
const WALLETS = ['bkash', 'nagad'];

const CheckOut = () => {
    const [book, setBook] = useState({});
    const { id } = useParams();
    const [loggedInUser] = useContext(UserContext);
    const notify = useMessages();
    const { settings, t, money, currency } = useSettings();
    const { general, payments } = settings;
    const [selectedDate, setSelectedDate] = useState(todayIso());
    const [orderQuantity, setOrderQuantity] = useState(1); const [address, setAddress] = useState(''); const [phone, setPhone] = useState('');
    const [method, setMethod] = useState(''); const [reference, setReference] = useState('');
    const [confirming, setConfirming] = useState(false); const [placing, setPlacing] = useState(false);

    const available = METHODS.filter(key => payments[key]?.enabled);
    const chosen = available.includes(method) ? method : available[0] || 'cod';
    const isWallet = WALLETS.includes(chosen);
    const isOnline = ['stripe', 'sslcommerz'].includes(chosen);

    const { name, price } = book;
    const subtotal = Number(price || 0) * Number(orderQuantity || 0);
    const delivery = general.freeDeliveryOver > 0 && subtotal >= general.freeDeliveryOver ? 0 : Number(general.deliveryFee) || 0;
    const total = subtotal + delivery;
    const needsReference = isWallet && !/^[A-Za-z0-9]{6,30}$/.test(reference.trim());
    const needsPhone = chosen === 'sslcommerz' && !phone.trim();

    const placeOrder = async () => {
        setPlacing(true);
        try {
            const { data, message } = await apiRequest('/orders', { method: 'POST', body: JSON.stringify({ bookId: book._id, quantity: Number(orderQuantity), shippingAddress: address, phone, requestedDate: selectedDate, paymentMethod: chosen, paymentReference: isWallet ? reference.trim() : '', currency: currency.code }) }, loggedInUser);
            // Online payments continue on the gateway's own page; the order is confirmed when they return.
            if (data?.paymentURL) { window.location.assign(data.paymentURL); return; }
            notify.success(message);
            setAddress(''); setOrderQuantity(1); setReference('');
            apiRequest(`/books/${id}`).then(({ data: fresh }) => setBook(fresh)).catch(() => {});
        } catch (error) { notify.error(error); }
        finally { setPlacing(false); setConfirming(false); }
    };

    useEffect(() => {
        apiRequest(`/books/${id}`).then(({ data }) => setBook(data)).catch(error => notify.error(error));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const wallet = isWallet ? payments[chosen] : null;
    return (
        <div className='container'>
            <h1 className="text-center m-5">{t('checkout.title')}</h1>

            <div className="checkout-date">
                <label htmlFor="order-date">{t('checkout.date')}</label>
                <DatePicker id="order-date" value={selectedDate} onChange={event => setSelectedDate(event.target.value || todayIso())} min={todayIso()} />
            </div>

            <table className="table border rounded mt-3">
                <thead>
                    <tr>
                        <th scope="col">#</th>
                        <th scope="col">{t('checkout.book')}</th>
                        <th scope="col">{t('checkout.image')}</th>
                        <th scope="col">{t('checkout.price')}</th>
                        <th scope="col">{t('checkout.stock')}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <th scope="row">1</th>
                        <td>{name}</td>
                        <td><div className="checkout-book-cover"><BookCover book={book} /></div></td>
                        <td>{money(price)}</td>
                        <td>{book.quantity}</td>
                    </tr>
                </tbody>
            </table>
            <div className="checkout-fields">
                <label>{t('checkout.copies')}<input type="number" min="1" max={book.quantity} value={orderQuantity} onChange={event => setOrderQuantity(event.target.value)} /></label>
                <label>{t('checkout.address')}<textarea value={address} onChange={event => setAddress(event.target.value)} required rows="2" /></label>
                <label>{t('checkout.phone')}<input type="tel" value={phone} onChange={event => setPhone(event.target.value)} autoComplete="tel" placeholder="01XXXXXXXXX" /></label>
                <label>{t('checkout.payment')}<Select aria-label={t('checkout.payment')} value={chosen} onChange={event => setMethod(event.target.value)}>{available.map(key => <option key={key} value={key}>{t(`pay.${key}`)}</option>)}</Select></label>
                {wallet && <div className="checkout-wallet" role="note"><p>{t('checkout.walletSend', { amount: money(total), type: wallet.accountType, method: t(`pay.${chosen}`) })}</p><strong>{wallet.number}</strong>{wallet.instructions && <p>{wallet.instructions}</p>}<label>{t('checkout.trx')}<input value={reference} onChange={event => setReference(event.target.value)} maxLength="30" autoComplete="off" /></label></div>}
                {isOnline && <p className="checkout-note">{t('checkout.onlineNote', { method: t(`pay.${chosen}`) })}</p>}
            </div>
            <div className="checkout-summary" aria-live="polite">
                <p><span>{t('checkout.subtotal')}</span><span>{money(subtotal)}</span></p>
                <p><span>{t('checkout.delivery')}</span><span>{delivery ? money(delivery) : t('checkout.free')}</span></p>
                <p className="checkout-total"><span>{t('checkout.total')}</span><strong>{money(total)}</strong></p>
                {general.freeDeliveryOver > 0 && delivery > 0 && <small>{t('checkout.freeOver', { amount: money(general.freeDeliveryOver) })}</small>}
                {currency.code !== settings.localization.baseCurrency && <small>{t('checkout.chargedIn', { currency: currency.code })}</small>}
            </div>
            <div className="checkout-actions">

                <button onClick={() => setConfirming(true)} disabled={!book._id || Number(book.quantity) < 1 || !address.trim() || needsReference || needsPhone} className="btn btn-primary">{t('checkout.place')}</button>

                <Link to="/home" className="m-3">
                    <button className="btn btn-info">{t('checkout.more')}</button>
                </Link>

                <Link to="/orderPreview">
                    <button className="btn btn-success">{t('nav.myOrders')}</button>
                </Link>
            </div>
            {confirming && <ConfirmModal title={t('checkout.confirmTitle')} confirmLabel={t('checkout.confirmYes')} cancelLabel={t('checkout.back')} busy={placing} onConfirm={placeOrder} onCancel={() => setConfirming(false)}>
                <p>{t('checkout.confirmText', { count: orderQuantity, name, total: money(total) })}</p>
                <p>{t('checkout.deliverTo', { address })}</p>
                <p>{t('checkout.payment')}: {t(`pay.${chosen}`)}</p>
            </ConfirmModal>}
        </div>
    );
};

export default CheckOut;
