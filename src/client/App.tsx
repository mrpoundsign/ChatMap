import { useCallback, useEffect, useState } from 'react';
import type { AuthSessionInfo, TenantResolution } from '../shared/types.js';
import { api } from './api.js';
import { AdminDashboard } from './pages/AdminDashboard.js';
import { LandingPage } from './pages/LandingPage.js';
import { OverlayPage } from './pages/OverlayPage.js';
import { PublicMapPage } from './pages/PublicMapPage.js';
import { TermsPage } from './pages/TermsPage.js';

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [tenant, setTenant] = useState<TenantResolution | null>(null);
  const [auth, setAuth] = useState<AuthSessionInfo | null>(null);
  const [ready, setReady] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const me = await api.getMe();
      setAuth(me);
    } catch {
      setAuth(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      api.getTenant().catch(() => ({ isCustomDomain: false } as TenantResolution)),
      api.getMe().catch(() => null),
    ]).then(([t, me]) => {
      setTenant(t);
      setAuth(me);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
    }
  }, []);

  if (!ready) {
    return (
      <div className="app-shell container">
        <div className="card">Loading ChatMap...</div>
      </div>
    );
  }

  if (pathname === '/terms') {
    return <TermsPage onNavigate={navigate} />;
  }

  // Custom-domain tenant routing: /, /join, /overlay, /admin map directly to the tenant's slug
  if (tenant?.isCustomDomain && tenant.slug) {
    if (pathname === '/overlay') {
      return <OverlayPage slug={tenant.slug} />;
    }
    if (pathname === '/admin') {
      return (
        <AdminDashboard
          slug={tenant.slug}
          isCustomDomain
          auth={auth}
          onRefreshAuth={refreshAuth}
          onNavigate={navigate}
        />
      );
    }
    return (
      <PublicMapPage
        slug={tenant.slug}
        isCustomDomain
        autoOpenSubmit={pathname === '/join'}
        auth={auth}
        onNavigate={navigate}
      />
    );
  }

  // Primary-domain routing: /m/:slug, /m/:slug/join, /m/:slug/overlay, /m/:slug/admin
  const mapMatch = pathname.match(/^\/m\/([a-z0-9_-]+)(?:\/(overlay|admin|join))?\/?$/i);
  if (mapMatch) {
    const slug = mapMatch[1]!.toLowerCase();
    const sub = mapMatch[2]?.toLowerCase();
    if (sub === 'overlay') {
      return <OverlayPage slug={slug} />;
    }
    if (sub === 'admin') {
      return (
        <AdminDashboard
          slug={slug}
          isCustomDomain={false}
          auth={auth}
          onRefreshAuth={refreshAuth}
          onNavigate={navigate}
        />
      );
    }
    return (
      <PublicMapPage
        slug={slug}
        isCustomDomain={false}
        autoOpenSubmit={sub === 'join'}
        auth={auth}
        onNavigate={navigate}
      />
    );
  }

  return (
    <LandingPage
      auth={auth}
      onRefreshAuth={refreshAuth}
      onNavigate={navigate}
    />
  );
}
