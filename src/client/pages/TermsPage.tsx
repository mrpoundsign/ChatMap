import {
  AppFooter,
  GITHUB_DOCS_URL,
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
} from '../components/AppFooter.js';

interface TermsPageProps {
  onNavigate: (path: string) => void;
}

export function TermsPage({ onNavigate }: TermsPageProps) {
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="avatar" aria-hidden="true">
            CM
          </div>
          <div>
            <h1 className="brand-title">ChatMap — Terms of Service &amp; Privacy Notice</h1>
            <p className="brand-subtitle">Last updated: December 14, 2026</p>
          </div>
        </div>
        <div className="nav-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                onNavigate('/');
              }
            }}
          >
            Back
          </button>
          <a
            className="btn btn-sm btn-primary"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
          >
            Home
          </a>
        </div>
      </header>

      <main className="container" style={{ flex: 1, display: 'grid', gap: '1rem' }}>
        <article className="card" style={{ display: 'grid', gap: '1rem' }}>
          <p style={{ margin: 0 }}>
            ChatMap is an open-source, MIT-licensed web application (
            <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">
              github.com/mrpoundsign/ChatMap
            </a>
            ). Each hosted or self-hosted instance is operated independently by whoever deploys and
            runs it. By viewing, submitting a location to, or creating a streamer map on ChatMap,
            you agree to these terms.
          </p>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              1. Voluntary Location Sharing &amp; Privacy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.3rem' }}>
              <li>
                <strong>Only share general regions you are comfortable making public.</strong>{' '}
                Viewers may pick their detail level up to the streamer&apos;s configured cap
                (default Country + State/Region; optionally County/District or City/Town).
              </li>
              <li>
                <strong>Never submit street addresses, exact home coordinates, or anyone else&apos;s
                private information.</strong>
              </li>
              <li>
                <strong>Per-viewer privacy choices:</strong> Viewers choose <em>Anonymous</em>{' '}
                (default — region only, no usernames stored), <em>Private</em> (usernames shared
                only with the streamer, moderators, and chat bot for <code>!checkin</code>), or{' '}
                <em>Public</em> (display name may appear on live maps and OBS overlays).
              </li>
              <li>
                <strong>Edit or delete anytime:</strong> Viewers receive a random browser token
                saved in <code>localStorage</code> so they can update their location, handles, or
                privacy preference, or permanently delete their registration without creating an
                account.
              </li>
            </ul>
          </section>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              2. Information Stored
            </h2>
            <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.3rem' }}>
              <li>
                <strong>Viewer submissions:</strong> Normalized location up to the streamer&apos;s
                configured detail cap, chosen privacy tier, optional linked platform usernames
                (Twitch / Kick / YouTube / TikTok), optional auto-check-in preference, stream
                attendance check-ins, and a one-way salted cryptographic hash of your IP address
                used strictly for spam rate-limiting (never displayed publicly).
              </li>
              <li>
                <strong>Streamers &amp; moderators:</strong> Signing in with Discord OAuth (
                <code>identify</code> and <code>email</code> scopes) checks that your Discord email
                is verified without storing your email address, and stores your Discord user ID,
                username, display name, avatar URL, session token, map theme settings, moderator
                invites, and custom domains.
              </li>
            </ul>
          </section>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              3. Moderation &amp; Removal Rights
            </h2>
            <p style={{ margin: 0 }}>
              Streamers and their appointed moderators may approve, edit, reject, or
              permanently delete any submission on their channel&apos;s map at any time. To request
              removal of a submission from a specific streamer&apos;s map, contact that streamer or
              their channel moderators directly.
            </p>
          </section>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              4. Acceptable Use
            </h2>
            <p style={{ margin: 0 }}>
              Do not submit doxxing content, another person&apos;s personal information, abusive
              handles, or automated spam, and do not attempt to bypass rate limits or access
              another streamer&apos;s dashboard without authorization.
            </p>
          </section>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              5. Third-Party Services &amp; Warranty Disclaimer
            </h2>
            <p style={{ margin: 0 }}>
              Depending on instance configuration, ChatMap may connect to Discord (OAuth sign-in
              for streamers and moderators), OpenStreetMap / Photon / Nominatim (geocoding), and
              Cloudflare (hosting / custom hostnames). ChatMap is provided <strong>&ldquo;AS IS&rdquo;</strong>{' '}
              without warranty of any kind under the MIT License.
            </p>
          </section>

          <section>
            <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem' }}>
              6. Documentation &amp; Issue Tracker
            </h2>
            <p style={{ margin: 0 }}>
              For setup instructions, self-hosting docs, or bug reports, visit{' '}
              <a href={GITHUB_DOCS_URL} target="_blank" rel="noreferrer">
                Documentation
              </a>{' '}
              or open an issue at{' '}
              <a href={GITHUB_ISSUES_URL} target="_blank" rel="noreferrer">
                github.com/mrpoundsign/ChatMap/issues
              </a>
              .
            </p>
          </section>
        </article>
      </main>

      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
