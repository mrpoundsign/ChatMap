import { useCallback, useEffect, useState } from 'react';
import type { AuthSessionInfo, TenantResolution } from '../shared/types.js';
import { api } from './api.js';
import { AccountPage } from './pages/AccountPage.js';
import { AdminDashboard } from './pages/AdminDashboard.js';
import { InvitePage } from './pages/InvitePage.js';
import { JoinPage } from './pages/JoinPage.js';
import { LandingPage } from './pages/LandingPage.js';
import { OverlayPage } from './pages/OverlayPage.js';
import { PublicMapPage } from './pages/PublicMapPage.js';
import { TermsPage } from './pages/TermsPage.js';

function CustomDomainPrimaryRedirect({
  target,
  title,
  actionLabel,
}: {
  target: string;
  title: string;
  actionLabel: string;
}) {
  useEffect(() => {
    window.location.replace(target);
  }, [target]);

  return (
    <div className="app-shell container">
      <div className="card" style={{ display: 'grid', gap: '0.75rem', maxWidth: '520px' }}>
        <h1 style={{ margin: 0, fontSize: '1.2rem' }}>{title}</h1>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>
          Account sign-in, moderator invites, and map administration run on the primary ChatMap
          domain so your Discord OAuth sessions stay unified.
        </p>
        <div>
          <a className="btn btn-primary" href={target}>
            {actionLabel}
          </a>
        </div>
      </div>
    </div>
  );
}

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

  // Custom-domain tenant routing: /, /join, /overlay, /admin, /account
  if (tenant?.isCustomDomain && tenant.slug) {
    if (pathname === '/overlay') {
      return <OverlayPage slug={tenant.slug} />;
    }
    if (pathname === '/join') {
      return (
        <JoinPage
          slug={tenant.slug}
          isCustomDomain
          auth={auth}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/admin' || pathname === '/account' || pathname.startsWith('/invite/')) {
      const primaryBase = tenant.primaryBaseUrl?.trim().replace(/\/+$/, '');
      if (primaryBase) {
        try {
          const primaryOrigin = new URL(primaryBase).origin;
          if (primaryOrigin !== window.location.origin) {
            if (pathname.startsWith('/invite/')) {
              return (
                <CustomDomainPrimaryRedirect
                  target={`${primaryBase}${pathname}`}
                  title="Redirecting to Moderator Invite..."
                  actionLabel="Continue to Invite"
                />
              );
            }
            if (pathname === '/account') {
              return (
                <CustomDomainPrimaryRedirect
                  target={`${primaryBase}/account`}
                  title="Redirecting to your ChatMap Account..."
                  actionLabel="Continue to My Account"
                />
              );
            }
            return (
              <CustomDomainPrimaryRedirect
                target={`${primaryBase}/m/${tenant.slug}/admin`}
                title="Redirecting to your ChatMap Dashboard..."
                actionLabel="Continue to Dashboard"
              />
            );
          }
        } catch {
          // Ignore invalid primaryBaseUrl and fall back to local route
        }
      }
      if (pathname.startsWith('/invite/')) {
        const inviteToken = decodeURIComponent(pathname.slice('/invite/'.length));
        return (
          <InvitePage
            token={inviteToken}
            auth={auth}
            onRefreshAuth={refreshAuth}
            onNavigate={navigate}
          />
        );
      }
      if (pathname === '/account') {
        return (
          <AccountPage
            auth={auth}
            onRefreshAuth={refreshAuth}
            onNavigate={navigate}
          />
        );
      }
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
        auth={auth}
        onNavigate={navigate}
      />
    );
  }

  if (pathname === '/account') {
    return (
      <AccountPage
        auth={auth}
        onRefreshAuth={refreshAuth}
        onNavigate={navigate}
      />
    );
  }

  const inviteMatch = pathname.match(/^\/invite\/([^/]+)\/?$/i);
  if (inviteMatch) {
    return (
      <InvitePage
        token={decodeURIComponent(inviteMatch[1]!)}
        auth={auth}
        onRefreshAuth={refreshAuth}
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
    if (sub === 'join') {
      return (
        <JoinPage
          slug={slug}
          isCustomDomain={false}
          auth={auth}
          onNavigate={navigate}
        />
      );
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
