import React, { createContext, useEffect, useState } from 'react';
import './App.css';

import {
  BrowserRouter as Router,
  Switch,
  Route,
  useLocation
} from "react-router-dom";
import Header from './components/Header/Header';
import Home from './components/Home/Home';
import Landing from './components/Landing/Landing';
import Login from './components/Login/Login';
import NotFound from './components/noMatch/noMatch';
import PrivateRoute from './components/PrivateRoute/PrivateRoute';
import Admin from './components/Admin/Admin';
import CheckOut from './components/CheckOut/CheckOut';
import OrderPreview from './components/OrderPreview/OrderPreview';
import { apiRequest } from './api';
import { MessageProvider } from './components/Messages/Messages';
import { SettingsProvider, useSettings } from './settings';

export const UserContext = createContext();

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

// Floating chat link, shown when Admin → Settings → Integrations has a WhatsApp number.
function WhatsAppButton() {
  const { settings } = useSettings();
  const number = settings.integrations.whatsappNumber;
  if (!number) return null;
  return <a className="whatsapp-button" href={`https://wa.me/${number}`} target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp">
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3Z" /></svg>
  </a>;
}

function App() {
  const [loggedInUser, setLoggedInUser] = useState({});
  const [authReady, setAuthReady] = useState(false);
  const [theme, setTheme] = useState(() => window.localStorage.getItem('bookaru_theme') || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('bookaru_theme', theme);
  }, [theme]);
  useEffect(() => {
    const token = window.localStorage.getItem('bookaru_session');
    if (!token) { setAuthReady(true); return; }
    apiRequest('/auth/me', {}, { token }).then(({ data: profile }) => setLoggedInUser({ ...profile, displayName: profile.name, token }))
      .catch(() => { window.localStorage.removeItem('bookaru_session'); setLoggedInUser({}); })
      .finally(() => setAuthReady(true));
  }, []);
  useEffect(() => {
    const signOut = () => { window.localStorage.removeItem('bookaru_session'); setLoggedInUser({}); };
    window.addEventListener('bookaru:auth-lost', signOut);
    return () => window.removeEventListener('bookaru:auth-lost', signOut);
  }, []);
  return (
    <UserContext.Provider value={[loggedInUser, setLoggedInUser, authReady, theme, setTheme]}>
      <SettingsProvider>
      <MessageProvider>
      <Router>
        <ScrollToTop />
        <Header />
        <main>
          <Switch>
            <Route path="/" exact>
              <Landing />
            </Route>
            <Route path="/home" exact>
              <Home />
            </Route>
            <Route path="/admin/login" exact>
              <Login team />
            </Route>
            <PrivateRoute path={["/admin", "/admin/:section", "/addBook", "/manageBook"]} staff>
              <Admin />
            </PrivateRoute>
            <Route path="/login">
              <Login />
            </Route>
            <PrivateRoute path="/checkOut/:id">
              <CheckOut />
            </PrivateRoute>
            <PrivateRoute path="/checkOut">
              <CheckOut />
            </PrivateRoute>
            <PrivateRoute path="/orderPreview">
              <OrderPreview />
            </PrivateRoute>
            <Route path="*">
              <NotFound />
            </Route>
          </Switch>
        </main>
        <WhatsAppButton />
      </Router>
      </MessageProvider>
      </SettingsProvider>
    </UserContext.Provider>
  );
}

export default App;
