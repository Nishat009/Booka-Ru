import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

const originalFetch = global.fetch;

beforeEach(() => {
  window.scrollTo = jest.fn();
  window.localStorage.clear();
  // Matches the API contract: HTTP 200 with { success, message, data }.
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, message: '', data: [] })
  });
});

afterEach(() => {
  global.fetch = originalFetch;
  window.history.pushState({}, '', '/');
});

test('shows the landing page with a Live Demo button', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: /sell bangla and english books/i })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /live demo/i })[0].getAttribute('href')).toBe('/login');
});

test('renders the Booka-Ru storefront and Dhaka map', async () => {
  window.history.pushState({}, '', '/home');
  render(<App />);
  expect(screen.getByRole('link', { name: /booka-ru home/i })).toBeInTheDocument();
  expect(screen.getByTitle('OpenStreetMap centered on Dhaka city').getAttribute('src'))
    .toContain('marker=23.8103%2C90.4125');
  expect(await screen.findByText(/the shelf is quiet for now/i)).toBeInTheDocument();
});

const enableDemo = () => {
  const respond = data => ({ ok: true, status: 200, json: async () => ({ success: true, message: '', data }) });
  global.fetch = jest.fn(url => Promise.resolve(String(url).endsWith('/auth/demo')
    ? respond({ enabled: true, roles: ['admin', 'staff', 'customer'] })
    : respond([])));
};

test('shows one-click demo buttons for every role on the customer login', async () => {
  enableDemo();
  window.history.pushState({}, '', '/login');
  render(<App />);
  for (const role of ['Customer', 'Admin', 'Staff'])
    expect(await screen.findByRole('button', { name: new RegExp('sign in as ' + role, 'i') })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /admin panel sign-in/i }).getAttribute('href')).toBe('/admin/login');
});

test('the admin login screen has Admin and Staff demo buttons', async () => {
  enableDemo();
  window.history.pushState({}, '', '/admin/login');
  render(<App />);
  expect(screen.getByRole('heading', { name: /team sign-in/i })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /sign in as admin/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /sign in as staff/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /sign in as customer/i })).not.toBeInTheDocument();
});

test('the admin panel sends signed-out visitors to the admin login', async () => {
  window.history.pushState({}, '', '/admin/orders');
  render(<App />);
  expect(await screen.findByRole('heading', { name: /team sign-in/i })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/admin/login');
});

test('hides the demo buttons when the API has demo logins off', async () => {
  window.history.pushState({}, '', '/login');
  render(<App />);
  await screen.findByRole('heading', { name: /welcome back/i });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen.queryByRole('button', { name: /sign in as/i })).not.toBeInTheDocument();
});

test('offers email login without Google sign-in', () => {
  window.history.pushState({}, '', '/login');
  render(<App />);
  expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  expect(screen.queryByText(/google/i)).not.toBeInTheDocument();
});

test('opens sign in and returns to the collection without reloading', async () => {
  window.history.pushState({}, '', '/home');
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: /^sign in$/i }));
  expect(window.location.pathname).toBe('/login');
  expect(screen.getByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /find your next/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: /back to the bookshop/i }));
  expect(window.location.pathname).toBe('/home');
  expect(screen.getByRole('heading', { name: /find your next/i })).toBeInTheDocument();
  expect(await screen.findByText(/the shelf is quiet for now/i)).toBeInTheDocument();
});

const respond = data => ({ ok: true, status: 200, json: async () => ({ success: true, message: '', data }) });
const publicSettings = {
  general: { siteName: 'Paper Lantern', tagline: 'Books by lamplight', logoURL: '', faviconURL: '', primaryColor: '#68283b', accentColor: '#c9344b', siteURL: '', supportEmail: '', supportPhone: '', address: 'Dhaka', deliveryFee: 0, freeDeliveryOver: 0 },
  localization: { baseCurrency: 'BDT', defaultCurrency: 'BDT', currencies: [{ code: 'BDT', symbol: '৳', rate: 1, decimals: 0 }, { code: 'USD', symbol: '$', rate: 0.01, decimals: 2 }], defaultLanguage: 'en', languages: [{ code: 'en', name: 'English', dir: 'ltr' }, { code: 'bn', name: 'বাংলা', dir: 'ltr' }], translations: { en: { 'nav.signIn': 'Log in' } } },
  integrations: { googleAnalyticsId: '', facebookPixelId: '', googleMapsApiKey: '', whatsappNumber: '8801700000000', facebookURL: '', instagramURL: '', youtubeURL: '' },
  payments: { cod: { enabled: true }, bkash: { enabled: false }, nagad: { enabled: false }, stripe: { enabled: false }, sslcommerz: { enabled: false } }
};

test('the storefront follows the shop settings: name, translations, currency and WhatsApp', async () => {
  global.fetch = jest.fn(url => Promise.resolve(respond(String(url).endsWith('/settings/public') ? publicSettings : [])));
  window.history.pushState({}, '', '/home');
  render(<App />);
  expect(await screen.findByRole('link', { name: /paper lantern home/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /^log in$/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /chat with us on whatsapp/i }).getAttribute('href')).toBe('https://wa.me/8801700000000');
  expect(screen.getByRole('combobox', { name: /^currency$/i })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: /^language$/i })).toBeInTheDocument();
  expect(document.title).toBe('Paper Lantern · Books by lamplight');
});

test('the admin can open Settings and see every tab', async () => {
  window.localStorage.setItem('bookaru_session', 'token');
  const adminSettings = { ...publicSettings, general: { ...publicSettings.general, orderNotifyEmail: '' }, email: { enabled: false, host: '', port: 587, secure: false, username: '', password: '', fromName: '', fromEmail: '', notifyCustomer: true, notifyShop: true }, payments: { cod: { enabled: true }, bkash: { enabled: false, number: '', accountType: 'Personal', instructions: '' }, nagad: { enabled: false, number: '', accountType: 'Personal', instructions: '' }, stripe: { enabled: false, publishableKey: '', secretKey: '' }, sslcommerz: { enabled: false, storeId: '', storePassword: '', sandbox: true } }, secretsSet: { 'email.password': false, 'payments.stripe.secretKey': true, 'payments.sslcommerz.storePassword': false }, encrypted: true };
  global.fetch = jest.fn(url => {
    const path = String(url);
    if (path.endsWith('/auth/me')) return Promise.resolve(respond({ uid: '1', email: 'admin@example.com', name: 'Admin', role: 'admin', permissions: ['*'] }));
    if (path.endsWith('/admin/settings')) return Promise.resolve(respond(adminSettings));
    if (path.endsWith('/settings/public')) return Promise.resolve(respond(publicSettings));
    return Promise.resolve(respond([]));
  });
  window.history.pushState({}, '', '/admin/settings');
  render(<App />);
  expect(await screen.findByRole('tab', { name: /branding & shop/i })).toBeInTheDocument();
  for (const name of [/email \(smtp\)/i, /payments/i, /currency & language/i, /integrations/i]) expect(screen.getByRole('tab', { name })).toBeInTheDocument();
  expect(screen.getByDisplayValue('Paper Lantern')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /payments/i }));
  expect(screen.getByText(/accept cards with stripe/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/saved — leave empty to keep/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /currency & language/i }));
  expect(screen.getByRole('button', { name: /add a currency/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /add a language/i })).toBeInTheDocument();
});
